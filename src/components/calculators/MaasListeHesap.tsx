import { formatNumberInput, formatTRY, parseTurkishNumber } from "@/lib/finance/format";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Trash2, RotateCcw } from "lucide-react";
import {
  CalcCard,
  Field,
  InfoNote,
  PrintHeader,
  ResultBox,
  ResultRow,
  ResultTotalRow,
  formatNumber,
} from "./shared";
import { CalcActions } from "./engine/CalcActions";
import type { ExcelSection } from "./engine/calcExport";
import {
  brutHesaplaNetten,
  hesaplaMaasListeSatir,
  type MaasListeSatir,
  type MaasListeSonuc,
  type SgkTur,
} from "./engine/maasListe";

const AY_ADLARI = [
  "Ocak",
  "Şubat",
  "Mart",
  "Nisan",
  "Mayıs",
  "Haziran",
  "Temmuz",
  "Ağustos",
  "Eylül",
  "Ekim",
  "Kasım",
  "Aralık",
];

const STORAGE_KEY = "mizan-maas-liste-v1";

let idCounter = 0;
const yeniId = () => `ml${Date.now()}-${++idCounter}`;

function yeniSatir(): MaasListeSatir {
  return {
    id: yeniId(),
    sgkTuru: "normal",
    tcNo: "",
    adSoyad: "",
    brut: 0,
    gun: 30,
    mesaiSaat: 0,
    eksikGun: 0,
    avans: 0,
    bes: 0,
    icra: 0,
    aciklama: "",
  };
}

interface Kayit {
  ay: number;
  satirlar: MaasListeSatir[];
}

function kayitYukle(): Kayit {
  const varsayilanAy = new Date().getMonth() + 1;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Kayit>;
      if (Array.isArray(parsed.satirlar)) {
        const satirlar = parsed.satirlar.map((raw) => {
          const eski = raw as Partial<MaasListeSatir> & { sgk?: string };
          const { sgk: eskiSgk, ...kalan } = eski;
          const eskiEmekli = typeof eskiSgk === "string" && /emekl/i.test(eskiSgk);
          const sgkTuru: SgkTur =
            eski.sgkTuru === "emekli" ||
            (eski.sgkTuru !== "normal" && eskiEmekli)
              ? "emekli"
              : "normal";
          return {
            ...yeniSatir(),
            ...kalan,
            sgkTuru,
            id: eski.id || yeniId(),
          };
        });
        return {
          ay:
            typeof parsed.ay === "number" && parsed.ay >= 1 && parsed.ay <= 12
              ? parsed.ay
              : varsayilanAy,
          satirlar: satirlar.length > 0 ? satirlar : [yeniSatir()],
        };
      }
    }
  } catch {
    // Bozuk veri — temiz başlangıca dön.
  }
  return { ay: varsayilanAy, satirlar: [yeniSatir()] };
}

/** Tutar/saat girişi: Türkçe biçimli metin → sayı. */
function NumInput({
  value,
  onChange,
  className,
}: {
  value: number;
  onChange: (v: number) => void;
  className?: string;
}) {
  return (
    <Input
      type="text"
      inputMode="decimal"
      value={formatNumberInput(value)}
      onChange={(e) => onChange(parseTurkishNumber(e.target.value) || 0)}
      placeholder="0"
      className={`h-8 w-full min-w-0 px-1.5 text-right text-xs tabular-nums ${className ?? ""}`}
    />
  );
}

/**
 * Net ücret alanı: yazarken girilen metin korunur, değiştikçe brüt ücret
 * netten brüte hesaplanır; odak bırakılınca hesaplanan net gösterilir.
 */
function NetInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: number) => void;
}) {
  const [metin, setMetin] = useState<string | null>(null);
  return (
    <Input
      type="text"
      inputMode="decimal"
      value={metin ?? formatNumberInput(Math.round(value * 100) / 100)}
      onChange={(e) => {
        setMetin(e.target.value);
        onChange(parseTurkishNumber(e.target.value) || 0);
      }}
      onBlur={() => setMetin(null)}
      placeholder="0"
      className="h-8 w-full min-w-0 px-1.5 text-right text-xs tabular-nums"
    />
  );
}

