import { useEffect, useState } from "react";
import { todayIso, formatCurrency } from "./format";
import {
  getFinanceData,
  getTodoReminders,
  subscribeFinanceData,
  type TodoReminder,
} from "./store";
import type { UpcomingPayment } from "./types";

/* ─── Storage Keys ─── */
const DISMISSED_KEY = "mizan-dismissed-notifications-v1";
const READ_KEY = "mizan-read-notifications-v1";
/** Günlük tur durumu: bugün hangi turların tamamlandığı */
const ROUND_STATE_KEY = "mizan-reminder-rounds-v1";
/** Acil kalemlerin bugün bildirildiği kaydı (tur beklemeden anında bildirim) */
const URGENT_NOTIFIED_KEY = "mizan-reminder-urgent-v1";

/* ─── Helpers ─── */

/** YYYY-MM-DD tarihini gün sayısına çevirir (yerel saat kayması olmadan). */
function isoDayNumber(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return NaN;
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

function daysUntil(dateIso: string): number {
  const diff = isoDayNumber(dateIso) - isoDayNumber(todayIso());
  return Number.isNaN(diff) ? 0 : diff;
}

function getJsonSet(storageKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) return new Set(JSON.parse(raw));
  } catch {
    /* bozuk/erişilemeyen kayıt yoksayılır */
  }
  return new Set();
}

function saveJsonSet(ids: Set<string>, storageKey: string) {
  try {
    localStorage.setItem(storageKey, JSON.stringify([...ids]));
  } catch {
    /* kota dolu olabilir; sessizce geç */
  }
}

/** Günlük hatırlatma turları — çalışma saatlerinde (10:00–18:00) her saat başı
 *  bir hatırlatma yapılır. Uygulama o saatte açık değilse bir sonraki
 *  açılışta ilk fırsatta telafi edilir. */
export const WORK_START_HOUR = 10;
export const WORK_END_HOUR = 18;
export const REMINDER_HOURS = [10, 11, 12, 13, 14, 15, 16, 17, 18] as const;

interface RoundState {
  day: string;
  /** Bugün tamamlanan tur sayısı (0–3) */
  round: number;
}

function getRoundState(): RoundState {
  try {
    const raw = localStorage.getItem(ROUND_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<RoundState>;
      if (typeof parsed.day === "string" && typeof parsed.round === "number") {
        return { day: parsed.day, round: parsed.round };
      }
    }
  } catch {
    /* bozuk tur durumu yoksayılır */
  }
  return { day: todayIso(), round: 0 };
}

function setRoundState(state: RoundState) {
  try {
    localStorage.setItem(ROUND_STATE_KEY, JSON.stringify(state));
  } catch {
    /* kota dolu olabilir; sessizce geç */
  }
}

/* ─── Change Notification ─── */

const changeListeners = new Set<() => void>();

