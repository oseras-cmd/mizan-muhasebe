import { describe, expect, test } from "bun:test";
import {
  brutHesaplaNetten,
  hesaplaMaasListeSatir,
  type MaasListeSatir,
} from "../src/components/calculators/engine/maasListe";
import { hesaplaMaas } from "../src/components/calculators/engine/maas";

function satir(over: Partial<MaasListeSatir> = {}): MaasListeSatir {
  return {
    id: "p1",
    sgkTuru: "normal",
    tcNo: "",
    adSoyad: "Test Personel",
    brut: 45_000,
    gun: 30,
    mesaiSaat: 0,
    eksikGun: 0,
    avans: 0,
    bes: 0,
    icra: 0,
    aciklama: "",
    ...over,
  };
}

describe("Maaş listesi (bordro) hesabı", () => {
  test("eksik gün, mesai, avans, BES ve icra yokken Maaş Hesabı ile aynı neti verir", () => {
    const secenek = { asgariIstisna: true, indirimliPrim: false };
    const maas = hesaplaMaas(45_000, secenek).satirlar;
    for (const ay of [1, 6, 12]) {
      const r = hesaplaMaasListeSatir(satir(), ay);
      expect(r.gv).toBeCloseTo(maas[ay - 1].gv, 4);
      expect(r.damga).toBeCloseTo(maas[ay - 1].damga, 4);
      expect(r.sskIsci).toBeCloseTo(maas[ay - 1].sskIsci, 4);
      expect(r.net).toBeCloseTo(maas[ay - 1].net, 4);
      expect(r.netOdenecek).toBeCloseTo(maas[ay - 1].net, 4);
    }
  });

  test("eksik gün brütü gün oranında azaltır", () => {
    const r = hesaplaMaasListeSatir(satir({ brut: 55_000, eksikGun: 2 }), 1);
    expect(r.hakEdilenGun).toBe(28);
    expect(r.hakEdilenBrut).toBeCloseTo((55_000 * 28) / 30, 2);
    expect(r.toplamBrut).toBeCloseTo((55_000 * 28) / 30, 2);
  });

  test("mesai saati saatlik brütün 1,5 katı üzerinden eklenir", () => {
    const r = hesaplaMaasListeSatir(satir({ brut: 45_000, mesaiSaat: 10 }), 1);
    const saatlik = 45_000 / 225;
    expect(r.mesaiBrut).toBeCloseTo(10 * saatlik * 1.5, 2);
    expect(r.toplamBrut).toBeCloseTo(45_000 + r.mesaiBrut, 2);
  });

  test("avans ve icra net ödenecek tutardan düşülür, neti değiştirmez", () => {
    const temel = hesaplaMaasListeSatir(satir(), 1);
    const r = hesaplaMaasListeSatir(satir({ avans: 2_000, icra: 1_500 }), 1);
    expect(r.net).toBeCloseTo(temel.net, 4);
    expect(r.netOdenecek).toBeCloseTo(temel.net - 3_500, 4);
  });

  test("BES hem netten kesilir hem GV matrahını düşürür", () => {
    const temel = hesaplaMaasListeSatir(satir(), 1);
    const r = hesaplaMaasListeSatir(satir({ bes: 1_000 }), 1);
    expect(r.gvMatrahi).toBeCloseTo(temel.gvMatrahi - 1_000, 2);
    expect(r.gv).toBeLessThan(temel.gv);
    expect(r.net).toBeCloseTo(temel.net - 1_000 + (temel.gv - r.gv), 2);
    expect(r.netOdenecek).toBeCloseTo(r.net, 4);
  });

  test("SGK tavanı aşan brütte prim tavanla sınırlı", () => {
    const r = hesaplaMaasListeSatir(satir({ brut: 400_000 }), 1);
    expect(r.sskIsci).toBeCloseTo(297_270 * 0.14, 2);
    expect(r.issizlikIsci).toBeCloseTo(297_270 * 0.01, 2);
  });

  test("asgari ücretli 55.000 ₺ örneği: net 55.000 eksi kesintiler", () => {
    const r = hesaplaMaasListeSatir(
      satir({
        adSoyad: "Örnek",
        brut: 55_000,
        gun: 30,
        mesaiSaat: 0,
        eksikGun: 0,
        avans: 0,
        bes: 0,
        icra: 0,
      }),
      1,
    );
    expect(r.sskIsci).toBeCloseTo(7_700, 2);
    expect(r.issizlikIsci).toBeCloseTo(550, 2);
    expect(r.netOdenecek).toBeCloseTo(
      55_000 - 8_250 - r.gv - r.damga,
      2,
    );
    expect(r.gv).toBeGreaterThan(0);
  });

  test("emekli (SGDP): işsizlik primi kesilmez, SGK işçi %14 kalır", () => {
    const normal = hesaplaMaasListeSatir(satir(), 1);
    const emekli = hesaplaMaasListeSatir(satir({ sgkTuru: "emekli" }), 1);
    expect(emekli.sskIsci).toBeCloseTo(normal.sskIsci, 4);
    expect(emekli.issizlikIsci).toBe(0);
    // İşsizlik kesilmez; GV matrahı arttığı için gelir vergisi de artar.
    expect(emekli.gvMatrahi).toBeCloseTo(normal.gvMatrahi + normal.issizlikIsci, 4);
    expect(emekli.net).toBeCloseTo(
      normal.net + normal.issizlikIsci - (emekli.gv - normal.gv),
      4,
    );
  });

  test("net ücretten brüt ücret geri hesaplanır (normal ve emekli)", () => {
    for (const sgkTuru of ["normal", "emekli"] as const) {
      for (const ay of [1, 6, 12]) {
        const hedef = satir({ sgkTuru, brut: 55_000, eksikGun: 2, bes: 500, mesaiSaat: 4 });
        const net = hesaplaMaasListeSatir(hedef, ay).net;
        const brut = brutHesaplaNetten(net, { ...hedef, brut: 0 }, ay);
        expect(brut).not.toBeNull();
        expect(hesaplaMaasListeSatir({ ...hedef, brut: brut! }, ay).net).toBeCloseTo(net, 1);
      }
    }
  });
});
