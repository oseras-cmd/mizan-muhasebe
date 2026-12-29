/**
 * Vergi Takvimi — beyanname/bildirim son tarihleri (yıl parametreli).
 * Kaynak: musavirlerkulubu.com.tr/mevzuat/takvim listesi (kural seti).
 * Kurallar: KDV aylık 28 · KDV-2 25 · MUHSGK/DV/Konaklama 26 · SGK ödemesi ayın son günü ·
 * Geçici vergi izleyen ikinci ayın 17'si · ÖTV/BSMV/ÖİV 15 · Şans oyunları 20 ·
 * e-Defter berat 10 (kurumlar 14) · 3 aylık Muhtasar ve Geç.67: izleyen ayın 26'sı ·
 * 3 aylık KDV: izleyen ayın 28'i · GEKAP 3 aylık · Emlak/Çevre temizlik taksitleri: Mart ve Kasım ·
 * Damga vergisi maktu bildirimi Ocak 28.
 *
 * NOT: 2027 değerleri Resmî Gazete'de ilan edildiğinde buradaki gün sayıları
 * kontrol edilmeli; tatil kaynaklı kaymalar ilk iş gününe taşınmalıdır.
 */

export interface TakvimKaydi {
  ay: number; // hangi ayda gerçekleşir (1-12)
  gun: number;
  ad: string;
  kategori: "KDV" | "Vergi" | "SGK" | "E-Belge";
  periyot: "Aylık" | "3 Aylık" | "6 Aylık" | "Yıllık";
  not?: string;
}

const AY_ADLARI = [
  "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
  "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
];
export { AY_ADLARI };

const aySonu = (ay: number, yil: number) => new Date(yil, ay, 0).getDate();

const KDV2 = (ay: number): TakvimKaydi => ({ ay, gun: 25, ad: "KDV-2 (Sorumlu Sıfatıyla / Tevkifat) Beyannamesi", kategori: "KDV", periyot: "Aylık" });
const OTV_I_ILK = (ay: number): TakvimKaydi => ({ ay, gun: 25, ad: "ÖTV I Sayılı Liste Beyannamesi (İlk 15 Gün)", kategori: "Vergi", periyot: "Aylık" });
const OTV_I_IKINCI = (ay: number): TakvimKaydi => ({ ay, gun: 10, ad: "ÖTV I Sayılı Liste Beyannamesi (İkinci 15 Gün)", kategori: "Vergi", periyot: "Aylık", not: "Bir önceki ayın ikinci 15 günü" });
const OTV_II = (ay: number): TakvimKaydi => ({ ay, gun: 15, ad: "ÖTV II Sayılı Liste Beyannamesi", kategori: "Vergi", periyot: "Aylık", not: "Motorlu taşıtlar" });
const OTV_III = (ay: number): TakvimKaydi => ({ ay, gun: 15, ad: "ÖTV III Sayılı Liste Beyannamesi", kategori: "Vergi", periyot: "Aylık", not: "Alkol, tütün, kolalı içecek" });
const OTV_IV = (ay: number): TakvimKaydi => ({ ay, gun: 15, ad: "ÖTV IV Sayılı Liste Beyannamesi", kategori: "Vergi", periyot: "Aylık", not: "Dayanıklı tüketim malları" });
const BSMV = (ay: number): TakvimKaydi => ({ ay, gun: 15, ad: "BSMV Beyannamesi", kategori: "Vergi", periyot: "Aylık", not: "Banka ve sigorta muameleleri" });
const OIV = (ay: number): TakvimKaydi => ({ ay, gun: 15, ad: "Özel İletişim Vergisi (ÖİV) Beyannamesi", kategori: "Vergi", periyot: "Aylık" });
const SANS = (ay: number): TakvimKaydi => ({ ay, gun: 20, ad: "Şans Oyunları Vergisi Beyannamesi", kategori: "Vergi", periyot: "Aylık", not: "Aylık beyan ve ödeme" });
const MUHSGK = (ay: number): TakvimKaydi => ({ ay, gun: 26, ad: "Muhtasar ve Prim Hizmet Beyannamesi", kategori: "Vergi", periyot: "Aylık" });
const SGK_BILDIRIM = (ay: number): TakvimKaydi => ({ ay, gun: 26, ad: "SGK Aylık Prim ve Hizmet Belgesi", kategori: "SGK", periyot: "Aylık", not: "MUHSGK ile birlikte verilir." });
const DV_BEYAN = (ay: number): TakvimKaydi => ({ ay, gun: 26, ad: "Damga Vergisi Beyannamesi", kategori: "Vergi", periyot: "Aylık" });
const KONAKLAMA = (ay: number): TakvimKaydi => ({ ay, gun: 26, ad: "Konaklama Vergisi Beyannamesi", kategori: "Vergi", periyot: "Aylık", not: "Otel/pansiyon konaklama hizmeti" });
const KDV1 = (ay: number): TakvimKaydi => ({ ay, gun: 28, ad: "KDV Beyannamesi (Aylık)", kategori: "KDV", periyot: "Aylık" });
const SGK_ODEME = (ay: number, yil: number): TakvimKaydi => ({ ay, gun: aySonu(ay, yil), ad: "SGK Prim Ödemesi", kategori: "SGK", periyot: "Aylık" });
const DHV = (ay: number, yil: number): TakvimKaydi => ({ ay, gun: aySonu(ay, yil), ad: "Dijital Hizmet Vergisi Beyannamesi", kategori: "Vergi", periyot: "Aylık", not: "Aylık beyan ve ödeme" });
const TURIZM = (ay: number, yil: number): TakvimKaydi => ({ ay, gun: aySonu(ay, yil), ad: "Turizm Payı Beyannamesi", kategori: "Vergi", periyot: "Aylık", not: "Aylık beyan" });
const EDEFTER = (ay: number, donemAdi: string): TakvimKaydi[] => ([
  { ay, gun: 10, ad: `E-Defter Berat Yükleme (${donemAdi})`, kategori: "E-Belge", periyot: "Aylık", not: "Gelir vergisi mükellefleri için 10'u" },
  { ay, gun: 14, ad: `E-Defter Berat Yükleme — Kurumlar (${donemAdi})`, kategori: "E-Belge", periyot: "Aylık", not: "Kurum mükellefler için 14'ü" },
]);

