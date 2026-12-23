import { notifyIndexNow, toListingNo } from "./indexnow";
import { create } from "zustand";
import { logAdminAction } from "./audit";
import type {
  CompletedSwapPair,
  Listing,
  ListingStatus,
  Report,
  ReportStatus,
  Suggestion,
  SuggestionStatus,
  User,
} from "./data";
import { LISTINGS, REPORTS, resolveAvatar, SUGGESTIONS, USERS } from "./data";
import { supabase } from "./supabase";
import { sendListingNotificationPush } from "./fcm";

export interface OfferSummary {
  createdAt?: string;
  status: string;
}

export interface SwapOfferStats {
  totalOffers: number;
  pendingOffers: number;
  acceptedOffers: number;
  rejectedOffers: number;
  /** İki tarafın da onayıyla biten takaslar */
  completedOffers: number;
}

/**
 * Supabase tek sorguda en fazla 1000 satır döndürür. Bu yardımcı tüm satırları sayfa sayfa toplar;
 * böylece ilan / teklif / kullanıcı sayısı 1000'i geçince panelde kayıtlar sessizce kaybolmaz.
 */
const PAGE_SIZE = 1000;
async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const all: T[] = [];
  const seen = new Set<unknown>();
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    const fresh = rows.filter((row) => !seen.has((row as { id?: unknown }).id));
    for (const row of fresh) seen.add((row as { id?: unknown }).id);
    all.push(...fresh);
    // admin_get_profiles sayfalamayı yok sayıp hepsini tek seferde döndürür: aynı kayıtlar
    // tekrar gelirse dur, yoksa üye sayısı 1000'e ulaşınca döngü hiç bitmez.
    if (rows.length !== PAGE_SIZE || fresh.length === 0) break;
  }
  return all;
}

/** Boş gelen alanlarda panelde gösterilen metinler (veritabanına yazılmaz) */
export const EMPTY_WANTS = "Belirtilmemiş";
export const EMPTY_DESCRIPTION = "Açıklama girilmedi.";

/** Yöneticinin düzeltebildiği ilan alanları; yalnızca değişenler gönderilir */
export interface ListingEdits {
  title?: string;
  category?: string;
  wants?: string;
  description?: string;
}

const EDIT_FIELDS = [
  { key: "title", column: "title", label: "Başlık" },
  { key: "category", column: "category", label: "Kategori" },
  { key: "wants", column: "wanted_item", label: "İstenen" },
  { key: "description", column: "description", label: "Açıklama" },
] as const;

interface AdminStore {
  users: User[];
  listings: Listing[];
  reports: Report[];
  suggestions: Suggestion[];
  swapStats: SwapOfferStats;
  completedSwapPairs: CompletedSwapPair[];
  /** Teklif tarihleri ve durumları (analitik için) */
  offers: OfferSummary[];
  isLoading: boolean;
  /** Son başarılı yükleme; hiç yüklenmediyse null (sayfalar "kayıt yok" demeden önce buna bakar) */
  loadedAt: number | null;
  loadError: string | null;

  /** fresh: süren bir yükleme varsa onu bekleyip yeniden okur (bir işlemden sonra güncel veri gerekirse) */
  fetchDashboardData: (options?: { fresh?: boolean }) => Promise<void>;
  // İşlem başarısızsa hata fırlatır. Dönen metin: işlem tamam ama sahibine bildirim gitmedi (neden); gittiyse null
  approveListing: (id: string, options?: { editedByAdmin?: boolean }) => Promise<string | null>;
  editListing: (id: string, edits: ListingEdits) => Promise<string | null>;
  requestRevision: (id: string, note: string) => Promise<string | null>;
  rejectListing: (id: string, reason: string) => Promise<string | null>;
  deleteListing: (id: string, reason?: string) => Promise<void>;
  deleteMultipleListings: (ids: string[], reason?: string) => Promise<void>;
  resolveReport: (options: {
    reportId: string;
    action: "dismiss" | "delete_listing" | "warning" | "resolve_violation" | "resolve_feedback";
    customMessage?: string;
    /** İlan kaldırılırsa sahibine giden neden (bildirene giden mesajdan ayrıdır) */
    ownerReason?: string;
    reporterId?: string;
    targetTitle?: string;
    targetListingId?: string;
    reportType?: string;
  }) => Promise<{ reporterNotified: boolean }>;
  setSuggestionStatus: (id: string, status: SuggestionStatus) => Promise<void>;
}

/** admin_remove_listing hata kodlarının Türkçe karşılıkları */
const REMOVE_LISTING_ERRORS: Record<string, string> = {
  forbidden: "Bu işlem için yönetici yetkisi gerekiyor.",
  invalid_parameters: "Geçersiz ilan kimliği.",
  listing_not_found: "İlan bulunamadı.",
  listing_completed: "Takaslanmış ilanlar geçmiş kaydı olarak korunur ve kaldırılamaz.",
  active_trade_exists: "Bu ilana ait devam eden bir takas var. Önce takasın iptal edilmesi gerekir.",
};

