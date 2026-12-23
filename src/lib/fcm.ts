import { supabase } from "./supabase";
import { logAdminAction } from "./audit";

export interface AnnouncementRecord {
  id: string;
  title: string;
  body: string;
  targetType: "all" | "targeted";
  targetUser?: string;
  sentAt: string;
  deviceCount: number;
  status: "success" | "partial" | "failed";
}

/** send-push bildirimi göndermediğinde dönen nedenler */
const BLOCK_REASONS: Record<string, string> = {
  notifications_disabled_by_user: "Kullanıcı bildirimlerini kapatmış.",
  category_disabled_by_user: "Kullanıcı bu tür bildirimleri kapatmış.",
  user_blocked: "Kullanıcı engellenmiş.",
};

/**
 * Helper: Aktif oturum JWT token'ı ile headers oluşturur
 */
async function getAuthHeaders(): Promise<Record<string, string>> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (token) {
      return { Authorization: `Bearer ${token}` };
    }
  } catch {
    /* oturum okunamadı: istek yetkisiz gider ve sunucu reddeder */
  }
  return {};
}

/**
 * Tüm Kullanıcılara Toplu Duyuru / Push Bildirimi Gönderir
 * (Güvenli Supabase Edge Function 'send-push' üzerinden)
 */
export async function sendBroadcastAnnouncement({
  title,
  body,
  inAppNotification = true,
}: {
  title: string;
  body: string;
  inAppNotification?: boolean;
}): Promise<{
  success: boolean;
  devicesReached: number;
  topicSuccess: boolean;
  /** Push gitti ama uygulama içi kutuya herkese yazılamadı */
  inAppFailed?: boolean;
  error?: string;
}> {
  try {
    const cleanTitle = title.trim();
    const cleanBody = body.trim();

    if (!cleanTitle || !cleanBody) {
      return {
        success: false,
        devicesReached: 0,
        topicSuccess: false,
        error: "Başlık ve mesaj metni boş olamaz.",
      };
    }

    const headers = await getAuthHeaders();

    const { data, error } = await supabase.functions.invoke("send-push", {
      headers,
      body: {
        type: "admin_broadcast",
        custom_title: cleanTitle,
        custom_body: cleanBody,
        title: cleanTitle,
        body: cleanBody,
      },
    });

    if (error || !data?.success) {
      const errMsg =
        error?.message ||
        data?.error ||
        data?.message ||
        "Edge Function çağrısı başarısız oldu.";

      saveAnnouncementToHistory({
        id: crypto.randomUUID(),
        title: cleanTitle,
        body: cleanBody,
        targetType: "all",
        sentAt: new Date().toISOString(),
        deviceCount: 0,
        status: "failed",
      });

      return {
        success: false,
        devicesReached: 0,
        topicSuccess: false,
        error: errMsg,
      };
    }

    const devicesReached = data.sentCount ?? data.uniqueTokenCount ?? 0;

    let inAppFailed = false;
    // In-App Bildirimler tablosuna ekle
    if (inAppNotification) {
      try {
        // Tüm kullanıcılar sayfa sayfa okunur ve 500'lük gruplar halinde eklenir (eski 500 kişi sınırı yok)
        const PAGE = 1000;
        for (let from = 0; ; from += PAGE) {
          const { data: profileRows, error: pageErr } = await supabase
            .from("profiles")
            .select("id")
            .order("id")
            .range(from, from + PAGE - 1);
          if (pageErr) throw pageErr;
          if (!profileRows || profileRows.length === 0) break;

          for (let i = 0; i < profileRows.length; i += 500) {
            const notifInserts = profileRows.slice(i, i + 500).map((p) => ({
              user_id: p.id,
              title: cleanTitle,
              message: cleanBody,
              type: "system",
              is_read: false,
            }));
            const { error: insErr } = await supabase.from("notifications").insert(notifInserts);
            if (insErr) throw insErr;
          }
          if (profileRows.length < PAGE) break;
        }
      } catch (err) {
        console.warn("In-app notifications insert uyarısı:", err);
        inAppFailed = true;
      }
    }

    void logAdminAction("announcement_broadcast", "system", null, {
      title: cleanTitle,
      body: cleanBody.slice(0, 300),
      devices: devicesReached,
    });

    // Gönderim geçmişine kaydet
    saveAnnouncementToHistory({
      id: crypto.randomUUID(),
      title: cleanTitle,
      body: cleanBody,
      targetType: "all",
      sentAt: new Date().toISOString(),
      deviceCount: devicesReached,
      status: devicesReached > 0 ? "success" : "failed",
    });

    return {
      success: true,
      devicesReached,
      topicSuccess: false,
      inAppFailed,
    };
  } catch (error: any) {
    console.error("sendBroadcastAnnouncement hatası:", error);
    return {
      success: false,
      devicesReached: 0,
      topicSuccess: false,
      error: error?.message || "Bilinmeyen hata",
    };
  }
}