/** Aylık yinelenen set: ay N'de, N-1 dönemine ilişkin beyanlar. */
function aylikSet(ay: number, yil: number): TakvimKaydi[] {
  if (ay <= 1) return []; // Ocak: bir önceki yıl dönemi ayrıca işlenmez
  return [
    KDV2(ay), OTV_I_ILK(ay), MUHSGK(ay), SGK_BILDIRIM(ay), DV_BEYAN(ay), KONAKLAMA(ay),
    KDV1(ay), SGK_ODEME(ay, yil), DHV(ay, yil), TURIZM(ay, yil), OTV_I_IKINCI(ay), OTV_II(ay),
    OTV_III(ay), OTV_IV(ay), BSMV(ay), OIV(ay), SANS(ay),
  ];
}

/** Verilen yılın tüm kayıtları. */
export function takvimYili(yil: number): TakvimKaydi[] {
  return [
    // Ocak
    { ay: 1, gun: 28, ad: "Damga Vergisi Maktu Beyannamesi", kategori: "Vergi", periyot: "Yıllık", not: `Önceki yıl (${yil - 1}) maktu damga vergisi bildirimi` },
    ...aylikSet(2, yil), ...EDEFTER(2, `Ekim ${yil - 1}`),
    // Şubat
    ...aylikSet(3, yil), ...EDEFTER(3, `Kasım ${yil - 1}`),
    // Mart
    { ay: 3, gun: 31, ad: "Emlak Vergisi 1. Taksit", kategori: "Vergi", periyot: "Yıllık", not: `${yil} birinci taksit` },
    { ay: 3, gun: 31, ad: "Çevre Temizlik Vergisi 1. Taksit", kategori: "Vergi", periyot: "Yıllık", not: `${yil} birinci taksit` },
    ...aylikSet(4, yil), ...EDEFTER(4, `Aralık ${yil - 1}`),
    // Nisan
    { ay: 4, gun: 15, ad: "Yıllık Gelir Vergisi Beyannamesi", kategori: "Vergi", periyot: "Yıllık", not: `${yil - 1} yılı kazançları (işletme/SMM)` },
    { ay: 4, gun: 25, ad: "Yıllık Gelir Vergisi 1. Taksit", kategori: "Vergi", periyot: "Yıllık" },
    { ay: 4, gun: 26, ad: "3 Aylık Muhtasar Beyannamesi", kategori: "Vergi", periyot: "3 Aylık", not: `Ocak-Mart ${yil} dönemi (10 ve daha az işçi)` },
    { ay: 4, gun: 26, ad: "GVK Geçici 67. Madde Stopaj Beyannamesi", kategori: "Vergi", periyot: "3 Aylık", not: `${yil} 1. dönem (Ocak-Mart)` },
    { ay: 4, gun: 28, ad: "3 Aylık KDV Beyannamesi", kategori: "KDV", periyot: "3 Aylık", not: `Ocak-Mart ${yil} dönemi (3 aylık dönem belirlenenler)` },
    { ay: 4, gun: 30, ad: "Kurumlar Vergisi Beyannamesi", kategori: "Vergi", periyot: "Yıllık", not: `${yil - 1} hesap dönemi` },
    { ay: 4, gun: 30, ad: "Kurumlar Vergisi 1. Taksit", kategori: "Vergi", periyot: "Yıllık" },
    { ay: 4, gun: 30, ad: "GEKAP Beyannamesi (Ocak-Şubat-Mart)", kategori: "Vergi", periyot: "3 Aylık", not: `1. dönem — 30 Nisan ${yil}.` },
    ...aylikSet(5, yil), ...EDEFTER(5, `Ocak ${yil}`),
    // Mayıs
    ...aylikSet(6, yil), ...EDEFTER(6, `Şubat ${yil}`),
    // Haziran
    { ay: 6, gun: 17, ad: "Geçici Vergi Beyannamesi", kategori: "Vergi", periyot: "3 Aylık", not: `1. dönem geçici vergi (Ocak-Mart ${yil}) — izleyen ikinci ayın 17'si` },
    { ay: 6, gun: 17, ad: "Yurt İçi Asgari Kurumlar Vergisi (1. Geçici)", kategori: "Vergi", periyot: "3 Aylık", not: "1. dönem geçici vergi içinde asgari KV" },
    ...aylikSet(7, yil), ...EDEFTER(7, `Mart ${yil}`),
    // Temmuz
    { ay: 7, gun: 31, ad: "GEKAP Beyannamesi (Nisan-Mayıs-Haziran)", kategori: "Vergi", periyot: "3 Aylık", not: `2. dönem — 31 Temmuz ${yil}.` },
    ...aylikSet(8, yil), ...EDEFTER(8, `Nisan ${yil}`),
    // Ağustos
    ...aylikSet(9, yil), ...EDEFTER(9, `Mayıs ${yil}`),
    // Eylül
    { ay: 9, gun: 26, ad: "3 Aylık Muhtasar Beyannamesi", kategori: "Vergi", periyot: "3 Aylık", not: `Nisan-Haziran ${yil} dönemi (10 ve daha az işçi)` },
    { ay: 9, gun: 26, ad: "GVK Geçici 67. Madde Stopaj Beyannamesi", kategori: "Vergi", periyot: "3 Aylık", not: `${yil} 2. dönem (Nisan-Haziran)` },
    { ay: 9, gun: 28, ad: "3 Aylık KDV Beyannamesi", kategori: "KDV", periyot: "3 Aylık", not: `Nisan-Haziran ${yil} dönemi` },
    ...aylikSet(10, yil), ...EDEFTER(10, `Haziran ${yil}`),
    // Ekim
    ...aylikSet(11, yil), ...EDEFTER(11, `Temmuz ${yil}`),
    // Kasım
    { ay: 11, gun: 2, ad: "GEKAP Beyannamesi (Temmuz-Ağustos-Eylül)", kategori: "Vergi", periyot: "3 Aylık", not: `3. dönem — 31 Ekim tatil ise ilk iş günü.` },
    { ay: 11, gun: 17, ad: "Geçici Vergi Beyannamesi", kategori: "Vergi", periyot: "3 Aylık", not: `2. dönem geçici vergi (Nisan-Haziran ${yil}) — izleyen ikinci ayın 17'si` },
    { ay: 11, gun: 17, ad: "Yurt İçi Asgari Kurumlar Vergisi (2. Geçici)", kategori: "Vergi", periyot: "3 Aylık", not: "2. dönem geçici vergi içinde asgari KV" },
    { ay: 11, gun: 26, ad: "3 Aylık Muhtasar Beyannamesi", kategori: "Vergi", periyot: "3 Aylık", not: `Temmuz-Eylül ${yil} dönemi (10 ve daha az işçi)` },
    { ay: 11, gun: 26, ad: "GVK Geçici 67. Madde Stopaj Beyannamesi", kategori: "Vergi", periyot: "3 Aylık", not: `${yil} 3. dönem (Temmuz-Eylül)` },
    { ay: 11, gun: 28, ad: "3 Aylık KDV Beyannamesi", kategori: "KDV", periyot: "3 Aylık", not: `Temmuz-Eylül ${yil} dönemi` },
    { ay: 11, gun: 30, ad: "Emlak Vergisi 2. Taksit", kategori: "Vergi", periyot: "Yıllık", not: `${yil} ikinci taksit` },
    { ay: 11, gun: 30, ad: "Çevre Temizlik Vergisi 2. Taksit", kategori: "Vergi", periyot: "Yıllık", not: `${yil} ikinci taksit` },
    { ay: 11, gun: 30, ad: "Veraset ve İntikal Vergisi 2. Taksit", kategori: "Vergi", periyot: "Yıllık", not: `${yil} ikinci taksit` },
    ...aylikSet(12, yil), ...EDEFTER(12, `Ağustos ${yil}`),
    // Aralık
    ...aylikSet(12, yil),
  ];
}

