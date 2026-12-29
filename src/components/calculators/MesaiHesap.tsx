import { formatInputValue } from "@/lib/finance/format";
import { useState, useMemo, useRef } from "react";
import { Input } from "@/components/ui/input";
import { Field, CalcCard, PrintHeader, ResultBox, ResultRow, ResultTotalRow, InfoNote } from "./shared";
import { CalcActions } from "./engine/CalcActions";
import type { ExcelSection } from "./engine/calcExport";
import { formatTRY, parseTurkishNumber } from "@/lib/finance/format";

/* ─────────────── Varsayılan oranlar (%) ─────────────── */

interface RateState {
  /** Fazla mesai_%150: kanuni fazla mesai zammı (saatlik ücretin 1,5 katı) */
  overtimeNormal: number;
  /** Tatil çalışması */
  holidayPay: number;
  /** Gece mesaisi ekstra (22:00-06:00) */
  nightShift: number;
  /** Kısmi süreli çalışma ek */
  partTimeExtra: number;
}

const DEFAULT_RATES: RateState = {
  overtimeNormal: 150,
  holidayPay: 200,
  nightShift: 27.5,
  // Kısmi süreli çalışma ek ödemesi varsayılan olarak kapalıdır; kullanıcı açarsa uygulanır.
  partTimeExtra: 0,
};

/* ─────────────── Yardımcı fonksiyonlar ─────────────── */

const gross2daily = (gross: number) => gross / 30;
const daily2hourly = (daily: number, gunlukSaat: number) => daily / (gunlukSaat > 0 ? gunlukSaat : 7.5);

/* ─────────────── Bileşen ─────────────── */