/** Hatırlatma durumu (okundu/kapat/izin) değişince haber verir. */
export function subscribeReminderChanges(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

function emitReminderChange() {
  for (const listener of changeListeners) listener();
}

/* ─── Types ─── */
export interface PaymentReminder {
  payment: UpcomingPayment;
  daysLeft: number;
  urgency: "today" | "tomorrow" | "soon" | "overdue";
  message: string;
}

export interface CombinedReminder {
  kind: "payment" | "task";
  id: string;
  title: string;
  message: string;
  urgency: "today" | "tomorrow" | "soon" | "overdue";
  date?: string;
  amount?: number;
  dismissed?: boolean;
  read?: boolean;
}

/* ─── Core ─── */
export function getUpcomingReminders(): PaymentReminder[] {
  const data = getFinanceData();
  const reminders: PaymentReminder[] = [];

  for (const payment of data.upcomingPayments) {
    const paid = payment.paidAmount ?? 0;
    if (paid >= payment.amount) continue;

    const days = daysUntil(payment.dueDate);

    let urgency: PaymentReminder["urgency"];
    let message: string;

    if (days < 0) {
      urgency = "overdue";
      message = `${Math.abs(days)} gün gecikti!`;
    } else if (days === 0) {
      urgency = "today";
      message = "Bugün vadesi doluyor!";
    } else if (days === 1) {
      urgency = "tomorrow";
      message = "Yarın vadesi doluyor";
    } else if (days <= 3) {
      urgency = "soon";
      message = `${days} gün kaldı`;
    } else {
      continue;
    }

    reminders.push({ payment, daysLeft: days, urgency, message });
  }

  return reminders.sort((a, b) => a.daysLeft - b.daysLeft);
}

export function getTaskReminders(): TodoReminder[] {
  return getTodoReminders();
}

export function getAllReminders(): CombinedReminder[] {
  const payments = getUpcomingReminders();
  const tasks = getTaskReminders();
  const dismissed = getJsonSet(DISMISSED_KEY);
  const read = getJsonSet(READ_KEY);

  const combined: CombinedReminder[] = [
    ...payments.map((r) => ({
      kind: "payment" as const,
      id: r.payment.id,
      title: r.payment.label,
      message: r.message,
      urgency: r.urgency,
      date: r.payment.dueDate,
      amount: r.payment.amount,
      dismissed: dismissed.has(`payment-${r.payment.id}`),
      read: read.has(`payment-${r.payment.id}`),
    })),
    ...tasks.map((r) => ({
      kind: "task" as const,
      id: r.task.id,
      title: r.task.title,
      message: r.message,
      urgency: r.urgency,
      date: r.task.dueDate,
      dismissed: dismissed.has(`task-${r.task.id}`),
      read: read.has(`task-${r.task.id}`),
    })),
  ];

  return combined.sort((a, b) => {
    if (a.dismissed !== b.dismissed) return a.dismissed ? 1 : -1;
    const order = { overdue: 0, today: 1, tomorrow: 2, soon: 3 };
    return (order[a.urgency] ?? 4) - (order[b.urgency] ?? 4);
  });
}

/** Get only active (non-dismissed) reminders */
export function getActiveReminders(): CombinedReminder[] {
  return getAllReminders().filter((r) => !r.dismissed);
}

function reminderSignature(list: CombinedReminder[]): string {
  return list
    .map(
      (r) =>
        `${r.kind}-${r.id}-${r.urgency}-${r.dismissed ? 1 : 0}-${r.read ? 1 : 0}-${r.message}-${r.amount ?? ""}`,
    )
    .join("|");
}

/** Reaktif hatırlatma listesi: veri, okundu/kapat durumu, gün değişimi ve
 *  sekmeler arası depolama olaylarında kendini yeniler. */
export function useReminders(): CombinedReminder[] {
  const [reminders, setReminders] = useState<CombinedReminder[]>(() => getAllReminders());

  useEffect(() => {
    const refresh = () => {
      const next = getAllReminders();
      setReminders((prev) =>
        reminderSignature(prev) === reminderSignature(next) ? prev : next,
      );
    };
    const unsubData = subscribeFinanceData(refresh);
    const unsubChanges = subscribeReminderChanges(refresh);
    const interval = setInterval(refresh, 30_000);
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith("mizan-")) refresh();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    refresh();
    return () => {
      unsubData();
      unsubChanges();
      clearInterval(interval);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return reminders;
}

export function usePaymentReminders(): CombinedReminder[] {
  return useReminders();
}

/* ─── Permission ─── */

type DesktopBridge = {
  notify?: (payload: {
    title: string;
    body: string;
    tag?: string;
    route?: string;
  }) => Promise<boolean>;
};

function getDesktopBridge(): DesktopBridge | undefined {
  if (typeof window === "undefined") return undefined;
  const bridge = (window as unknown as { mizanBridge?: DesktopBridge }).mizanBridge;
  return bridge && typeof bridge.notify === "function" ? bridge : undefined;
}

export type NotificationPermissionState = "unsupported" | "default" | "granted" | "denied";

export function getNotificationPermissionState(): NotificationPermissionState {
  if (getDesktopBridge()) return "granted";
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission as NotificationPermissionState;
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (getDesktopBridge()) return true;
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  try {
    const result = await Notification.requestPermission();
    return result === "granted";
  } catch {
    return false;
  }
}

/** Bildirim iznini sayfa açılışında sormadan kontrol eder. İzin istenmez;
 *  izin yalnızca kullanıcı "Aç" düğmesine bastığında istenir. */
export async function ensureNotificationPermission(): Promise<boolean> {
  return getNotificationPermissionState() === "granted";
}

/** İzin durumunu izler; kullanıcı izni sonradan değiştirirse ekran güncellenir. */
export function useNotificationPermission(): {
  permission: NotificationPermissionState;
  request: () => Promise<boolean>;
} {
  const [permission, setPermission] = useState<NotificationPermissionState>(() =>
    getNotificationPermissionState(),
  );

  useEffect(() => {
    const refresh = () => setPermission(getNotificationPermissionState());
    let permissionStatus: PermissionStatus | null = null;
    let cancelled = false;

    if (
      !getDesktopBridge() &&
      typeof navigator !== "undefined" &&
      "permissions" in navigator
    ) {
      navigator.permissions
        .query({ name: "notifications" as PermissionName })
        .then((status) => {
          if (cancelled) return;
          permissionStatus = status;
          status.onchange = refresh;
          refresh();
        })
        .catch(() => {
          /* permissions API desteklenmiyor */
        });
    }

    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    refresh();
    return () => {
      cancelled = true;
      if (permissionStatus) permissionStatus.onchange = null;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const request = async () => {
    const granted = await requestNotificationPermission();
    setPermission(getNotificationPermissionState());
    return granted;
  };

  return { permission, request };
}

/* ─── Native Notification Delivery ─── */

function navigateToRoute(route: string) {
  window.dispatchEvent(new CustomEvent("mizan:navigate", { detail: route }));
}

async function deliverNotification(payload: {
  title: string;
  body: string;
  tag: string;
  route: string;
}): Promise<boolean> {
  const bridge = getDesktopBridge();
  if (bridge?.notify) {
    try {
      const ok = await bridge.notify({
        title: payload.title,
        body: payload.body,
        tag: payload.tag,
        route: payload.route,
      });
      return ok !== false;
    } catch {
      return false;
    }
  }

  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;
  try {
    const notification = new Notification(payload.title, {
      body: payload.body,
      icon: "/favicon.ico",
      tag: payload.tag,
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
      navigateToRoute(payload.route);
    };
    return true;
  } catch {
    return false;
  }
}

/* ─── Fire Native Notifications ─── */

let firing = false;

/** Fire native OS notifications — çalışma saatlerinde (10:00–18:00) her saat başı
 *  bir tur. Her tur, kapatılmamış tüm hatırlatmaları tek özet bildirimle hatırlatır
 *  (okundu işaretlemek saatlik hatırlatmayı durdurmaz; kapatmak durdurur).
 *  Bugün vadesi dolan/gecikmiş kalemler ise tur beklemeden ayrı bir bildirimle
 *  haber verilir. Bildirim başarısız olursa durum işaretlenmez; sonraki turda
 *  yeniden denenir. Aynı anda iki kez çalışmaz. */
export async function fireNativeNotifications(): Promise<void> {
  if (firing) return;
  if (getNotificationPermissionState() !== "granted") return;

  firing = true;
  try {
    const reminders = getActiveReminders();
    if (reminders.length === 0) return;

    const today = todayIso();
    const state = getRoundState();
    const roundsDone = state.day === today ? state.round : 0;

    const nowHour = new Date().getHours();
    const dueRounds = REMINDER_HOURS.filter((h) => nowHour >= h).length;
    const roundDue = dueRounds > roundsDone;

    const urgentNotified = getJsonSet(URGENT_NOTIFIED_KEY);
    const urgent = reminders.filter(
      (r) =>
        (r.urgency === "today" || r.urgency === "overdue") &&
        !urgentNotified.has(`${r.kind}-${r.id}-${today}`),
    );

    if (!roundDue && urgent.length === 0) return;

    const fresh = roundDue ? reminders : urgent;
    const { title, body } = buildSummary(fresh);
    const hasPayment = fresh.some((r) => r.kind === "payment");
    const route = hasPayment ? "/odemeler" : "/gorevler";
    const tag = roundDue
      ? `mizan-round-${today}-${dueRounds}`
      : `mizan-urgent-${today}`;

    const delivered = await deliverNotification({ title, body, tag, route });
    if (!delivered) return;

    if (roundDue) setRoundState({ day: today, round: dueRounds });
    if (urgent.length > 0) {
      for (const r of urgent) urgentNotified.add(`${r.kind}-${r.id}-${today}`);
      saveJsonSet(urgentNotified, URGENT_NOTIFIED_KEY);
    }
  } finally {
    firing = false;
  }
}

function buildSummary(fresh: CombinedReminder[]): { title: string; body: string } {
  const payments = fresh.filter((r) => r.kind === "payment");
  const tasks = fresh.filter((r) => r.kind === "task");
  const parts: string[] = [];
  if (payments.length > 0) parts.push(`${payments.length} ödeme`);
  if (tasks.length > 0) parts.push(`${tasks.length} görev`);

  const first = fresh[0];
  const title =
    fresh.length === 1
      ? first.kind === "payment"
        ? "Mizan — Ödeme Hatırlatması"
        : "Mizan — Görev Hatırlatması"
      : `Mizan — ${parts.join(" · ")} hatırlatması`;

  let body: string;
  if (fresh.length === 1) {
    body = `${first.title}: ${first.message}`;
    if (first.kind === "payment" && first.amount !== undefined) {
      const data = getFinanceData();
      const payment = data.upcomingPayments.find((p) => p.id === first.id);
      body += `\nTutar: ${formatCurrency(first.amount, payment?.currency ?? "TRY")}`;
    }
  } else {
    body = fresh
      .slice(0, 4)
      .map((r) => `• ${r.title} — ${r.message}`)
      .join("\n");
    const extra = fresh.length - 4;
    if (extra > 0) body += `\n+${extra} kalem daha…`;
  }

  return { title, body };
}

/* ─── Dismiss / Read / Clear ─── */

/** Dismiss a single reminder (hide from list) */
export function dismissReminder(kind: "payment" | "task", id: string) {
  const dismissed = getJsonSet(DISMISSED_KEY);
  dismissed.add(`${kind}-${id}`);
  saveJsonSet(dismissed, DISMISSED_KEY);
  emitReminderChange();
}

/** Restore a dismissed reminder */
export function restoreReminder(kind: "payment" | "task", id: string) {
  const dismissed = getJsonSet(DISMISSED_KEY);
  dismissed.delete(`${kind}-${id}`);
  saveJsonSet(dismissed, DISMISSED_KEY);
  emitReminderChange();
}

/** Mark reminder as read */
export function markAsRead(kind: "payment" | "task", id: string) {
  const read = getJsonSet(READ_KEY);
  read.add(`${kind}-${id}`);
  saveJsonSet(read, READ_KEY);
  emitReminderChange();
}

/** Mark all as read */
export function markAllAsRead() {
  const reminders = getAllReminders();
  const read = getJsonSet(READ_KEY);
  for (const r of reminders) {
    if (!r.dismissed) {
      read.add(`${r.kind}-${r.id}`);
    }
  }
  saveJsonSet(read, READ_KEY);
  emitReminderChange();
}

/** Dismiss all */
export function dismissAll() {
  const reminders = getAllReminders();
  const dismissed = getJsonSet(DISMISSED_KEY);
  for (const r of reminders) {
    dismissed.add(`${r.kind}-${r.id}`);
  }
  saveJsonSet(dismissed, DISMISSED_KEY);
  emitReminderChange();
}

/** Restore all dismissed */
export function restoreAll() {
  saveJsonSet(new Set(), DISMISSED_KEY);
  emitReminderChange();
}

/** Clear all notification tracking */
export function clearAllNotificationData() {
  try {
    localStorage.removeItem(DISMISSED_KEY);
    localStorage.removeItem(READ_KEY);
    localStorage.removeItem(ROUND_STATE_KEY);
    localStorage.removeItem(URGENT_NOTIFIED_KEY);
    // Eski sürüm anahtarları (temizlik)
    localStorage.removeItem("mizan-notified-payments-v1");
    localStorage.removeItem("mizan-notified-todos-v1");
    localStorage.removeItem("mizan-last-native-notif-v1");
  } catch {
    /* temizlik hatası kritik değil */
  }
  emitReminderChange();
}

export { getJsonSet as getNotifiedIds, saveJsonSet as saveNotifiedIds };
