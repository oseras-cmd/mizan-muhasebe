/**
 * Aylık maaş listesi (bordro) motoru — personele ait brüt ücretten eksik gün,
 * mesai, avans, BES ve icra kesintilerini düşerek net ödenecek tutarı bulur.
 *
 * Gelir vergisi, `gelirVergisiDilim` 2026 ücret tarifesi ile kümülatif hesaplanır
 * (önceki ayların matrahı aynı ücret varsayımıyla birikmiş kabul edilir).
 * Asgari ücret GV ve damga istisnası uygulanır (GVK ek md.).
 * BES işçi katkısı gelir vergisi matrahından indirilir (GVK m.89).
 */

import {
  ASGARI_UCRET_BRUT,
  ASGARI_UCRET_ISTISNA,
  SGK_TAVAN_AYLIK,
  hesaplaYillik,
} from "./gelirVergisiDilim";

/** Aylık çalışma saati: 30 gün × 7,5 saat */
export const AYLIK_SAAT = 225;
/** Fazla mesai zammı: saatlik brütün 1,5 katı (İş Kanunu m.41) */
export const MESAI_ZAM_ORANI = 1.5;
/** Damga vergisi binde 7,59 */
export const DAMGA_ORAN = 0.00759;

/** SGK türü: normal çalışan veya emekli (SGDP) */
export type SgkTur = "normal" | "emekli";

/** İşçi SGK payı (normal ve emekli/SGDP'de aynı) */
export const ISCI_SGK_ORAN = 0.14;
/** İşçi işsizlik payı — yalnızca normal çalışanda kesilir */
export const ISCI_ISSIZLIK_ORAN = 0.01;

export interface MaasListeSatir {
  id: string;
  /** SGK türü: normal çalışan veya emekli (SGDP) */
  sgkTuru: SgkTur;
  tcNo: string;
  adSoyad: string;
  /** Aylık brüt ücret (30 gün için) */
  brut: number;
  /** Ayın gün sayısı (genelde 30) */
  gun: number;
  /** Fazla mesai (saat/ay) */
  mesaiSaat: number;
  /** Ücretsiz izin / eksik gün */
  eksikGun: number;
  /** Avans kesintisi (₺) */
  avans: number;
  /** BES işçi katkısı (₺) */
  bes: number;
  /** İcra kesintisi (₺) */
  icra: number;
  aciklama: string;
}

export interface MaasListeSonuc {
  hakEdilenGun: number;
  hakEdilenBrut: number;
  mesaiBrut: number;
  toplamBrut: number;
  sskIsci: number;
  issizlikIsci: number;
  gvMatrahi: number;
  gv: number;
  damga: number;
  bes: number;
  avans: number;
  icra: number;
  /** Vergi ve BES sonrası net (avans/icra öncesi) */
  net: number;
  /** Fiilen ödenecek tutar (avans ve icra düşülmüş) */
  netOdenecek: number;
}

const ucretVergisi = (matrah: number) => hesaplaYillik(matrah, "ucret").toplamVergi;

/** Tek personelin aylık bordro sonucunu hesaplar. `ay`: 1 = Ocak … 12 = Aralık. */
export function hesaplaMaasListeSatir(
  s: MaasListeSatir,
  ay: number = 1,
): MaasListeSonuc {
  const brut = Math.max(0, s.brut);
  const gun = Math.max(0, Math.min(30, s.gun));
  const hakEdilenGun = Math.max(0, gun - Math.max(0, s.eksikGun));

  // Eksik gün / izin: günlük brüt = aylık brüt ÷ 30
  const hakEdilenBrut = (brut * hakEdilenGun) / 30;
  const saatlikBrut = brut / AYLIK_SAAT;
  const mesaiBrut = Math.max(0, s.mesaiSaat) * saatlikBrut * MESAI_ZAM_ORANI;
  const toplamBrut = hakEdilenBrut + mesaiBrut;

  const sgkMatrah = Math.min(toplamBrut, SGK_TAVAN_AYLIK);
  const emekli = s.sgkTuru === "emekli";
  // Emekli (SGDP): işçi SGK payı %14, işsizlik primi kesilmez.
  const sskIsci = sgkMatrah * ISCI_SGK_ORAN;
  const issizlikIsci = emekli ? 0 : sgkMatrah * ISCI_ISSIZLIK_ORAN;

  const bes = Math.max(0, s.bes);
  const gvMatrahi = Math.max(0, toplamBrut - sskIsci - issizlikIsci - bes);

  const ayNo = Math.max(1, Math.min(12, Math.round(ay) || 1));
  const kumOnceki = gvMatrahi * (ayNo - 1);
  const kum = kumOnceki + gvMatrahi;
  const gvBrut = Math.max(0, ucretVergisi(kum) - ucretVergisi(kumOnceki));
  // Asgari ücret istisnası: asgari ücret matrahına isabet eden vergi mahsup edilir
  const istisna = Math.min(
    gvBrut,
    Math.max(
      0,
      ucretVergisi(kumOnceki + ASGARI_UCRET_ISTISNA) - ucretVergisi(kumOnceki),
    ),
  );
  const gv = Math.max(0, gvBrut - istisna);

  // Damga vergisi: asgari ücrete isabet eden kısım istisna
  const damga = Math.max(0, toplamBrut - ASGARI_UCRET_BRUT) * DAMGA_ORAN;

  const net = toplamBrut - sskIsci - issizlikIsci - gv - damga - bes;
  const avans = Math.max(0, s.avans);
  const icra = Math.max(0, s.icra);
  const netOdenecek = net - avans - icra;

  return {
    hakEdilenGun,
    hakEdilenBrut,
    mesaiBrut,
    toplamBrut,
    sskIsci,
    issizlikIsci,
    gvMatrahi,
    gv,
    damga,
    bes,
    avans,
    icra,
    net,
    netOdenecek,
  };
}

/**
 * Net ücretten brüt ücreti bulur (avans/icra öncesi net = SGK, GV, damga ve BES
 * sonrası tutar). Eksik gün, mesai, BES, SGK türü ve ay aynen dikkate alınır.
 * Brüt neti etkilemiyorsa (hiç hak edilen gün ve mesai yoksa) null döner.
 */
export function brutHesaplaNetten(
  hedefNet: number,
  s: MaasListeSatir,
  ay: number = 1,
): number | null {
  if (!(hedefNet > 0)) return 0;
  const gun = Math.max(0, Math.min(30, s.gun));
  const hakEdilenGun = Math.max(0, gun - Math.max(0, s.eksikGun));
  if (hakEdilenGun === 0 && Math.max(0, s.mesaiSaat) === 0) return null;

  const netIcin = (brut: number) => hesaplaMaasListeSatir({ ...s, brut }, ay).net;
  let lo = 0;
  let hi = Math.max(10_000, hedefNet * 4);
  // Üst sınırı net hedefi aşana kadar büyüt.
  for (let i = 0; i < 60 && netIcin(hi) < hedefNet; i++) hi *= 2;
  if (netIcin(hi) < hedefNet) return null;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (netIcin(mid) < hedefNet) lo = mid;
    else hi = mid;
  }
  return Number(((lo + hi) / 2).toFixed(2));
}
