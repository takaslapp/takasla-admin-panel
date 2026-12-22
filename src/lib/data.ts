export type UserStatus = "aktif" | "yeni";
export type ListingStatus =
  | "pending"
  | "approved"
  | "revision_requested"
  | "rejected"
  | "deleted"
  | "yayinda"
  | "incelemede"
  | "completed"
  | "takaslandi";
export type ReportStatus = "acik" | "inceleniyor" | "cozuldu" | "reddedildi";
export type SuggestionStatus = "yeni" | "degerlendiriliyor" | "uygulandi" | "arsiv";

export type User = {
  id: string;
  name: string;
  username: string;
  city: string;
  avatar: string;
  listingsCount: number;
  joined: string;
  createdAt?: string;
  role: string;
  rating?: number;
  swapCount?: number;
};

export type Listing = {
  id: string;
  /** Sitedeki ilan numarası (takaslapp.com/ilan/...-12345678) */
  listingNo?: number;
  title: string;
  ownerId: string;
  ownerName: string;
  /** "@kullaniciadi" */
  ownerUsername: string;
  category: string;
  city: string;
  wants: string;
  condition: string;
  description: string;
  status: ListingStatus;
  created: string;
  /** ISO tarih (analitik için) */
  createdAt?: string;
  /** Yayın süresinin bittiği tarih */
  expiresAt?: string;
  adminNote?: string;
  images: string[];
  rejectReason?: string;
};

export type CompletedSwapPair = {
  id: string;
  offerId?: string;
  itemA: Listing;
  /** Karşı ilanın kaydı bulunamadıysa null */
  itemB: Listing | null;
  date: string;
  /** Devam eden takasta kabul zamanı (ms) */
  acceptedAt?: number;
  status?: "accepted" | "completed";
};

export type Report = {
  id: string;
  subject: string;
  reporter: string;
  reporterId?: string;
  reportedUserName?: string;
  reportedUserId?: string;
  target: string;
  targetId?: string;
  type: string;
  rawType: "message" | "user" | "listing" | "app_issue" | "feedback" | "suggestion" | string;
  status: ReportStatus;
  created: string;
  detail: string;
  cleanDetail: string;
  conversationId?: string;
};

export type Suggestion = {
  id: string;
  title: string;
  author: string;
  authorId?: string;
  description?: string;
  votes: number;
  status: SuggestionStatus;
  created: string;
  rawType?: string;
};

export const USERS: User[] = [];
export const LISTINGS: Listing[] = [];
export const REPORTS: Report[] = [];
export const SUGGESTIONS: Suggestion[] = [];

export const DEFAULT_AVATAR = "/images/takasla-icon.jpg";

/** Uygulamanın atadığı hazır / stok profil fotoğrafları gerçek fotoğraf sayılmaz */
const STOCK_AVATAR_HOSTS = ["unsplash.com", "ui-avatars.com", "pravatar.cc", "randomuser.me", "dicebear.com", "gravatar.com"];

/** Kullanıcının kendi yüklediği fotoğraf yoksa Takasla logosunu döndürür. */
export function resolveAvatar(url: string | null | undefined): string {
  const u = url?.trim();
  if (!u || STOCK_AVATAR_HOSTS.some((h) => u.includes(h))) return DEFAULT_AVATAR;
  return u;
}