export function MesaiHesap() {
  const [brut, setBrut] = useState("20000");
  const [gunlukSaat, setGunlukSaat] = useState("7,5"); // yasal günlük çalışma süresi
  const [fazlaGunlukSaat, setFazlaGunlukSaat] = useState("2");
  const [geceSaat, setGeceSaat] = useState("0");
  const [tatilGun, setTatilGun] = useState("0");

  const [rates, setRates] = useState<RateState>(DEFAULT_RATES);
  const areaRef = useRef<HTMLDivElement>(null);

  const setRate = (key: keyof RateState, value: string) => {
    const num = parseTurkishNumber(value);
    setRates((prev) => ({ ...prev, [key]: Number.isFinite(num) ? num : 0 }));
  };

  const brutValue = parseTurkishNumber(brut);
  const gunlukSaatValue = parseTurkishNumber(gunlukSaat);
  const fazlaGunlukSaatValue = parseTurkishNumber(fazlaGunlukSaat);
  const geceSaatValue = parseTurkishNumber(geceSaat);
  const tatilGunValue = parseTurkishNumber(tatilGun);

  const sonuc = useMemo(() => {
    if (!Number.isFinite(brutValue) || brutValue <= 0) return null;

    const gunlukBrut = gross2daily(brutValue);
    const saatlikBrut = daily2hourly(gunlukBrut, gunlukSaatValue);

    // Türkiye'de ayda ortalama ~22,5 iş günü kabul edilir
    const aylikIsgunu = 22.5;

    // ── Fazla mesai ücreti (iş gününde)
    // Kullanıcı "fazlaGunlukSaat" kadar fazla mesai yapıyor,
    // bunun içinde gece saatleri de olabilir.
    // Fazla saat × saatlik × (fazlaMesaiOranı / 100) × 22,5
    const fazlaMesaiAylik =
      fazlaGunlukSaatValue * saatlikBrut * (rates.overtimeNormal / 100) * aylikIsgunu;

    // ── Gece mesai ek +%X
    // 22:00-06:00 arası çalışılan SAATLERE (fazla veya normal fark etmez) ek +%27,5 gibi
    // Burada geceSaatValue, o ayki TOPLAM gece çalışma saatini temsil eder.
    const geceEkAylik =
      geceSaatValue * saatlikBrut * (rates.nightShift / 100);

    // ── Tatil günü ücreti
    const tatilUcret = tatilGunValue * gunlukBrut * (rates.holidayPay / 100);

    // ── Kısmi süreli / ek ödemeler
    const kismiSuresiAylik = brutValue * (rates.partTimeExtra / 100);

    const toplamEk = fazlaMesaiAylik + geceEkAylik + tatilUcret + kismiSuresiAylik;
    const toplamAylikBrut = brutValue + toplamEk;

    return {
      gunlukBrut,
      saatlikBrut,
      fazlaMesaiAylik,
      geceEkAylik,
      tatilUcret,
      kismiSuresiAylik,
      toplamEk,
      toplamAylikBrut,
    };
  }, [
    brutValue,
    gunlukSaatValue,
    fazlaGunlukSaatValue,
    geceSaatValue,
    tatilGunValue,
    rates,
  ]);

  const rateInputs: { key: keyof RateState; label: string; suffix?: string }[] = [
    { key: "overtimeNormal", label: "Fazla Mesai (%150)", suffix: "%" },
    { key: "holidayPay", label: "Tatil Günü", suffix: "%" },
    { key: "nightShift", label: "Gece Mesai Ek", suffix: "%" },
    { key: "partTimeExtra", label: "Kısmi Süreli Ek", suffix: "%" },
  ];

  const excelSections: ExcelSection[] = [
    {
      title: "Girdiler",
      headers: ["Parametre", "Değer"],
      rows: [
        ["Aylık Brüt Ücret (₺)", brutValue],
        ["Günlük Çalışma Saati", gunlukSaatValue],
        ["Fazla Mesai (saat/gün)", fazlaGunlukSaatValue],
        ["Gece Mesai (saat/ay)", geceSaatValue],
        ["Tatil Günü (ayda)", tatilGunValue],
      ],
    },
    {
      title: "Oranlar (%)",
      headers: ["Oran", "Değer (%)"],
      rows: rateInputs.map(({ key, label }) => [label, rates[key]]),
    },
    {
      title: "Sonuçlar",
      headers: ["Kalem", "Tutar (₺)"],
      rows: sonuc
        ? [
            ["Günlük Brüt", sonuc.gunlukBrut],
            ["Saatlik Brüt", sonuc.saatlikBrut],
            ["Fazla Mesai (aylık)", sonuc.fazlaMesaiAylik],
            ["Gece Mesai Ek (aylık)", sonuc.geceEkAylik],
            ["Tatil Ücreti", sonuc.tatilUcret],
            ["Kısmi Süreli Ek", sonuc.kismiSuresiAylik],
            ["Toplam Ek Ödeme (aylık)", sonuc.toplamEk],
            ["Toplam Aylık Brüt", sonuc.toplamAylikBrut],
          ]
        : [],
      footers: sonuc ? [`Toplam Aylık Brüt: ${sonuc.toplamAylikBrut.toFixed(2)} TL`] : undefined,
    },
  ];

  return (
    <div className="print-area" ref={areaRef}>
      <PrintHeader
        title="Mesai Hesaplama Raporu"
        subtitle={sonuc ? `Aylık brüt ${formatTRY(brutValue)} · Toplam aylık brüt ${formatTRY(sonuc.toplamAylikBrut)}` : undefined}
      />
      <CalcCard
        title="İşçi Mesai Hesaplama"
        subtitle="Brüt aylık ücrete göre fazla mesai, gece ve tatil ücretlerini hesaplayın"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CalcActions
              excelName="mizan-mesai"
              excelTitle="Mesai Hesaplama"
              excelSheet="Mesai"
              excelSections={excelSections}
              pdfTargetRef={areaRef}
              pdfName="mizan-mesai"
              disabled={!sonuc}
            />
            <button
              type="button"
              className="print-hide text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
              onClick={() => setRates(DEFAULT_RATES)}
            >
              Varsayılana sıfırla
            </button>
          </div>
        }
      >
      <div className="grid gap-6">
        {/* Girdi alanları */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Aylık Brüt Ücret (₺)">
            <Input
              type="text"
              inputMode="decimal"
              value={brut}
              onChange={(e) => setBrut(formatInputValue(e.target.value))}
              placeholder="20.000,00"
            />
          </Field>
          <Field label="Günlük Çalışma Saati">
            <Input
              type="text"
              inputMode="decimal"
              value={gunlukSaat}
              onChange={(e) => setGunlukSaat(formatInputValue(e.target.value))}
            />
          </Field>
          <Field label="Fazla Mesai (saat/gün)">
            <Input
              type="text"
              inputMode="decimal"
              value={fazlaGunlukSaat}
              onChange={(e) => setFazlaGunlukSaat(formatInputValue(e.target.value))}
            />
          </Field>
          <Field label="Gece Mesai (saat/ay)">
            <Input
              type="text"
              inputMode="decimal"
              value={geceSaat}
              onChange={(e) => setGeceSaat(formatInputValue(e.target.value))}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Tatil Günü (ayda)">
            <Input
              type="text"
              inputMode="decimal"
              value={tatilGun}
              onChange={(e) => setTatilGun(formatInputValue(e.target.value))}
            />
          </Field>
        </div>

        {/* Oranlar (değiştirilebilir) */}
        <div>
          <p className="mb-3 text-xs font-medium text-muted-foreground">
            Oranlar (değiştirilebilir)
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rateInputs.map(({ key, label }) => (
              <div key={key} className="flex items-center gap-2">
                <span className="w-36 shrink-0 text-xs text-muted-foreground">
                  {label}
                </span>
                <Input
                  type="text"
                  inputMode="decimal"
                  value={String(rates[key])}
                  onChange={(e) => setRate(key, e.target.value)}
                  className="w-24"
                />
                <span className="text-xs text-muted-foreground">%</span>
              </div>
            ))}
          </div>
        </div>

        {/* Sonuçlar */}
        {sonuc && (
          <ResultBox>
            <ResultRow
              label="Günlük Brüt"
              value={formatTRY(sonuc.gunlukBrut)}
            />
            <ResultRow
              label={`Saatlik Brüt (÷ ${gunlukSaatValue > 0 ? gunlukSaatValue.toLocaleString("tr-TR") : "7,5"})`}
              value={formatTRY(sonuc.saatlikBrut)}
            />
            <ResultRow
              label="Fazla Mesai (aylık)"
              value={formatTRY(sonuc.fazlaMesaiAylik)}
            />
            {sonuc.geceEkAylik > 0 && (
              <ResultRow
                label="Gece Mesai Ek (aylık)"
                value={formatTRY(sonuc.geceEkAylik)}
              />
            )}
            {sonuc.tatilUcret > 0 && (
              <ResultRow
                label="Tatil Ücreti"
                value={formatTRY(sonuc.tatilUcret)}
              />
            )}
            {sonuc.kismiSuresiAylik > 0 && (
              <ResultRow
                label="Kısmi Süreli Ek"
                value={formatTRY(sonuc.kismiSuresiAylik)}
              />
            )}
            <ResultRow
              label="Toplam Ek Ödeme (aylık)"
              value={formatTRY(sonuc.toplamEk)}
              valueClassName="text-amber-600 dark:text-amber-400"
            />
            <ResultTotalRow
              label="Toplam Aylık Brüt"
              value={formatTRY(sonuc.toplamAylikBrut)}
            />
          </ResultBox>
        )}

        <InfoNote>
          Fazla mesai ayda 22,5 iş günü üzerinden hesaplanır; günlük brüt = aylık brüt ÷ 30,
          saatlik brüt = günlük brüt ÷ günlük çalışma saati. Gece mesai alanı aylık toplam gece
          saatidir. Kısmi süreli ek oranı 0 ise ek ödeme yapılmaz.
        </InfoNote>
      </div>
      </CalcCard>
    </div>
  );
}
