import type { OfferSummary } from "./store";

const DAY = 24 * 60 * 60 * 1000;

export interface OfferFunnel {
  total: number;
  /** Kabul edilenler: süren ve tamamlanan takaslar */
  accepted: number;
  completed: number;
  waiting: number;
  rejected: number;
  /** Süresi dolan ve geri çekilenler */
  unanswered: number;
  /** Sonuçlanan teklifler içinde kabul oranı (%), sonuçlanan yoksa null */
  acceptRate: number | null;
}

/** Son `days` günde gönderilen tekliflerin bugünkü durumu */
export function offerFunnel(offers: OfferSummary[], days: number, now = Date.now()): OfferFunnel {
  const recent = offers.filter((o) => now - Date.parse(o.createdAt ?? "") <= days * DAY);
  const count = (...statuses: string[]) => recent.filter((o) => statuses.includes(o.status)).length;
  const completed = count("completed");
  const accepted = count("accepted") + completed;
  const waiting = count("pending");
  const settled = recent.length - waiting;
  const rejected = count("rejected");
  return {
    total: recent.length,
    accepted,
    completed,
    waiting,
    rejected,
    unanswered: settled - accepted - rejected,
    acceptRate: settled > 0 ? Math.round((accepted / settled) * 100) : null,
  };
}

/** Son `weeks` haftada (7'şer gün, en sondaki bugün biter) gönderilen ve kabul edilen teklifler */
export function weeklyOffers(offers: OfferSummary[], weeks: number, now = new Date()) {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const rows = Array.from({ length: weeks }, (_, i) => {
    const start = new Date(end - (weeks - i) * 7 * DAY);
    return { hafta: start.toLocaleDateString("tr-TR", { day: "numeric", month: "short" }), teklif: 0, kabul: 0 };
  });
  for (const o of offers) {
    const t = Date.parse(o.createdAt ?? "");
    const row = rows[weeks - 1 - Math.floor((end - 1 - t) / (7 * DAY))];
    if (!row) continue;
    row.teklif++;
    if (o.status === "accepted" || o.status === "completed") row.kabul++;
  }
  return rows;
}
