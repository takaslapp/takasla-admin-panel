import type { Listing } from "./data";

/** İlanlar yayına girdikten 30 gün sonra vitrinden düşer (süreyi veritabanı belirler: expires_at). */
const DAY = 24 * 60 * 60 * 1000;
/** Bu kadar gün ve daha az kalanlar "Yakında dolacak" sayılır */
export const EXPIRING_SOON_DAYS = 7;

const isApproved = (l: Listing) => l.status === "approved" || l.status === "yayinda";

/** Onaylı ama yayın süresi bitmiş: uygulamada ve sitede görünmez */
export function isExpired(l: Listing, now = Date.now()): boolean {
  return isApproved(l) && !!l.expiresAt && Date.parse(l.expiresAt) <= now;
}

/** Onaylı ve süresi devam ediyor */
export function isOnAir(l: Listing, now = Date.now()): boolean {
  return isApproved(l) && !isExpired(l, now);
}

export function isExpiringSoon(l: Listing, now = Date.now()): boolean {
  return isOnAir(l, now) && !!l.expiresAt && Date.parse(l.expiresAt) - now <= EXPIRING_SOON_DAYS * DAY;
}

/** "12 gün önce doldu", "3 gün kaldı"; süresi uzak olan ya da yayında olmayan ilanda null */
export function expiryText(l: Listing, now = Date.now()): string | null {
  if (!l.expiresAt) return null;
  const diff = Date.parse(l.expiresAt) - now;
  if (isExpired(l, now)) {
    const days = Math.floor(-diff / DAY);
    return days < 1 ? "Bugün doldu" : `${days} gün önce doldu`;
  }
  if (!isExpiringSoon(l, now)) return null;
  const days = Math.floor(diff / DAY);
  return days < 1 ? "24 saatten az kaldı" : `${days} gün kaldı`;
}

export const REMINDER_TITLE = "İlanının süresi doldu ⏳";

export function reminderBody(l: Listing): string {
  const title = l.title.length > 60 ? `${l.title.slice(0, 57).trim()}...` : l.title;
  return `"${title}" hâlâ elindeyse uygulamadan tekrar yayınlayabilirsin.`;
}
