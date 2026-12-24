import type { Listing } from "./data";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Kabul edildikten sonra bu kadar gün geçip bitmeyen takas "uzun süren" sayılır */
export const STALE_TRADE_DAYS = 7;
/** Düzenleme istendikten sonra bu kadar gün geçen ilan unutulmuş sayılır */
export const STALE_REVISION_DAYS = 14;
/** Yanıt süresi bu kadar saatten az kalan teklifler ana ekranda görünür (teklif süresi 72 saat) */
export const OFFER_CLOSING_HOURS = 24;
/** Aynı kişiye aynı takas bu süre dolmadan yeniden sorulmaz */
export const ASK_AGAIN_DAYS = 3;

export interface TradeSide {
  userId: string;
  name: string;
  /** Takasa konu ürünler; kaydı silinmişse boş */
  listings: Listing[];
  /** Uygulamada takasın gerçekleştiğini onayladı mı */
  confirmed: boolean;
}

export interface SwapTrade {
  id: string;
  status: "pending" | "accepted" | "completed";
  /** Teklifi gönderen; teklif kaydı yoksa ilanın sahibi */
  sender: TradeSide;
  /** Teklifi alan; teklif kaydı yoksa null */
  receiver: TradeSide | null;
  /** Yanıtlandığı, yanıtlanmadıysa gönderildiği zaman (ms) */
  time: number;
  /** Bekleyen teklifin yanıt süresinin bittiği zaman (ms) */
  expiresAt?: number;
}

/** swap_offers satırının burada kullanılan alanları */
export interface RawOffer {
  id: string;
  status: string | null;
  sender_id: string | null;
  receiver_id: string | null;
  sender_listing_id: string | null;
  target_listing_id: string | null;
  sender_confirmed_trade: boolean | null;
  receiver_confirmed_trade: boolean | null;
  created_at: string | null;
  responded_at: string | null;
  expires_at: string | null;
}

const ms = (iso: string | null | undefined) => Date.parse(iso ?? "") || 0;
const offerTime = (o: RawOffer) => ms(o.responded_at) || ms(o.created_at);
const uniq = <T,>(items: T[]) => [...new Set(items)];

/**
 * Teklif satırlarını takaslara çevirir. Bir ilana birden fazla ürün teklif edilince her ürün ayrı satırdır;
 * aynı kişiden aynı ilana gelenler tek takastır. Teklif kaydı olmayan takaslanmış ilanlar tek başına eklenir.
 */
export function buildTrades(
  offers: RawOffer[],
  completedListings: Listing[],
  findListing: (id: string) => Listing | undefined,
  nameOf: (userId: string) => string,
): SwapTrade[] {
  const groups = new Map<string, RawOffer[]>();
  for (const o of offers) {
    if (o.status !== "pending" && o.status !== "accepted" && o.status !== "completed") continue;
    // Bekleyen teklif, aynı ilandaki kabul edilmiş takasa karışmasın
    const stage = o.status === "pending" ? "pending" : "trade";
    const key = o.target_listing_id ? [stage, o.sender_id, o.receiver_id, o.target_listing_id].join("|") : o.id;
    const group = groups.get(key);
    if (group) group.push(o);
    else groups.set(key, [o]);
  }

  const side = (userId: string | null, ids: (string | null)[], confirmed: boolean): TradeSide => ({
    userId: userId ?? "",
    name: nameOf(userId ?? ""),
    listings: uniq(ids)
      .map((id) => (id ? findListing(id) : undefined))
      .filter((l) => l !== undefined),
    confirmed,
  });

  const trades = [...groups.values()].map((rows): SwapTrade => {
    const first = rows[0];
    const status = rows.some((o) => o.status === "completed")
      ? "completed"
      : first.status === "pending"
        ? "pending"
        : "accepted";
    const expiries = rows.map((o) => ms(o.expires_at)).filter(Boolean);
    return {
      id: first.id,
      status,
      sender: side(first.sender_id, rows.map((o) => o.sender_listing_id), rows.some((o) => !!o.sender_confirmed_trade)),
      receiver: side(first.receiver_id, [first.target_listing_id], rows.some((o) => !!o.receiver_confirmed_trade)),
      time: Math.min(...rows.map(offerTime)),
      expiresAt: status === "pending" && expiries.length > 0 ? Math.min(...expiries) : undefined,
    };
  });

  const inTrade = new Set(
    trades
      .filter((t) => t.status !== "pending")
      .flatMap((t) => [...t.sender.listings, ...(t.receiver?.listings ?? [])].map((l) => l.id)),
  );
  for (const l of completedListings) {
    if (inTrade.has(l.id)) continue;
    trades.push({
      id: `tek_${l.id}`,
      status: "completed",
      sender: { userId: l.ownerId, name: l.ownerName, listings: [l], confirmed: false },
      receiver: null,
      time: ms(l.createdAt),
    });
  }
  return trades;
}