/**
 * İlanı uygulamanın kendi silme kurallarıyla kaldırır (admin_remove_listing RPC):
 * bekleyen teklifler iptal edilir ve 10 TP iade edilir; teklif geçmişi olan ilan gizlenir, olmayan silinir.
 */
class RemoveListingError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

async function removeListingViaRpc(id: string, reason?: string): Promise<void> {
  const { data, error } = await supabase.rpc("admin_remove_listing", {
    p_listing_id: id,
    p_reason: reason?.trim() || null,
  });
  if (error) {
    console.error("admin_remove_listing hatası:", error);
    throw new Error(error.message || "İlan kaldırılamadı.");
  }
  const result = (data ?? {}) as { success?: boolean; error?: string };
  if (!result.success) {
    throw new RemoveListingError(REMOVE_LISTING_ERRORS[result.error ?? ""] ?? "İlan kaldırılamadı.", result.error);
  }
}

const NO_OWNER = "İlanın sahibi bulunamadı.";

const EMPTY_DATA = {
  users: USERS,
  listings: LISTINGS,
  reports: REPORTS,
  suggestions: SUGGESTIONS,
  swapStats: {
    totalOffers: 0,
    pendingOffers: 0,
    acceptedOffers: 0,
    rejectedOffers: 0,
    completedOffers: 0,
  },
  completedSwapPairs: [] as CompletedSwapPair[],
  offers: [] as OfferSummary[],
  isLoading: false,
  loadedAt: null,
  loadError: null,
};

/** Aynı anda tek yükleme çalışır; açılışta sayfa ve oturum aynı veriyi iki kez istemez */
let inFlight: Promise<void> | null = null;
/** Çıkışta artar: yarıda kalan yükleme, çıkıştan sonra ekrana veri yazamaz */
let sessionNo = 0;