/**
 * Belirli Bir Kullanıcıya (@kullanici_adi veya ID) Hedefli Bildirim Gönderir
 * (Güvenli Supabase Edge Function 'send-push' üzerinden)
 */
export async function sendTargetedAnnouncement({
  userIdOrUsername,
  title,
  body,
  inAppNotification = true,
}: {
  userIdOrUsername: string;
  title: string;
  body: string;
  inAppNotification?: boolean;
}): Promise<{
  success: boolean;
  targetUser?: { id: string; fullName: string; username: string };
  devicesReached: number;
  error?: string;
}> {
  try {
    const query = userIdOrUsername.trim().replace("@", "");
    if (!query) throw new Error("Kullanıcı adı veya ID belirtilmedi.");

    // Kullanıcıyı profiles tablosunda ara (UUID ve kullanıcı adı tip güvenli kontrol)
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(query);
    let userRow: { id: string; full_name: string | null; username: string | null } | null = null;

    if (isUuid) {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, username")
        .eq("id", query)
        .maybeSingle();
      if (!error && data) userRow = data;
    } else {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, username")
        // "_" ve "%" ilike'ta joker sayılır; kaçırılmazsa bildirim benzer adlı başka birine gidebilir
        .ilike("username", query.replace(/[\\%_]/g, "\\$&"))
        .maybeSingle();
      if (!error && data) userRow = data;
    }

    if (!userRow) {
      throw new Error(`"${query}" kullanıcısı veritabanında bulunamadı.`);
    }

    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    const userId = userRow.id;

    const headers = await getAuthHeaders();

    const { data, error } = await supabase.functions.invoke("send-push", {
      headers,
      body: {
        type: "system_announcement",
        recipient_user_id: userId,
        custom_title: cleanTitle,
        custom_body: cleanBody,
        title: cleanTitle,
        body: cleanBody,
        // "Uygulama İçi Bildirim Kutusu" seçimi sunucuya iletilir (kapalıysa kutuya kaydedilmez)
        save_in_app: inAppNotification,
      },
    });

    if (error || !data?.success) {
      const errMsg =
        (data?.reason && BLOCK_REASONS[data.reason]) ||
        error?.message ||
        data?.error ||
        data?.reason ||
        "Hedef kullanıcıya bildirim iletilemedi.";

      saveAnnouncementToHistory({
        id: crypto.randomUUID(),
        title: cleanTitle,
        body: cleanBody,
        targetType: "targeted",
        targetUser: `@${userRow.username || userRow.full_name}`,
        sentAt: new Date().toISOString(),
        deviceCount: 0,
        status: "failed",
      });

      return {
        success: false,
        devicesReached: 0,
        error: errMsg,
      };
    }

    // In-app bildirimi send-push Edge Function tarafından merkezi ve idempotent olarak notifications tablosuna eklenir

    const devicesReached = data.sent_count ?? data.total_tokens ?? 1;

    void logAdminAction("announcement_targeted", "user", userRow.id, {
      title: cleanTitle,
      body: cleanBody.slice(0, 300),
      devices: devicesReached,
    });

    saveAnnouncementToHistory({
      id: crypto.randomUUID(),
      title: cleanTitle,
      body: cleanBody,
      targetType: "targeted",
      targetUser: `@${userRow.username || userRow.full_name}`,
      sentAt: new Date().toISOString(),
      deviceCount: devicesReached,
      status: devicesReached > 0 ? "success" : "failed",
    });

    return {
      success: true,
      targetUser: {
        id: userRow.id,
        fullName: userRow.full_name || "Kullanıcı",
        username: userRow.username || "",
      },
      devicesReached,
    };
  } catch (error: any) {
    console.error("sendTargetedAnnouncement hatası:", error);
    return {
      success: false,
      devicesReached: 0,
      error: error?.message || "Bilinmeyen hata",
    };
  }
}

/**
 * Cihaz ve Token İstatistiklerini Çeker
 */
export async function fetchFcmStats(): Promise<{
  totalTokens: number;
  totalUsers: number;
  iosDevices: number;
  androidDevices: number;
}> {
  try {
    // Tek istek en fazla 1000 satır döndürür
    const tokens: { platform: string | null; token: string | null }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from("user_fcm_tokens")
        .select("platform, token")
        .order("token")
        .range(from, from + 999);
      if (error) throw error;
      tokens.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }

    let ios = 0;
    let android = 0;
    const uniqueTokens = new Set<string>();

    for (const t of tokens) {
      if (!t.token || uniqueTokens.has(t.token)) continue;
      uniqueTokens.add(t.token);
      if (t.platform === "ios") ios++;
      else if (t.platform === "android") android++;
    }

    const { count: userCount } = await supabase
      .from("profiles")
      .select("id", { count: "exact", head: true });

    return {
      totalTokens: uniqueTokens.size,
      totalUsers: userCount || 0,
      iosDevices: ios,
      androidDevices: android,
    };
  } catch (err) {
    console.warn("fetchFcmStats hatası:", err);
    return {
      totalTokens: 0,
      totalUsers: 0,
      iosDevices: 0,
      androidDevices: 0,
    };
  }
}