/** Bitenler (en yeni üstte), sürenler (en uzun süren üstte) */
export function splitTrades(trades: SwapTrade[]) {
  const finished = trades.filter((t) => t.status === "completed").sort((a, b) => b.time - a.time);
  return {
    // Teklif kaydı olanlar önce
    finished: [...finished.filter((t) => t.receiver), ...finished.filter((t) => !t.receiver)],
    ongoing: trades.filter((t) => t.status === "accepted").sort((a, b) => a.time - b.time),
    /** İki tarafın onayıyla biten takas sayısı */
    recorded: finished.filter((t) => t.receiver).length,
    /** Takaslandı görünen ama teklif kaydı olmayan ilan sayısı */
    unrecorded: finished.filter((t) => !t.receiver).length,
  };
}

export function isStaleTrade(t: SwapTrade, now = Date.now()): boolean {
  return t.status === "accepted" && t.time > 0 && now - t.time >= STALE_TRADE_DAYS * DAY;
}

/** Yanıt süresi 24 saat içinde dolacak teklifler, en az süresi kalan üstte */
export function closingOffers(trades: SwapTrade[], now = Date.now()): SwapTrade[] {
  return trades
    .filter((t) => t.expiresAt && t.expiresAt > now && t.expiresAt - now <= OFFER_CLOSING_HOURS * HOUR)
    .sort((a, b) => (a.expiresAt ?? 0) - (b.expiresAt ?? 0));
}

/** Düzenleme isteği uzun süredir yanıtsız; isteğin zamanı bilinmiyorsa sayılmaz */
export function isStaleRevision(l: Listing, now = Date.now()): boolean {
  return l.status === "revision_requested" && now - (ms(l.reviewedAt) || now) >= STALE_REVISION_DAYS * DAY;
}

/* ---------------- "Takas oldu mu?" sorusu ---------------- */

export const ASK_TITLE = "Takas oldu mu? 🤝";

const short = (title: string) => (title.length > 45 ? `${title.slice(0, 42).trim()}...` : title);

export function askBody(own: TradeSide, other: TradeSide): string {
  const item = own.listings[0] ?? other.listings[0];
  const subject = item ? `"${short(item.title)}" için ` : "";
  return `${subject}${other.name} ile yaptığın takas gerçekleştiyse uygulamadan onaylayabilirsin.`;
}

export interface AskRecord {
  userId: string;
  body: string;
  at: number;
  devices: number;
}

/** Bu kişiye bu takas için sorulan son soru */
export function lastAsk(records: AskRecord[], own: TradeSide, other: TradeSide): AskRecord | undefined {
  const body = askBody(own, other);
  return records
    .filter((r) => r.userId === own.userId && r.body === body)
    .reduce<AskRecord | undefined>((a, b) => (a && a.at >= b.at ? a : b), undefined);
}

export function canAskAgain(record: AskRecord | undefined, now = Date.now()): boolean {
  return !record || now - record.at >= ASK_AGAIN_DAYS * DAY;
}
