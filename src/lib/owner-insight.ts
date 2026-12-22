import type { Listing } from "./data";
import { isOnAir } from "./listing-expiry";
import { foldText } from "./search";

export interface OwnerInsight {
  live: number;
  rejected: number;
  completed: number;
  /** Aynı üyenin aynı başlıklı, yayında ya da onay bekleyen diğer ilanları */
  duplicates: Listing[];
}

const titleKey = (s: string) => foldText(s).replace(/[^a-z0-9]+/g, " ").trim();

/** İlanı onaylarken sahibinin geçmişine tek bakışta karar vermek için özet */
export function ownerInsight(listing: Listing, listings: Listing[]): OwnerInsight {
  const own = listings.filter((l) => l.ownerId && l.ownerId === listing.ownerId && l.id !== listing.id);
  const key = titleKey(listing.title);
  return {
    live: own.filter((l) => isOnAir(l)).length,
    rejected: own.filter((l) => l.status === "rejected").length,
    completed: own.filter((l) => l.status === "completed" || l.status === "takaslandi").length,
    duplicates: own.filter((l) => (isOnAir(l) || l.status === "pending") && !!key && titleKey(l.title) === key),
  };
}

/** "5 dk", "3 saat", "2 gün": verilen andan bu yana geçen süre */
export function elapsed(since: string | number | undefined, now = Date.now()): string | null {
  const t = typeof since === "number" ? since : Date.parse(since ?? "");
  if (Number.isNaN(t)) return null;
  const minutes = Math.max(0, Math.floor((now - t) / 60000));
  if (minutes < 60) return `${Math.max(1, minutes)} dk`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} saat` : `${Math.floor(hours / 24)} gün`;
}