export function MaasListeHesap() {
  const [initial] = useState(kayitYukle);
  const [ay, setAy] = useState(initial.ay);
  const [satirlar, setSatirlar] = useState<MaasListeSatir[]>(initial.satirlar);
  const areaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ay, satirlar } satisfies Kayit),
      );
    } catch {
      // Depo dolu/erişilemez — bu oturumda korunur.
    }
  }, [ay, satirlar]);

  const guncelle = (id: string, patch: Partial<MaasListeSatir>) =>
    setSatirlar((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  const sonuclar = useMemo(
    () => satirlar.map((s) => hesaplaMaasListeSatir(s, ay)),
    [satirlar, ay],
  );

  const toplam = useMemo(() => {
    return sonuclar.reduce(
      (acc, r) => ({
        brut: acc.brut + r.toplamBrut,
        ssk: acc.ssk + r.sskIsci + r.issizlikIsci,
        gv: acc.gv + r.gv,
        damga: acc.damga + r.damga,
        bes: acc.bes + r.bes,
        avans: acc.avans + r.avans,
        icra: acc.icra + r.icra,
        netOdenecek: acc.netOdenecek + r.netOdenecek,
      }),
      { brut: 0, ssk: 0, gv: 0, damga: 0, bes: 0, avans: 0, icra: 0, netOdenecek: 0 },
    );
  }, [sonuclar]);

  // Yalnızca adı veya brütü girilen satırlar hesaba katılır
  const aktifIndeksler = satirlar
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.adSoyad.trim() !== "" || s.brut > 0);

  const excelSections: ExcelSection[] = [
    {
      title: `Maaş Listesi — ${AY_ADLARI[ay - 1]} 2026`,
      headers: [
        "S.No",
        "SGK",
        "T.C.No",
        "Adı Soyadı",
        "Brüt Ücret",
        "Net Ücret",
        "Gün",
        "Mesai Saat",
        "Eksik Gün / İzin",
        "Avans",
        "BES",
        "İcra",
        "Net Ödenecek",
        "Açıklama",
      ],
      rows: satirlar.map((s, i) => {
        const r = sonuclar[i];
        return [
          i + 1,
          s.sgkTuru === "emekli" ? "EMEKLİ" : "NORMAL",
          s.tcNo,
          s.adSoyad,
          s.brut,
          Number(r.net.toFixed(2)),
          s.gun,
          s.mesaiSaat,
          s.eksikGun,
          s.avans,
          s.bes,
          s.icra,
          Number(r.netOdenecek.toFixed(2)),
          s.aciklama,
        ];
      }),
      footers: [
        `Toplam Brüt (hak edilen + mesai): ${toplam.brut.toFixed(2)} TL · Toplam Net Ödenecek: ${toplam.netOdenecek.toFixed(2)} TL`,
      ],
    },
    {
      title: "Kişi Bazlı Kesinti Dökümü",
      headers: [
        "Adı Soyadı",
        "Hak Edilen Gün",
        "Hak Edilen Brüt",
        "Mesai",
        "SGK İşçi",
        "İşsizlik İşçi",
        "Gelir Vergisi",
        "Damga Vergisi",
        "BES",
        "Avans",
        "İcra",
        "Net Ödenecek",
      ],
      rows: satirlar.map((s, i) => {
        const r = sonuclar[i];
        return [
          s.adSoyad,
          r.hakEdilenGun,
          Number(r.hakEdilenBrut.toFixed(2)),
          Number(r.mesaiBrut.toFixed(2)),
          Number(r.sskIsci.toFixed(2)),
          Number(r.issizlikIsci.toFixed(2)),
          Number(r.gv.toFixed(2)),
          Number(r.damga.toFixed(2)),
          r.bes,
          r.avans,
          r.icra,
          Number(r.netOdenecek.toFixed(2)),
        ];
      }),
      notes: [
        "Eksik gün/izin: günlük brüt = aylık brüt ÷ 30; hak edilen brüt = aylık brüt × (gün − eksik gün) ÷ 30.",
        "Mesai: saatlik brüt = aylık brüt ÷ 225; fazla mesai = saat × saatlik brüt × 1,5.",
        "SGK işçi %14 + işsizlik %1 (tavan 297.270 ₺/ay). Emekli (SGDP) personelde yalnızca SGK işçi %14 kesilir, işsizlik primi kesilmez. Gelir vergisi 2026 ücret tarifesiyle kümülatif hesaplanır; asgari ücret istisnası uygulanır. Damga binde 7,59 (asgari ücret istisnalı).",
        "BES işçi katkısı gelir vergisi matrahından indirilir (GVK m.89) ve netten kesilir. Avans ve icra kesintileri net ödenecek tutardan düşülür.",
        "Önceki ayların gelir vergisi matrahı aynı ücret varsayımıyla birikmiş kabul edilir.",
      ],
    },
  ];

  return (
    <div className="print-area" ref={areaRef}>
      <PrintHeader
        title="Maaş Listesi (Bordro) Raporu"
        subtitle={`${AY_ADLARI[ay - 1]} 2026 · ${aktifIndeksler.length} personel · Toplam net ödenecek ${formatTRY(toplam.netOdenecek)}`}
      />
      <CalcCard
        title="Maaş Listesi"
        subtitle="Personel bazında brüt/net ücret, SGK türü (normal/emekli), eksik gün, mesai, avans, BES ve icra kesintileriyle net ödenecek maaş"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 print-hide"
              onClick={() => setSatirlar((l) => [...l, yeniSatir()])}
            >
              <Plus className="size-3.5" /> Personel Ekle
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5 print-hide text-muted-foreground"
              onClick={() => setSatirlar([yeniSatir()])}
              title="Tüm satırları temizle"
            >
              <RotateCcw className="size-3.5" /> Temizle
            </Button>
            <CalcActions
              excelName="mizan-maas-liste"
              excelTitle="Maaş Listesi"
              excelSheet="Maaş Listesi"
              excelSections={excelSections}
              pdfTargetRef={areaRef}
              pdfName="mizan-maas-liste"
              disabled={aktifIndeksler.length === 0}
            />
          </div>
        }
      >
        <div className="grid gap-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Ücret Ayı" hint="Kümülatif gelir vergisi dilimi bu aya göre hesaplanır">
              <Select
                value={String(ay)}
                onValueChange={(v) => setAy(Number(v) || 1)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {AY_ADLARI.map((ad, i) => (
                    <SelectItem key={ad} value={String(i + 1)}>
                      {ad} 2026
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <div className="rounded-lg border bg-muted/30 px-4 py-3 text-xs leading-5 text-muted-foreground sm:col-span-2">
              Brüt ücret aylık (30 gün) tutardır. NET ÜCRET alanına değer girerseniz brüt
              ücret otomatik hesaplanır. Gün varsayılan 30'dur; eksik gün / izin girildiğinde
              hak edilen brüt gün oranında azalır. Mesai saati saatlik brütün 1,5 katıyla
              eklenir. SGK türü NORMAL ise işçi payı %15 (SGK %14 + işsizlik %1), EMEKLİ ise
              yalnızca %14 (SGDP) kesilir. Gelir vergisi 2026 tarifesiyle kümülatif hesaplanır.
            </div>
          </div>

          <div className="rounded-lg border">
            <table className="w-full table-fixed text-xs">
              <colgroup>
                <col className="w-[3%]" />
                <col className="w-[7%]" />
                <col className="w-[8%]" />
                <col className="w-[11%]" />
                <col className="w-[8%]" />
                <col className="w-[8%]" />
                <col className="w-[4.5%]" />
                <col className="w-[5%]" />
                <col className="w-[5.5%]" />
                <col className="w-[7%]" />
                <col className="w-[6.5%]" />
                <col className="w-[6.5%]" />
                <col className="w-[8.5%]" />
                <col className="w-[8.5%]" />
                <col className="w-[3%] print-hide" />
              </colgroup>
              <thead>
                <tr className="border-b bg-muted/50 text-left text-muted-foreground">
                  <th className="px-1.5 py-2.5 text-center font-semibold">S.NO</th>
                  <th className="px-1.5 py-2.5 font-semibold">SGK</th>
                  <th className="px-1.5 py-2.5 font-semibold">T.C.NO</th>
                  <th className="px-1.5 py-2.5 font-semibold">ADI SOYADI</th>
                  <th className="px-1.5 py-2.5 text-right font-semibold">BRÜT ÜCRET</th>
                  <th className="px-1.5 py-2.5 text-right font-semibold">NET ÜCRET</th>
                  <th className="px-1.5 py-2.5 text-center font-semibold">GÜN</th>
                  <th className="px-1.5 py-2.5 text-center font-semibold">MESAİ SAAT</th>
                  <th className="px-1.5 py-2.5 text-center font-semibold">EKSİK GÜN / İZİN</th>
                  <th className="px-1.5 py-2.5 text-right font-semibold">AVANS</th>
                  <th className="px-1.5 py-2.5 text-right font-semibold">BES</th>
                  <th className="px-1.5 py-2.5 text-right font-semibold">İCRA</th>
                  <th className="px-1.5 py-2.5 text-right font-semibold">NET ÖDENECEK</th>
                  <th className="px-1.5 py-2.5 font-semibold">AÇIKLAMA</th>
                  <th className="px-1.5 py-2.5 print-hide" />
                </tr>
              </thead>
              <tbody>
                {satirlar.map((s, i) => {
                  const r = sonuclar[i];
                  return (
                    <tr key={s.id} className="border-b border-border/50 align-middle">
                      <td className="px-1.5 py-2 text-center font-medium">{i + 1}</td>
                      <td className="px-1.5 py-2">
                        <Select
                          value={s.sgkTuru}
                          onValueChange={(v) =>
                            guncelle(s.id, { sgkTuru: v === "emekli" ? "emekli" : "normal" })
                          }
                        >
                          <SelectTrigger className="h-8 w-full min-w-0 px-1.5 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="normal">NORMAL</SelectItem>
                            <SelectItem value="emekli">EMEKLİ</SelectItem>
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          value={s.tcNo}
                          onChange={(e) => guncelle(s.id, { tcNo: e.target.value })}
                          placeholder="T.C. No"
                          className="h-8 w-full text-xs tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          value={s.adSoyad}
                          onChange={(e) => guncelle(s.id, { adSoyad: e.target.value })}
                          placeholder="Adı Soyadı"
                          className="h-8 w-full text-xs"
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <NumInput
                          value={s.brut}
                          onChange={(v) => guncelle(s.id, { brut: v })}
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <NetInput
                          value={r.net}
                          onChange={(net) => {
                            const brut = brutHesaplaNetten(net, s, ay);
                            if (brut !== null) guncelle(s.id, { brut });
                          }}
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <NumInput
                          value={s.gun}
                          onChange={(v) => guncelle(s.id, { gun: Math.min(30, Math.max(0, v)) })}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <NumInput
                          value={s.mesaiSaat}
                          onChange={(v) => guncelle(s.id, { mesaiSaat: v })}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <NumInput
                          value={s.eksikGun}
                          onChange={(v) => guncelle(s.id, { eksikGun: v })}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <NumInput
                          value={s.avans}
                          onChange={(v) => guncelle(s.id, { avans: v })}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <NumInput
                          value={s.bes}
                          onChange={(v) => guncelle(s.id, { bes: v })}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <NumInput
                          value={s.icra}
                          onChange={(v) => guncelle(s.id, { icra: v })}
                        />
                      </td>
                      <td className="px-2 py-2 text-right font-mono font-semibold tabular-nums">
                        <span
                          className={
                            r.netOdenecek < 0 ? "text-destructive" : "text-foreground"
                          }
                        >
                          {formatTRY(r.netOdenecek)}
                        </span>
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          value={s.aciklama}
                          onChange={(e) => guncelle(s.id, { aciklama: e.target.value })}
                          placeholder="Açıklama"
                          className="h-8 w-full text-xs"
                        />
                      </td>
                      <td className="px-2 py-2 text-center print-hide">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-7 text-muted-foreground"
                          onClick={() =>
                            setSatirlar((l) =>
                              l.length <= 1
                                ? [yeniSatir()]
                                : l.filter((x) => x.id !== s.id),
                            )
                          }
                          title="Satırı sil"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ResultBox>
            <ResultRow
              label="Toplam Brüt (hak edilen + mesai)"
              value={`${formatNumber(toplam.brut)} ₺`}
            />
            <ResultRow
              label="SGK İşçi + İşsizlik (%15)"
              value={`−${formatNumber(toplam.ssk)} ₺`}
            />
            <ResultRow
              label="Gelir Vergisi"
              value={`−${formatNumber(toplam.gv)} ₺`}
            />
            <ResultRow
              label="Damga Vergisi"
              value={`−${formatNumber(toplam.damga)} ₺`}
            />
            <ResultRow label="BES" value={`−${formatNumber(toplam.bes)} ₺`} />
            <ResultRow label="Avans" value={`−${formatNumber(toplam.avans)} ₺`} />
            <ResultRow label="İcra" value={`−${formatNumber(toplam.icra)} ₺`} />
            <ResultTotalRow
              label="Toplam Net Ödenecek"
              value={`${formatNumber(toplam.netOdenecek)} ₺`}
            />
          </ResultBox>

          {aktifIndeksler.length > 0 && (
            <CalcCard
              title="Kişi Bazlı Kesinti Dökümü"
              subtitle="Her personelin hak edilen brütü, vergi ve kesintileri"
            >
              <div>
                <table className="w-full table-fixed text-xs">
                  <colgroup>
                    <col className="w-[16%]" />
                    {Array.from({ length: 11 }).map((_, i) => (
                      <col key={i} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-2 pr-2 font-medium">Adı Soyadı</th>
                      <th className="py-2 pr-2 text-right font-medium">Hak Edilen Gün</th>
                      <th className="py-2 pr-2 text-right font-medium">Hak Edilen Brüt</th>
                      <th className="py-2 pr-2 text-right font-medium">Mesai</th>
                      <th className="py-2 pr-2 text-right font-medium">SGK İşçi</th>
                      <th className="py-2 pr-2 text-right font-medium">İşsizlik</th>
                      <th className="py-2 pr-2 text-right font-medium">Gelir V.</th>
                      <th className="py-2 pr-2 text-right font-medium">Damga V.</th>
                      <th className="py-2 pr-2 text-right font-medium">BES</th>
                      <th className="py-2 pr-2 text-right font-medium">Avans</th>
                      <th className="py-2 pr-2 text-right font-medium">İcra</th>
                      <th className="py-2 text-right font-medium">Net Ödenecek</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aktifIndeksler.map(({ s, i }) => {
                      const r: MaasListeSonuc = sonuclar[i];
                      return (
                        <tr key={s.id} className="border-b border-border/50">
                          <td className="py-2 pr-3 font-medium">{s.adSoyad || "—"}</td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">
                            {r.hakEdilenGun}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">
                            {formatNumber(r.hakEdilenBrut)}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">
                            {formatNumber(r.mesaiBrut)}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">
                            {formatNumber(r.sskIsci)}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">
                            {formatNumber(r.issizlikIsci)}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">
                            {formatNumber(r.gv)}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">
                            {formatNumber(r.damga)}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">
                            {formatNumber(r.bes)}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">
                            {formatNumber(r.avans)}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">
                            {formatNumber(r.icra)}
                          </td>
                          <td className="py-2 text-right font-mono font-medium tabular-nums">
                            {formatNumber(r.netOdenecek)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CalcCard>
          )}

          <InfoNote>
            Eksik gün / izin ücretsiz izin sayılır: hak edilen brüt = aylık brüt × (gün − eksik
            gün) ÷ 30. Fazla mesai = saat × (aylık brüt ÷ 225) × 1,5. SGK işçi payı %14 +
            işsizlik %1 (tavan 297.270 ₺/ay); emekli (SGDP) personelde işsizlik primi kesilmez,
            yalnızca SGK işçi payı %14 uygulanır. NET ÜCRET alanına girilen tutara göre brüt
            ücret netten brüte hesaplanır. Gelir vergisi 2026 ücret tarifesiyle kümülatif
            hesaplanır, asgari ücret istisnası uygulanır; damga vergisi binde 7,59'dur (asgari
            ücrete isabet eden kısım istisna). BES işçi katkısı gelir vergisi matrahından
            indirilir (GVK m.89) ve netten kesilir. Avans ve icra tutarları net ödenecek
            tutardan düşülür. Hesaplama bilgi amaçlıdır, resmî bordro yerine geçmez.
          </InfoNote>
        </div>
      </CalcCard>
    </div>
  );
}