export const useAdminStore = create<AdminStore>((set, get) => ({
  ...EMPTY_DATA,

  fetchDashboardData: async (options) => {
    if (inFlight) {
      if (!options?.fresh) return inFlight;
      await inFlight;
      if (inFlight) return inFlight;
    }
    inFlight = loadDashboard().finally(() => {
      inFlight = null;
    });
    return inFlight;
  },

  editListing: async (id, edits) => {
    const listing = get().listings.find((l) => l.id === id);
    if (!listing) throw new Error("İlan bulunamadı.");
    if (listing.status === "completed" || listing.status === "takaslandi") {
      throw new Error("Takaslanmış ilanlar düzenlenemez.");
    }
    const changes = EDIT_FIELDS.filter((f) => edits[f.key] !== undefined);
    if (changes.length === 0) return null;
    const isLive = listing.status === "approved" || listing.status === "yayinda";

    const { data, error } = await supabase
      .from("listings")
      .update(Object.fromEntries(changes.map((f) => [f.column, edits[f.key]])))
      .eq("id", id)
      .select();
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) throw new Error("Veritabanı güncellenemedi (RLS politikasını kontrol edin)");

    void logAdminAction("listing_edited", "listing", id, {
      title: edits.title ?? listing.title,
      note: changes.map((f) => `${f.label}: "${listing[f.key]}" → "${edits[f.key]}"`).join("\n"),
    });

    // Veritabanı metin değişince ilanı yeniden onaya düşürürse, yayındaki ilan yayında kalsın
    if (isLive && data[0].status !== "approved" && data[0].status !== "yayinda") {
      const { data: back, error: backError } = await supabase
        .from("listings")
        .update({ status: "approved", is_active: true })
        .eq("id", id)
        .select("id");
      if (backError || !back?.length) {
        void get().fetchDashboardData();
        throw new Error("Metin kaydedildi ama ilan yeniden onaya düştü. Onay bekleyenlerden yayına al.");
      }
    }

    const next: Partial<Listing> = { ...edits };
    if (edits.wants === "") next.wants = EMPTY_WANTS;
    if (edits.description === "") next.description = EMPTY_DESCRIPTION;
    set((s) => ({ listings: s.listings.map((l) => (l.id === id ? { ...l, ...next } : l)) }));

    if (isLive) {
      const title = edits.title ?? listing.title;
      notifyIndexNow([{ listingNo: listing.listingNo, title }]);
      if (!listing.ownerId) return NO_OWNER;
      return sendListingNotificationPush({
        userId: listing.ownerId,
        title: `İlanınız Düzenlendi: ${title}`,
        body: `"${title}" başlıklı ilanınızda küçük düzeltmeler yaptık. Değişiklikleri ilan sayfanızdan görebilirsiniz.`,
        type: "listing_approved",
        listingId: id,
      });
    }
    return null;
  },

  approveListing: async (id, options) => {
    const listing = get().listings.find((l) => l.id === id);
    if (listing?.status === "completed" || listing?.status === "takaslandi") {
      throw new Error("Takası tamamlanmış ilanda bu işlem yapılamaz.");
    }
    try {
      const { data, error } = await supabase
        .from("listings")
        .update({
          status: "approved",
          is_active: true,
          admin_note: null,
          approved_at: new Date().toISOString(),
        })
        .eq("id", id)
        .select();

      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error("Veritabanı güncellenemedi (RLS politikasını kontrol edin)");
      }
      void logAdminAction("listing_approved", "listing", id, { title: listing?.title ?? data[0]?.title });
      notifyIndexNow([{ listingNo: toListingNo(data[0]?.listing_no) ?? listing?.listingNo, title: data[0]?.title ?? listing?.title }]);

      set((s) => ({
        listings: s.listings.map((l) => (l.id === id ? { ...l, status: "approved", adminNote: undefined } : l)),
      }));

      const ownerId = listing?.ownerId || (data && data[0]?.user_id);
      const listingTitle = listing?.title || (data && data[0]?.title) || "İlanınız";

      if (ownerId) {
        const isReApproval = (listing && listing.status === "revision_requested") || !!(listing && listing.adminNote);
        const notifTitle = isReApproval && !options?.editedByAdmin
          ? `İlanınız Tekrar Yayında: ${listingTitle}`
          : `İlanınız Yayında: ${listingTitle}`;
        const notifMessage = options?.editedByAdmin
          ? `İlanınızda küçük düzeltmeler yapıp "${listingTitle}" başlığıyla yayına aldık. Değişiklikleri ilan sayfanızdan görebilirsiniz.`
          : isReApproval
          ? `"${listingTitle}" başlıklı ilanınızdaki düzenlemeler onaylandı ve tekrar vitrinde yayına alındı.`
          : `"${listingTitle}" başlıklı ilanınız incelendi ve vitrinde yayına alındı.`;

        try {
          return await sendListingNotificationPush({
            userId: ownerId,
            title: notifTitle,
            body: notifMessage,
            type: "listing_approved",
            listingId: id,
          });
        } catch (notifErr) {
          console.warn("Notification push fallback:", notifErr);
          return "Bildirim gönderilemedi.";
        }
      }
      return NO_OWNER;
    } catch (e) {
      console.error("approveListing hatası:", e);
      throw e instanceof Error ? e : new Error("İşlem tamamlanamadı.");
    }
  },

  requestRevision: async (id: string, note: string) => {
    const listing = get().listings.find((l) => l.id === id);
    if (listing?.status === "completed" || listing?.status === "takaslandi") {
      throw new Error("Takası tamamlanmış ilanda bu işlem yapılamaz.");
    }
    try {
      const { data, error } = await supabase
        .from("listings")
        .update({
          status: "revision_requested",
          is_active: false,
          admin_note: note,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", id)
        .select();

      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error("Veritabanı güncellenemedi (RLS politikasını kontrol edin)");
      }
      void logAdminAction("listing_revision_requested", "listing", id, { title: listing?.title ?? data[0]?.title, note });
      // Yayındaki ilan yayından kalktı: arama motorları sayfayı yeniden tarasın
      if (listing?.status === "approved") {
        notifyIndexNow([{ listingNo: toListingNo(data[0]?.listing_no) ?? listing.listingNo, title: data[0]?.title ?? listing.title }]);
      }

      set((s) => ({
        listings: s.listings.map((l) =>
          l.id === id ? { ...l, status: "revision_requested", adminNote: note } : l
        ),
      }));

      const ownerId = listing?.ownerId || (data && data[0]?.user_id);
      const listingTitle = listing?.title || (data && data[0]?.title) || "İlanınız";

      if (ownerId) {
        const revTitle = `İlanınızı Gözden Geçirin: ${listingTitle}`;
        const revMessage = `Yönetici Notu: ${note}`;
        try {
          return await sendListingNotificationPush({
            userId: ownerId,
            title: revTitle,
            body: revMessage,
            type: "listing_revision_requested",
            listingId: id,
          });
        } catch (notifErr) {
          console.warn("Notification push fallback:", notifErr);
          return "Bildirim gönderilemedi.";
        }
      }
      return NO_OWNER;
    } catch (e) {
      console.error("requestRevision hatası:", e);
      throw e instanceof Error ? e : new Error("İşlem tamamlanamadı.");
    }
  },

  rejectListing: async (id: string, reason: string) => {
    const listing = get().listings.find((l) => l.id === id);
    if (listing?.status === "completed" || listing?.status === "takaslandi") {
      throw new Error("Takası tamamlanmış ilanda bu işlem yapılamaz.");
    }
    try {
      const { data, error } = await supabase
        .from("listings")
        .update({
          status: "rejected",
          is_active: false,
          admin_note: reason,
          rejected_at: new Date().toISOString(),
        })
        .eq("id", id)
        .select();

      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error("Veritabanı güncellenemedi (RLS politikasını kontrol edin)");
      }
      void logAdminAction("listing_rejected", "listing", id, { title: listing?.title ?? data[0]?.title, reason });
      if (listing?.status === "approved") {
        notifyIndexNow([{ listingNo: toListingNo(data[0]?.listing_no) ?? listing.listingNo, title: data[0]?.title ?? listing.title }]);
      }

      set((s) => ({
        listings: s.listings.map((l) =>
          l.id === id ? { ...l, status: "rejected", rejectReason: reason, adminNote: reason } : l
        ),
      }));

      const ownerId = listing?.ownerId || (data && data[0]?.user_id);
      const listingTitle = listing?.title || (data && data[0]?.title) || "İlanınız";

      if (ownerId) {
        const rejTitle = `İlanınız Onaylanmadı: ${listingTitle}`;
        const rejMessage = `"${listingTitle}" başlıklı ilanınız platform kurallarına uygun görülmedi.\nSebep: ${reason}`;
        try {
          return await sendListingNotificationPush({
            userId: ownerId,
            title: rejTitle,
            body: rejMessage,
            type: "listing_rejected",
            listingId: id,
          });
        } catch (notifErr) {
          console.warn("Notification push fallback:", notifErr);
          return "Bildirim gönderilemedi.";
        }
      }
      return NO_OWNER;
    } catch (e) {
      console.error("rejectListing hatası:", e);
      throw e instanceof Error ? e : new Error("İşlem tamamlanamadı.");
    }
  },

  deleteListing: async (id: string, reason?: string) => {
    const listing = get().listings.find((l) => l.id === id);
    await removeListingViaRpc(id, reason);
    if (listing?.status === "approved") notifyIndexNow([listing]);
    // Yalnızca başarılı kaldırma işleminden sonra listeden çıkar
    set((s) => ({
      listings: s.listings.filter((l) => l.id !== id),
    }));
  },

  deleteMultipleListings: async (ids: string[], reason?: string) => {
    const removed: string[] = [];
    const failures: string[] = [];
    // Sırayla: her ilan kendi kilidi ve kurallarıyla (uygulamadaki silme ile aynı) işlenir
    for (const id of ids) {
      try {
        await removeListingViaRpc(id, reason);
        removed.push(id);
      } catch (e) {
        const title = get().listings.find((l) => l.id === id)?.title ?? id;
        failures.push(`${title}: ${(e as Error).message}`);
      }
    }
    const idSet = new Set(removed);
    notifyIndexNow(get().listings.filter((l) => idSet.has(l.id) && l.status === "approved"));
    set((s) => ({
      listings: s.listings.filter((l) => !idSet.has(l.id)),
    }));
    if (failures.length > 0) {
      throw new Error(
        `${removed.length} ilan kaldırıldı, ${failures.length} ilan kaldırılamadı:\n` + failures.join("\n"),
      );
    }
  },

  resolveReport: async (options) => {
    const { reportId, action, customMessage, ownerReason, reporterId, targetTitle, targetListingId, reportType } = options;
    const newStatus: ReportStatus = action === "dismiss" ? "reddedildi" : "cozuldu";

    try {
      // Önce ilan: kaldırılamazsa (ör. devam eden takas) şikayet açık kalmalı
      if (action === "delete_listing" && targetListingId) {
        try {
          await get().deleteListing(targetListingId, ownerReason?.trim() || "Topluluk kurallarına aykırı içerik.");
        } catch (e) {
          // Zaten kaldırılmış ilan şikayetin kapanmasına engel değil
          if (!(e instanceof RemoveListingError && e.code === "listing_not_found")) throw e;
        }
      }

      const { data: updated, error: statusErr } = await supabase
        .from("reports")
        .update({ status: newStatus })
        .eq("id", reportId)
        .select("id");
      if (statusErr) throw statusErr;
      if (!updated?.length) throw new Error("Şikayet durumu kaydedilemedi.");
      set((s) => ({
        reports: s.reports.map((r) => (r.id === reportId ? { ...r, status: newStatus } : r)),
      }));
      void logAdminAction("report_resolved", "report", reportId, {
        action,
        report_type: reportType,
        target_title: targetTitle,
        message: customMessage,
      });

      let reporterNotified = false;
      if (reporterId) {
        let notifTitle = "";
        let notifMessage = "";

        if (action === "dismiss") {
          if (reportType === "message") {
            notifTitle = "Mesaj Şikayetiniz İncelendi";
            notifMessage =
              customMessage ||
              "Bildirdiğiniz sohbet mesajı moderasyon ekibimizce incelenmiş olup platform kurallarına aykırı bir duruma rastlanmamıştır. Hassasiyetiniz ve bildiriminiz için teşekkür ederiz.";
          } else if (reportType === "user") {
            notifTitle = "Kullanıcı Şikayetiniz İncelendi";
            notifMessage =
              customMessage ||
              `"${targetTitle || "Kullanıcı"}" hakkındaki şikayetiniz moderasyon ekibimizce incelenmiş olup kural ihlali tespit edilmemiştir. Hassasiyetiniz için teşekkür ederiz.`;
          } else if (reportType === "listing") {
            notifTitle = "İlan Şikayetiniz İncelendi";
            notifMessage =
              customMessage ||
              `"${targetTitle || "İlan"}" hakkındaki bildiriminiz moderasyon ekibimizce incelenmiş olup kural ihlali görülmemiştir. Hassasiyetiniz için teşekkür ederiz.`;
          } else {
            notifTitle = "Şikayetiniz İncelendi";
            notifMessage =
              customMessage ||
              "Bildiriminiz moderasyon ekibimizce incelenmiş olup kural ihlali görülmemiştir. Teşekkür ederiz.";
          }
        } else if (action === "delete_listing") {
          notifTitle = "Şikayetiniz Sonuçlandı: İlan Kaldırıldı";
          notifMessage =
            customMessage ||
            `Bildirdiğiniz "${targetTitle || "ilan"}" incelendi ve platform kurallarımıza aykırı bulunduğu için yayından kaldırıldı. Takasla topluluğunu korumamıza yardımcı olduğunuz için teşekkür ederiz!`;
        } else if (action === "resolve_violation") {
          if (reportType === "message") {
            notifTitle = "Şikayetiniz Sonuçlandı: Mesaj İncelendi";
            notifMessage =
              customMessage ||
              "Bildirdiğiniz sohbet mesajı moderasyon ekibimizce incelenmiş, kural ihlali tespit edilmiş ve gerekli moderasyon işlemi uygulanmıştır. Topluluk güvenliğine katkınız için teşekkür ederiz!";
          } else if (reportType === "user") {
            notifTitle = "Şikayetiniz Sonuçlandı: Kullanıcı İncelendi";
            notifMessage =
              customMessage ||
              `"${targetTitle || "Kullanıcı"}" hakkındaki şikayetiniz moderasyon ekibimizce incelenmiş ve gerekli yaptırımlar uygulanmıştır. Teşekkür ederiz!`;
          } else {
            notifTitle = "Şikayetiniz Çözüldü";
            notifMessage =
              customMessage ||
              `"${targetTitle || "Bildiriminiz"}" incelenmiş ve gerekli moderasyon işlemi uygulanmıştır. Teşekkür ederiz!`;
          }
        } else if (action === "resolve_feedback") {
          notifTitle = "Öneriniz Değerlendirildi";
          notifMessage =
            customMessage ||
            `İlettiğiniz "${targetTitle || "uygulama bildirimi"}" geliştirme ekibimizce incelendi ve değerlendirmeye alındı. Takasla deneyimini geliştirmemize katkı sağladığınız için teşekkür ederiz!`;
        } else {
          notifTitle = "Şikayetiniz İncelendi";
          notifMessage =
            customMessage ||
            `"${targetTitle || "İlgili içerik"}" hakkındaki bildiriminiz incelenmiş ve gerekli moderasyon aksiyonu alınmıştır. Teşekkür ederiz.`;
        }

        try {
          const problem = await sendListingNotificationPush({
            userId: reporterId,
            title: notifTitle,
            body: notifMessage,
            type: "system",
            listingId: targetListingId || reportId,
            relatedId: targetListingId || reportId,
          });
          reporterNotified = problem === null;
        } catch (notifErr) {
          console.warn("Notification push error:", notifErr);
        }
      }
      return { reporterNotified };
    } catch (e) {
      console.error("resolveReport hatası:", e);
      throw e instanceof Error ? e : new Error((e as { message?: string })?.message || "İşlem tamamlanamadı.");
    }
  },

  setSuggestionStatus: async (id, status) => {
    try {
      let dbStatus: ReportStatus = "acik";
      if (status === "degerlendiriliyor") dbStatus = "inceleniyor";
      else if (status === "uygulandi") dbStatus = "cozuldu";
      else if (status === "arsiv") dbStatus = "reddedildi";

      const { data, error } = await supabase.from("reports").update({ status: dbStatus }).eq("id", id).select("id");
      if (error) throw new Error(error.message);
      if (!data?.length) throw new Error("Kayıt güncellenemedi.");
      set((s) => ({
        suggestions: s.suggestions.map((x) => (x.id === id ? { ...x, status } : x)),
      }));
      void logAdminAction("suggestion_status_changed", "report", id, { status });
    } catch (e) {
      console.error("setSuggestionStatus hatası:", e);
      throw e;
    }
  },
}));

