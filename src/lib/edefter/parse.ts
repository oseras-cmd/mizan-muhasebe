export interface YevFis {
  yevNo: string;
  tarih: string;
  fisNo: string;
  satirlar: { hesap: string; ad: string; aciklama: string; belge: string; borc: number; alacak: number }[];
}
export interface KebirSatir {
  yevTarih: string;
  yevNo: string;
  hesap: string;
  ad: string;
  aciklama: string;
  borc: number;
  alacak: number;
}
export interface BeratBilgi {
  basliklar: { etiket: string; deger: string }[];
}

export type DefterTuru = "yevmiye" | "kebir" | "berat";

export interface ParsedDefter {
  tur: DefterTuru;
  yevmiye: YevFis[];
  kebir: KebirSatir[];
  berat: BeratBilgi | null;
  toplamBorc: number;
  toplamAlacak: number;
}

function lname(el: Element): string {
  const raw = el.localName || el.nodeName || "";
  return raw.slice(raw.lastIndexOf(":") + 1).toLowerCase();
}

function text(el: Element | null | undefined): string {
  return (el?.textContent ?? "").trim();
}

/** Doğrudan alt elemanlar arasında ada göre ilk eşleşme. */
function child(el: Element | null | undefined, ...names: string[]): Element | null {
  if (!el) return null;
  const wanted = names.map((n) => n.toLowerCase());
  for (const c of Array.from(el.children)) {
    if (wanted.includes(lname(c))) return c;
  }
  return null;
}