/**
 * Gönderim Geçmişini Getirir (localStorage)
 */
export function getAnnouncementHistory(): AnnouncementRecord[] {
  try {
    const raw = localStorage.getItem("takasla_announcements_history");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Gönderim Geçmişine Yeni Kayıt Ekler
 */
export function saveAnnouncementToHistory(rec: AnnouncementRecord) {
  try {
    const list = getAnnouncementHistory();
    const updated = [rec, ...list].slice(0, 50); // Son 50 duyuru
    localStorage.setItem(
      "takasla_announcements_history",
      JSON.stringify(updated),
    );
  } catch (err) {
    console.warn("saveAnnouncementToHistory hatası:", err);
  }
}

/**
 * Gönderim Geçmişinden Tekil Kayıt Siler
 */
export function deleteAnnouncementFromHistory(id: string): AnnouncementRecord[] {
  try {
    const list = getAnnouncementHistory();
    const updated = list.filter((r) => r.id !== id);
    localStorage.setItem(
      "takasla_announcements_history",
      JSON.stringify(updated),
    );
    return updated;
  } catch (err) {
    console.warn("deleteAnnouncementFromHistory hatası:", err);
    return [];
  }
}

/**
 * Gönderim Geçmişinden Çoklu Kayıt Siler
 */
export function deleteMultipleAnnouncementsFromHistory(ids: string[]): AnnouncementRecord[] {
  try {
    const list = getAnnouncementHistory();
    const idSet = new Set(ids);
    const updated = list.filter((r) => !idSet.has(r.id));
    localStorage.setItem(
      "takasla_announcements_history",
      JSON.stringify(updated),
    );
    return updated;
  } catch (err) {
    console.warn("deleteMultipleAnnouncementsFromHistory hatası:", err);
    return [];
  }
}

/**
 * Tüm Gönderim Geçmişini Temizler
 */
export function clearAllAnnouncementHistory(): void {
  try {
    localStorage.removeItem("takasla_announcements_history");
  } catch (err) {
    console.warn("clearAllAnnouncementHistory hatası:", err);
  }
}

/**
 * İlan Durumu Değiştiğinde (Onay, Revize, Red) Kullanıcıya Güvenli Push Bildirimi Gönderir
 * (Supabase Edge Function 'send-push' üzerinden çalışır, tarayıcıda private key barındırmaz)
 * Bildirim gittiyse null, gitmediyse yöneticiye gösterilecek nedeni döndürür.
 */
export async function sendListingNotificationPush({
  userId,
  title,
  body,
  type,
  listingId,
  relatedId,
}: {
  userId: string;
  title: string;
  body: string;
  type: "listing_approved" | "listing_revision" | "listing_revision_requested" | "listing_rejected" | "system" | string;
  listingId?: string;
  relatedId?: string;
}): Promise<string | null> {
  try {
    const targetListingId = listingId || relatedId;

    let edgeType = type;
    if (type === "listing_revision" || type === "listing_revision_requested") {
      edgeType = "listing_revision_requested";
    } else if (type === "system") {
      edgeType = "system_announcement";
    }

    const headers = await getAuthHeaders();

    const payload: Record<string, any> = {
      type: edgeType,
      custom_title: title,
      custom_body: body,
      title,
      body,
    };

    payload.recipient_user_id = userId;

    if (targetListingId) {
      payload.listing_id = targetListingId;
    }

    const { data, error } = await supabase.functions.invoke("send-push", {
      headers,
      body: payload,
    });

    if (error) {
      console.warn("sendListingNotificationPush invoke hatası:", error);
      return "Bildirim sunucusu hata verdi.";
    }
    if (!data?.success) return BLOCK_REASONS[data?.reason] ?? "Bildirim sunucusu gönderimi kabul etmedi.";
    // Sunucu isteği kabul etse de kullanıcının ulaşılabilir cihazı olmayabilir
    if ((data.sent_count ?? data.total_tokens ?? 1) === 0) return "Kullanıcının bildirim alabilen bir cihazı bulunamadı.";
    return null;
  } catch (error) {
    console.error("sendListingNotificationPush genel hatası:", error);
    return "Bildirim sunucusuna ulaşılamadı.";
  }
}