const takvimCache = new Map<number, TakvimKaydi[]>();

/** Yıl listesini önbellekle döndürür. */
export function takvimYiliCached(yil: number): TakvimKaydi[] {
  const cached = takvimCache.get(yil);
  if (cached) return cached;
  const liste = takvimYili(yil);
  takvimCache.set(yil, liste);
  return liste;
}

function benzersiz(kayitlar: TakvimKaydi[]): TakvimKaydi[] {
  const seen = new Set<string>();
  const out: TakvimKaydi[] = [];
  for (const k of kayitlar) {
    const key = `${k.ay}-${k.gun}-${k.ad}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(k);
  }
  return out.sort((a, b) => a.ay - b.ay || a.gun - b.gun);
}

/** 2026 ve 2027 yılları hazır; sonraki yıllar takvimYili() ile üretilir. */
export const TAKVIM_2026: TakvimKaydi[] = benzersiz(takvimYili(2026));
export const TAKVIM_2027: TakvimKaydi[] = benzersiz(takvimYili(2027));
export const TAKVIM_UNIQUE: TakvimKaydi[] = TAKVIM_2026;

/** Son tarih Date nesnesi (varsayılan: içinde bulunulan yıl). */
export function takvimTarih(k: TakvimKaydi, yil: number = new Date().getFullYear()): Date {
  return new Date(yil, k.ay - 1, k.gun);
}

export interface TakvimFiltre {
  periyot: "tumu" | "Aylık" | "3 Aylık" | "6 Aylık" | "Yıllık";
}

/** Sırada bekleyenler (bugünden itibaren artan). Yıl sonunda sonraki yıla geçer. */
export function takvimSiradaki(filtre: TakvimFiltre, bugun: Date = new Date()): { kayit: TakvimKaydi; tarih: Date; kalanGun: number }[] {
  const today0 = new Date(bugun.getFullYear(), bugun.getMonth(), bugun.getDate());
  const yil = today0.getFullYear();
  const hesapla = (hedefYil: number) =>
    benzersiz(takvimYiliCached(hedefYil)).map((k) => {
      const tarih = new Date(hedefYil, k.ay - 1, k.gun);
      const kalanGun = Math.round((tarih.getTime() - today0.getTime()) / 86400000);
      return { kayit: k, tarih, kalanGun };
    })
      .filter((x) => x.kalanGun >= 0)
      .filter((x) => filtre.periyot === "tumu" || x.kayit.periyot === filtre.periyot);

  const buYil = hesapla(yil);
  if (buYil.length > 0) return buYil.sort((a, b) => a.tarih.getTime() - b.tarih.getTime());
  return hesapla(yil + 1).sort((a, b) => a.tarih.getTime() - b.tarih.getTime());
}

/** Sıradaki son tarih. */
export function takvimSonraki(filtre: TakvimFiltre, bugun: Date = new Date()): { kayit: TakvimKaydi; tarih: Date; kalanGun: number } | null {
  const liste = takvimSiradaki(filtre, bugun);
  return liste[0] ?? null;
}

/** Son tarih tatile denk gelirse ilk iş gününe kaydır (basit: Pazar→Pazartesi, Cumartesi→Pazartesi). */
export function sonrakiIsGunu(d: Date): Date {
  const day = d.getDay();
  if (day === 0) return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  if (day === 6) return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 2);
  return d;
}
