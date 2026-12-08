import { supabase } from "./supabase";

/** Kullanıcı başına TakasPara özeti (admin_wallet_overview) */
export interface WalletRow {
  user_id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  balance: number;
  /** wallet_transactions toplamı; bakiye sütunuyla farklıysa uyarı gösterilir */
  ledger_sum: number;
  purchased_total: number;
  purchase_count: number;
  last_purchase_at: string | null;
  last_activity_at: string | null;
}

/** Cüzdan hareketi (admin_wallet_transactions) */
export interface WalletTx {
  id: string;
  user_id: string;
  full_name: string | null;
  username: string | null;
  title: string | null;
  amount: number;
  type: string | null;
  description: string | null;
  created_at: string;
  is_purchase: boolean;
}

export interface WalletInfo {
  balance_column: string | null;
  source: "column" | "ledger";
}

const ERRORS: Record<string, string> = {
  forbidden: "Bu işlem için yönetici yetkisi gerekiyor.",
  unauthorized: "Oturumunun süresi dolmuş. Lütfen tekrar giriş yap.",
  invalid_amount: "Geçerli bir tam sayı gir (0 olamaz).",
  amount_too_large: "Tek seferde en fazla 100.000 TP eklenebilir veya düşülebilir.",
  reason_required: "Gerekçe en az 3 karakter olmalı.",
  user_not_found: "Kullanıcı bulunamadı.",
  insufficient_balance: "Kullanıcının bakiyesi bu kadar düşmeye yetmiyor.",
  disabled: "Bakiye düzenleme geçici olarak kapalı.",
};

/**
 * Uygulamanın bakiyeyi nerede tuttuğu netleşene kadar panelden bakiye değiştirilmez.
 * (Panel yanlış kaynağı okuyordu: uygulamada 60 TP görünen hesap panelde 40 TP görünüyordu.)
 */
export const WALLET_ADJUST_ENABLED = false;

/** Veritabanı fonksiyonları henüz kurulmamışsa gösterilecek açıklama */
export const SETUP_MISSING =
  "TakasPara fonksiyonları veritabanında bulunamadı. supabase_admin_wallet.sql dosyasını Supabase SQL Editor'de bir kez çalıştırın.";

function toMessage(err: { message?: string; code?: string } | null | undefined): string {
  const msg = err?.message ?? "";
  if (err?.code === "PGRST202" || /could not find the function/i.test(msg)) return SETUP_MISSING;
  for (const key of Object.keys(ERRORS)) if (msg.includes(key)) return ERRORS[key];
  return msg || "İşlem tamamlanamadı.";
}

const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

export async function fetchWalletInfo(): Promise<WalletInfo> {
  const { data, error } = await supabase.rpc("admin_wallet_info");
  if (error) throw new Error(toMessage(error));
  return data as WalletInfo;
}

export async function fetchWalletOverview(): Promise<WalletRow[]> {
  const all: WalletRow[] = [];
  // PostgREST tek seferde en fazla 1000 satır döndürür
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.rpc("admin_wallet_overview").range(from, from + 999);
    if (error) throw new Error(toMessage(error));
    const rows = (data ?? []) as WalletRow[];
    all.push(
      ...rows.map((r) => ({
        ...r,
        balance: num(r.balance),
        ledger_sum: num(r.ledger_sum),
        purchased_total: num(r.purchased_total),
        purchase_count: num(r.purchase_count),
      })),
    );
    if (rows.length < 1000) break;
  }
  return all;
}

export async function fetchWalletTransactions(opts: {
  userId?: string;
  purchasesOnly?: boolean;
  limit?: number;
  offset?: number;
}): Promise<WalletTx[]> {
  const { data, error } = await supabase.rpc("admin_wallet_transactions", {
    p_user_id: opts.userId ?? null,
    p_purchases_only: opts.purchasesOnly ?? false,
    p_limit: opts.limit ?? 200,
    p_offset: opts.offset ?? 0,
  });
  if (error) throw new Error(toMessage(error));
  return ((data ?? []) as WalletTx[]).map((t) => ({ ...t, amount: num(t.amount) }));
}

export async function adjustWallet(userId: string, amount: number, reason: string, title?: string) {
  const { data, error } = await supabase.rpc("admin_wallet_adjust", {
    p_user_id: userId,
    p_amount: amount,
    p_reason: reason,
    p_title: title?.trim() || null,
  });
  if (error) throw new Error(toMessage(error));
  const res = (data ?? {}) as { success?: boolean; error?: string; balance_before?: number; balance_after?: number };
  if (!res.success) throw new Error(ERRORS[res.error ?? ""] ?? "İşlem tamamlanamadı.");
  return { before: num(res.balance_before), after: num(res.balance_after) };
}

export function formatTP(n: number, signed = false) {
  const s = Math.abs(n).toLocaleString("tr-TR", { maximumFractionDigits: 2 });
  if (!signed) return `${n < 0 ? "-" : ""}${s} TP`;
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${s} TP`;
}

export function formatDateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("tr-TR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Bakiye düzenlemesinde kullanılan hazır gerekçeler */
export const ADJUST_REASONS = {
  add: [
    "Hoş geldin hediyesi",
    "Kampanya / etkinlik ödülü",
    "Yaşanan teknik sorun için telafi",
    "İade: tamamlanamayan satın alım",
    "İade: hatalı kesilen teklif ücreti",
    "Topluluğa katkı teşekkürü",
  ],
  remove: [
    "Hatalı eklenen bakiyenin düzeltilmesi",
    "İade edilen satın alımın geri alınması",
    "Kural ihlali nedeniyle kazanılan bakiyenin geri alınması",
  ],
};
