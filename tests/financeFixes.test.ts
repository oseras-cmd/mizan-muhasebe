import { beforeEach, describe, expect, test } from "bun:test";
import {
  addTransaction,
  deleteTransaction,
  getFinanceData,
  resetFinanceData,
  updateTransaction,
} from "../src/lib/finance/store";
import { createEmptyData } from "../src/lib/finance/seed";
import {
  TAKVIM_2027,
  takvimSiradaki,
} from "../src/components/calculators/engine/vergiTakvimi";
import { todayIso } from "../src/lib/finance/format";

beforeEach(() => {
  resetFinanceData();
});

describe("işlem düzeltme", () => {
  test("tutar ve tür değişince bakiye yeniden hesaplanır", () => {
    const tx = addTransaction({
      type: "gider",
      description: "Test gideri",
      category: "Diğer",
      accountId: "bank-1",
      amount: 100,
      date: todayIso(),
    });
    const before = getFinanceData().accounts.find((a) => a.id === "bank-1")!.balance;

    updateTransaction(tx.id, { type: "gelir", amount: 250 });

    const after = getFinanceData().accounts.find((a) => a.id === "bank-1")!.balance;
    // Eski gider geri alınır (+100), yeni gelir eklenir (+250)
    expect(after).toBeCloseTo(before + 350, 2);
    expect(getFinanceData().transactions.find((t) => t.id === tx.id)!.amount).toBe(250);
  });

  test("hesap değişince iki bakiye de güncellenir", () => {
    const tx = addTransaction({
      type: "gider",
      description: "Hesap taşıma",
      category: "Diğer",
      accountId: "bank-1",
      amount: 400,
      date: todayIso(),
    });
    const bank = getFinanceData().accounts.find((a) => a.id === "bank-1")!.balance;
    const kasa = getFinanceData().accounts.find((a) => a.id === "kasa-1")!.balance;

    updateTransaction(tx.id, { accountId: "kasa-1" });

    expect(getFinanceData().accounts.find((a) => a.id === "bank-1")!.balance).toBeCloseTo(bank + 400, 2);
    expect(getFinanceData().accounts.find((a) => a.id === "kasa-1")!.balance).toBeCloseTo(kasa - 400, 2);
  });

  test("işlem silinince bakiye geri alınır", () => {
    const tx = addTransaction({
      type: "gelir",
      description: "Silinecek gelir",
      category: "Satış",
      accountId: "bank-1",
      amount: 300,
      date: todayIso(),
    });
    const before = getFinanceData().accounts.find((a) => a.id === "bank-1")!.balance;
    deleteTransaction(tx.id);
    expect(getFinanceData().accounts.find((a) => a.id === "bank-1")!.balance).toBeCloseTo(before - 300, 2);
  });
});

describe("boş başlangıç", () => {
  test("boş veri hiç kayıt içermez", () => {
    const empty = createEmptyData();
    expect(empty.accounts).toEqual([]);
    expect(empty.transactions).toEqual([]);
    expect(empty.upcomingPayments).toEqual([]);
    expect(empty.todos).toEqual([]);
  });
});

describe("vergi takvimi 2027", () => {
  test("2027 listesi üretilir ve tarihler 2027'dedir", () => {
    expect(TAKVIM_2027.length).toBeGreaterThan(0);
    expect(TAKVIM_2027.some((k) => k.ay === 4 && k.gun === 30 && k.ad.includes("Kurumlar"))).toBe(true);
  });

  test("2027 başında sıradaki kayıtlar 2027 tarihlidir", () => {
    const liste = takvimSiradaki({ periyot: "tumu" }, new Date(2027, 0, 5));
    expect(liste.length).toBeGreaterThan(0);
    expect(liste.every((x) => x.tarih.getFullYear() === 2027)).toBe(true);
  });
});