/** Alt soy ağacındaki tüm elemanlar (belge sırasıyla). */
function descendants(root: Element): Element[] {
  const out: Element[] = [];
  const stack: Element[] = Array.from(root.children).reverse();
  while (stack.length > 0) {
    const el = stack.pop() as Element;
    out.push(el);
    const kids = el.children;
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
  return out;
}

/** Tüm alt soy ağacında ada göre ilk eşleşme. */
function deep(el: Element | null | undefined, ...names: string[]): Element | null {
  if (!el) return null;
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  for (const c of descendants(el)) {
    if (wanted.has(lname(c))) return c;
  }
  return null;
}

function deepText(el: Element | null | undefined, ...names: string[]): string {
  return text(deep(el, ...names));
}

/** İstenen yerel ada sahip tüm alt elemanlar. */
function allByLocal(root: Element, name: string, nodes?: Element[]): Element[] {
  const wanted = name.toLowerCase();
  return (nodes ?? descendants(root)).filter((el) => lname(el) === wanted);
}

function isoDate(s: string): string {
  const m = s.match(/^\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : s.slice(0, 10);
}

function num(s: string): number {
  if (!s) return 0;
  const v = parseFloat(s.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(v) ? v : 0;
}

/** Tutarı borç/alacak sütununa ayırır. Kod yoksa tutarın işareti belirler. */
function splitAmount(raw: string, dc: string): { borc: number; alacak: number } {
  const signed = num(raw);
  const amount = Math.abs(signed);
  if (isDebit(dc)) return { borc: amount, alacak: 0 };
  if (isCredit(dc)) return { borc: 0, alacak: amount };
  return signed < 0 ? { borc: 0, alacak: amount } : { borc: amount, alacak: 0 };
}

function isDebit(code: string): boolean {
  const c = code.trim().toUpperCase();
  return c === "D" || c === "1" || c === "B" || c === "BORÇ" || c === "BORC";
}
function isCredit(code: string): boolean {
  const c = code.trim().toUpperCase();
  return c === "C" || c === "2" || c === "A" || c === "ALACAK";
}

interface HesapBilgi {
  hesap: string;
  ad: string;
}

function readAccount(acct: Element | null): HesapBilgi {
  if (!acct) return { hesap: "", ad: "" };
  const hesap = deepText(acct, "accountSubID") || deepText(acct, "accountMainID");
  const ad = deepText(acct, "accountSubDescription") || deepText(acct, "accountMainDescription");
  return { hesap, ad };
}

export function parseDefterXml(xml: string): ParsedDefter {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) throw new Error("XML ayrıştırılamadı — dosya bozuk olabilir.");
  const root = doc.documentElement;
  if (!root) throw new Error("XML dosyası boş.");

  const yevmiye: YevFis[] = [];
  const kebir: KebirSatir[] = [];
  let toplamBorc = 0;
  let toplamAlacak = 0;

  // GİB e-Defter (XBRL-GL): her yevmiye/kebir kaydı bir entryHeader, satırlar entryDetail'dir.
  // Yevmiyede hesap her entryDetail içindedir. Kebirde hesap entryHeader düzeyindedir ve
  // altındaki entryDetail satırları o hesabın hareketleridir.
  const allNodes = descendants(root);
  const firstByLocal = new Map<string, Element>();
  for (const el of allNodes) {
    const n = lname(el);
    if (!firstByLocal.has(n)) firstByLocal.set(n, el);
  }
  const headers = allByLocal(root, "entryHeader", allNodes);

  for (const header of headers) {
    const headerAcct = child(header, "account");
    const headerHesap = headerAcct ? readAccount(headerAcct) : null;
    const isKebir = !!headerHesap && !!(headerHesap.hesap || headerHesap.ad);

    const yevNo = text(child(header, "entryNumberCounter")) || text(child(header, "entryNumber"));
    const fisNo = text(child(header, "entryNumber")) || text(child(header, "entryNumberCounter"));
    const headerTarih = isoDate(text(child(header, "enteredDate")) || text(child(header, "postingDate")));
    const headerAciklama = text(child(header, "entryComment"));

    const details = allByLocal(header, "entryDetail");
    if (details.length === 0) continue;

    if (isKebir && headerHesap) {
      for (const d of details) {
        const dc = deepText(d, "debitCreditCode") || deepText(d, "signOfAmount");
        const { borc, alacak } = splitAmount(deepText(d, "amount"), dc);
        const tarih = isoDate(deepText(d, "postingDate") || deepText(d, "enteredDate") || text(child(header, "enteredDate")));
        const aciklama = deepText(d, "detailComment") || headerAciklama;
        if (!tarih && !borc && !alacak && !aciklama) continue;
        kebir.push({
          yevTarih: tarih || headerTarih,
          yevNo,
          hesap: headerHesap.hesap,
          ad: headerHesap.ad,
          aciklama,
          borc,
          alacak,
        });
        toplamBorc += borc;
        toplamAlacak += alacak;
      }
      continue;
    }

    const fis: YevFis = {
      yevNo,
      tarih: headerTarih,
      fisNo,
      satirlar: [],
    };
    for (const d of details) {
      const detailAcct = deep(d, "account");
      const acct = detailAcct ?? headerAcct;
      const { hesap, ad } = readAccount(acct);
      const dc = deepText(d, "debitCreditCode") || deepText(d, "signOfAmount");
      const { borc, alacak } = splitAmount(deepText(d, "amount"), dc);
      const belge = deepText(d, "documentNumber");
      const aciklama = deepText(d, "detailComment") || headerAciklama;
      fis.satirlar.push({ hesap, ad, aciklama, belge, borc, alacak });
      toplamBorc += borc;
      toplamAlacak += alacak;
    }
    if (fis.satirlar.length > 0) yevmiye.push(fis);
  }

  // Berat / genel bilgiler
  const basliklar: { etiket: string; deger: string }[] = [];
  const ekle = (etiket: string, ...locals: string[]) => {
    for (const l of locals) {
      const el = firstByLocal.get(l.toLowerCase());
      if (el) {
        const deger = text(el);
        if (deger && deger.length <= 300) {
          basliklar.push({ etiket, deger });
          return;
        }
      }
    }
  };
  ekle("VKN", "taxNumber", "identifier", "vkn", "vergiNo");
  ekle("Mükellef Unvan", "entityDescription", "unvan", "companyName");
  ekle("Dönem Başlangıcı", "periodCoveredStart", "periodStart", "baslangicTarihi");
  ekle("Dönem Bitişi", "periodCoveredEnd", "periodEnd", "bitisTarihi");
  ekle("Defter Türü", "defterTuru", "ledgerType", "defterTur");
  ekle("Yıl", "year", "yil");
  ekle("Ay / Dönem", "month", "ay", "donem");
  ekle("Parça No", "parcaNo", "partNumber", "chunkNo");
  ekle("Gönderim Zamanı", "gonderimZamani", "createdDate", "creationDate");
  ekle("İmza / Özet Değer", "SignatureValue", "hash", "digest", "imzaDegeri");

  // Bilinen alanlar yoksa (ör. GİB berat XML'i) ilk seviye alanları göster.
  if (basliklar.length < 2 && yevmiye.length === 0 && kebir.length === 0) {
    for (const el of allNodes) {
      if (basliklar.length >= 25) break;
      if (el.children.length > 0) continue;
      const deger = text(el);
      if (!deger || deger.length > 200) continue;
      const etiket = el.localName || el.nodeName.replace(/^.*:/, "");
      basliklar.push({ etiket, deger });
    }
  }

  const tur: DefterTuru = yevmiye.length > 0 ? "yevmiye" : kebir.length > 0 ? "kebir" : "berat";
  const berat: BeratBilgi | null = tur === "berat" || basliklar.length > 0 ? { basliklar } : null;

  return { tur, yevmiye, kebir, berat, toplamBorc, toplamAlacak };
}