/** Panel verisinin tamamını okur. Hata olursa eldeki veri korunur, loadError dolar. */
async function loadDashboard(): Promise<void> {
  const set = useAdminStore.setState;
  const session = sessionNo;
  set({ isLoading: true });
  try {
      // 1. Supabase Profiles, Listings (ile listing_images), Swap Offers
      const [rawProfiles, rawListings, rawOffers, rawReports] = await Promise.all([
        fetchAllRows<any>((from, to) => supabase.rpc("admin_get_profiles").range(from, to)),
        fetchAllRows<any>((from, to) =>
          supabase
            .from("listings")
            .select("*, listing_images(image_url, display_order)")
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to),
        ),
        fetchAllRows<any>((from, to) => supabase.from("swap_offers").select("*").order("id").range(from, to)),
        fetchAllRows<any>((from, to) =>
          supabase.from("reports").select("*").order("created_at", { ascending: false }).order("id").range(from, to),
        ),
      ]);
      const offerMap = new Map<string, any>();
      for (const off of rawOffers) {
        offerMap.set(off.id, off);
      }

      // Her kullanıcının gerçek ilan sayısını hesapla (tamamlanan ve silinenler hariç)
      const userListingCounts = new Map<string, number>();
      const userMap = new Map<string, { name: string; username: string }>();

      for (const l of rawListings) {
        if (
          l.user_id &&
          l.status !== "completed" &&
          l.status !== "takaslandi" &&
          l.status !== "deleted" &&
          l.status !== "silindi" &&
          !l.deleted_at
        ) {
          const currentCount = userListingCounts.get(l.user_id) || 0;
          userListingCounts.set(l.user_id, currentCount + 1);
        }
      }

      // Kullanıcı listesi
      let usersList: User[] = [];
      if (rawProfiles.length > 0) {
        usersList = rawProfiles.map((p: any) => {
          const fullName = p.full_name || p.username || "Kullanıcı";
          const username = p.username ? `@${p.username}` : "@uye";
          userMap.set(p.id, { name: fullName, username });

          const dt = p.created_at ? new Date(p.created_at) : new Date();
          const joinedFormatted = `${dt.toLocaleDateString("tr-TR")} ${dt.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}`;

          const avatarUrl = resolveAvatar(p.avatar_url);

          return {
            id: p.id,
            name: fullName,
            username,
            city: p.city || "Türkiye",
            avatar: avatarUrl,
            listingsCount: userListingCounts.get(p.id) || 0,
            joined: joinedFormatted,
            createdAt: p.created_at || dt.toISOString(),
            role: p.role === "admin" ? "Yönetici" : "Kullanıcı",
            rating: Number(p.rating) || undefined,
            swapCount: Number(p.swap_count) || 0,
          };
        });
      }

      // İlan listesi (silinmiş ilanlar normal/aktif ilan listelerine dahil edilmez, DB'de geçmiş için tutulur)
      const isRemoved = (l: any) => l.status === "deleted" || l.status === "silindi" || !!l.deleted_at;

      const toListing = (l: any): Listing => {
          const ownerInfo = userMap.get(l.user_id) || { name: "Kullanıcı", username: "" };
          const dt = l.created_at ? new Date(l.created_at) : new Date();
          const createdFormatted = `${dt.toLocaleDateString("tr-TR")} ${dt.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}`;

          // Fotoğrafları sıralı olarak çıkar
          const imagesList: string[] = [];
          if (l.listing_images && Array.isArray(l.listing_images)) {
            const sortedImages = [...l.listing_images].sort(
              (a, b) => ((a.display_order ?? 0) - (b.display_order ?? 0))
            );
            for (const img of sortedImages) {
              if (img.image_url) imagesList.push(img.image_url);
            }
          }

          // Durum tespiti (pending, approved, revision_requested, rejected, deleted)
          let status: ListingStatus = "approved";
          if (l.status) {
            const s = String(l.status).toLowerCase();
            if (s === "pending" || s === "incelemede") status = "pending";
            else if (s === "approved" || s === "yayinda") status = "approved";
            else if (s === "revision_requested" || s === "revize_istendi") status = "revision_requested";
            else if (s === "rejected" || s === "reddedildi") status = "rejected";
            else if (s === "deleted" || s === "silindi") status = "deleted";
            else if (s === "completed" || s === "takaslandi" || s === "swapped") status = "completed";
            else status = s as ListingStatus;
          } else {
            status = l.is_active === false ? "rejected" : "approved";
          }

          return {
            id: l.id,
            listingNo: toListingNo(l.listing_no),
            title: l.title || "İsimsiz İlan",
            ownerId: l.user_id || "",
            ownerName: ownerInfo.name,
            ownerUsername: ownerInfo.username,
            category: l.category || "Genel",
            city: l.location || "Türkiye",
            wants: l.wanted_item || EMPTY_WANTS,
            condition: l.condition_name || "Normal",
            description: l.description || EMPTY_DESCRIPTION,
            status,
            created: createdFormatted,
            createdAt: l.created_at || dt.toISOString(),
            expiresAt: l.expires_at || undefined,
            adminNote: l.admin_note || undefined,
            images: imagesList,
          };
      };
      const listingsList = rawListings.filter((l) => !isRemoved(l)).map(toListing);

      // Takas Teklifi İstatistikleri
      const swapStats: SwapOfferStats = {
        totalOffers: rawOffers.length,
        pendingOffers: rawOffers.filter((o) => o.status === "pending").length,
        acceptedOffers: rawOffers.filter((o) => o.status === "accepted").length,
        rejectedOffers: rawOffers.filter((o) => o.status === "rejected").length,
        completedOffers: rawOffers.filter((o) => o.status === "completed").length,
      };

      // Şikayetler ve Öneriler tablosunu çek (Supabase public.reports)
      const reportsList: Report[] = [];
      const suggestionsList: Suggestion[] = [];
      rawReports.forEach((r, i) => {
        const dt = r.created_at ? new Date(r.created_at) : new Date();
        const timeStr = `${dt.toLocaleDateString("tr-TR")} ${dt.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}`;
        const rawType = (r.type || "").toLowerCase().trim();
        const isAppIssue =
          rawType === "app_issue" ||
          rawType === "feedback" ||
          rawType === "suggestion" ||
          r.target_id === "takasla_app" ||
          (r.target_title && r.target_title.toLowerCase().includes("uygulama"));
        const isMessage = rawType === "message";
        const isUser = rawType === "user";

        let conversationId: string | undefined = undefined;
        let reportedUserName: string | undefined = undefined;
        let reportedUserId: string | undefined = undefined;

        const detailLines = (r.details || r.reason || "").split("\n");
        const cleanLines: string[] = [];

        for (const line of detailLines) {
          const trimmed = line.trim();
          const convoMatch = trimmed.match(/\(?Konuşma ID:\s*([a-fA-F0-9-]+)\)?/i);
          const repMatch = trimmed.match(/Bildirilen Kullanıcı:\s*([^|()-]+)(?:(?:\s*\|\s*|\s*[-–]\s*)ID:\s*([a-fA-F0-9-]+))?/i);
          const repIdOnlyMatch = trimmed.match(/Bildirilen Kullanıcı ID:\s*([a-fA-F0-9-]+)/i);

          if (convoMatch) {
            conversationId = convoMatch[1]?.trim();
          } else if (repMatch) {
            reportedUserName = repMatch[1]?.trim();
            reportedUserId = repMatch[2]?.trim();
          } else if (repIdOnlyMatch) {
            reportedUserId = repIdOnlyMatch[1]?.trim();
          } else {
            cleanLines.push(line);
          }
        }

        const cleanDetail = cleanLines.join("\n").trim();

        if (isMessage && conversationId && offerMap.has(conversationId)) {
          const offer = offerMap.get(conversationId);
          const otherId = offer.sender_id === r.reporter_id ? offer.receiver_id : offer.sender_id;
          if (!reportedUserId && otherId) {
            reportedUserId = otherId;
          }
        }

        if (reportedUserId && userMap.has(reportedUserId)) {
          const profile = userMap.get(reportedUserId);
          if (profile?.name) {
            reportedUserName = profile.name;
          }
        }

        if (isUser) {
          reportedUserName = r.target_title || (r.target_id && userMap.get(r.target_id)?.name) || "Kullanıcı";
          reportedUserId = r.target_id || undefined;
        }

        if (isAppIssue) {
          let sugStatus: SuggestionStatus = "yeni";
          if (r.status === "inceleniyor") sugStatus = "degerlendiriliyor";
          else if (r.status === "cozuldu") sugStatus = "uygulandi";
          else if (r.status === "reddedildi") sugStatus = "arsiv";

          suggestionsList.push({
            id: r.id || `SUG-${i + 1}`,
            title: r.reason || "Öneri / Geliştirme Fikri",
            author: r.reporter_name || (r.reporter_id ? userMap.get(r.reporter_id)?.name : undefined) || "Kullanıcı",
            authorId: r.reporter_id || undefined,
            description: cleanDetail,
            votes: 1,
            status: sugStatus,
            created: timeStr,
            rawType: rawType || "app_issue",
          });
        } else {
          let displayType = "İlan Şikayeti";
          let finalRawType = "listing";
          if (isMessage) {
            displayType = "Mesaj Şikayeti";
            finalRawType = "message";
          } else if (isUser) {
            displayType = "Kullanıcı Şikayeti";
            finalRawType = "user";
          }

          reportsList.push({
            id: r.id || `SK-${i + 1}`,
            subject: r.reason || "Bildirim",
            reporter: r.reporter_name || (r.reporter_id ? userMap.get(r.reporter_id)?.name : undefined) || "Kullanıcı",
            reporterId: r.reporter_id || undefined,
            reportedUserName,
            reportedUserId,
            target: isMessage ? (r.target_title || "Sohbet Mesajı") : (r.target_title || (isUser ? (reportedUserName || "Kullanıcı") : "İlgili İlan")),
            targetId: r.target_id || undefined,
            type: displayType,
            rawType: finalRawType,
            status: (r.status as ReportStatus) || "acik",
            created: timeStr,
            detail: r.details || r.reason || "",
            cleanDetail,
            conversationId,
          });
        }
      });

      // Takaslanan İlanları Birleştir (Unified Swap Pairs)
      const completedListings = listingsList.filter(
        (l) => l.status === "completed" || l.status === "takaslandi"
      );
      // Takas geçmişinde kaldırılmış ilanlar da görünsün diye çiftler tüm kayıtlardan aranır
      const rawById = new Map(rawListings.map((l) => [l.id, l]));
      const usedListingIds = new Set<string>();
      const completedPairs: CompletedSwapPair[] = [];

      // A. Gerçek tekliflerden eşleştir (tamamlananlar önce, en yeni üstte)
      const offerTime = (o: any) => Date.parse(o.responded_at || o.updated_at || o.created_at) || 0;
      const tradeOffers = rawOffers
        .filter((o) => o.status === "completed" || o.status === "accepted")
        .sort((a, b) =>
          a.status === b.status ? offerTime(b) - offerTime(a) : a.status === "completed" ? -1 : 1,
        );
      for (const off of tradeOffers) {
        const found = [off.sender_listing_id || off.offered_listing_id, off.receiver_listing_id || off.target_listing_id]
          .map((id) => rawById.get(id))
          .filter(Boolean)
          .map(toListing);
        if (found.length === 0 || found.some((l) => usedListingIds.has(l.id))) continue;
        for (const l of found) usedListingIds.add(l.id);
        const time = offerTime(off);
        const dt = new Date(time);
        completedPairs.push({
          id: off.id,
          offerId: off.id,
          itemA: found[0],
          itemB: found[1] ?? null,
          date: time
            ? `${dt.toLocaleDateString("tr-TR")} ${dt.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}`
            : "—",
          acceptedAt: off.status === "accepted" && time ? time : undefined,
          status: off.status === "completed" ? "completed" : "accepted",
        });
      }

      // B. Teklif kaydı bulunmayan takaslanmış ilanlar tek başına gösterilir; rastgele eşleştirilmez
      for (const l of completedListings) {
        if (usedListingIds.has(l.id)) continue;
        completedPairs.push({ id: `tek_${l.id}`, itemA: l, itemB: null, date: l.created, status: "completed" });
      }

      if (session !== sessionNo) return;
      set({
        users: usersList,
        listings: listingsList,
        reports: reportsList,
        suggestions: suggestionsList,
        swapStats,
        completedSwapPairs: completedPairs,
        offers: rawOffers.map((o) => ({ createdAt: o.created_at, status: String(o.status ?? "") })),
        isLoading: false,
        loadedAt: Date.now(),
        loadError: null,
      });
    } catch (e) {
      console.error("fetchDashboardData hatası:", e);
      if (session !== sessionNo) return;
      set({ isLoading: false, loadError: e instanceof Error ? e.message : "Bilinmeyen hata" });
    }
}

let channel: ReturnType<typeof supabase.channel> | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;

/** Yönetici doğrulandıktan sonra çağrılır: veriyi yükler ve canlı değişiklikleri dinler */
export function startAdminData() {
  void useAdminStore.getState().fetchDashboardData();
  if (channel) return;
  // Art arda gelen değişiklikler (ör. toplu kaldırma) tek yenilemede toplanır
  const refresh = () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => void useAdminStore.getState().fetchDashboardData({ fresh: true }), 1000);
  };
  channel = supabase.channel("admin-realtime-sync");
  for (const table of ["reports", "listings", "profiles"]) {
    channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
  }
  channel.subscribe();
}

/** Çıkışta çağrılır: dinleyiciyi kapatır ve üye/ilan verisini bellekten siler */
export function stopAdminData() {
  sessionNo++;
  clearTimeout(refreshTimer);
  if (channel) void supabase.removeChannel(channel);
  channel = null;
  useAdminStore.setState(EMPTY_DATA);
}
