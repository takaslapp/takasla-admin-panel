import { useEffect, useMemo, useState } from "react";
import { AUDIT_ACTION_LABELS, fetchAuditLog, type AuditEntry } from "@/lib/audit";
import { AdminShell, Panel } from "./admin-shell";
import { Button } from "./ui/button";

const PAGE = 100;

const FILTERS: { key: string; label: string; match: (a: string) => boolean }[] = [
  { key: "all", label: "Tümü", match: () => true },
  { key: "listing", label: "İlanlar", match: (a) => a.startsWith("listing_") },
  { key: "user", label: "Kullanıcılar", match: (a) => a.startsWith("user_") },
  { key: "report", label: "Şikayet & Öneri", match: (a) => a.startsWith("report_") || a.startsWith("suggestion_") },
  { key: "announcement", label: "Duyurular", match: (a) => a.startsWith("announcement_") },
  { key: "banner", label: "Bannerlar", match: (a) => a.startsWith("banner_") },
  { key: "wallet", label: "TakasPara", match: (a) => a.startsWith("wallet_") },
  { key: "blog", label: "Blog", match: (a) => a.startsWith("blog_") },
];

const TONE: Record<string, string> = {
  listing_removed: "bg-rose-100 text-rose-800 dark:bg-bad-soft dark:text-bad",
  listing_rejected: "bg-rose-100 text-rose-800 dark:bg-bad-soft dark:text-bad",
  user_suspended: "bg-rose-100 text-rose-800 dark:bg-bad-soft dark:text-bad",
  listing_approved: "bg-emerald-100 text-emerald-800 dark:bg-info-soft dark:text-forest",
  user_unsuspended: "bg-emerald-100 text-emerald-800 dark:bg-info-soft dark:text-forest",
  listing_revision_requested: "bg-amber-100 text-amber-800 dark:bg-warn-soft dark:text-warn",
  wallet_adjusted: "bg-sky-100 text-sky-800 dark:bg-sky-400/15 dark:text-sky-300",
  blog_post_published: "bg-emerald-100 text-emerald-800 dark:bg-info-soft dark:text-forest",
  blog_post_deleted: "bg-rose-100 text-rose-800 dark:bg-bad-soft dark:text-bad",
  blog_post_unpublished: "bg-amber-100 text-amber-800 dark:bg-warn-soft dark:text-warn",
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("tr-TR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Kayıttaki ayrıntılardan okunabilir satırlar üretir (neden, not, mesaj vb.). */
function detailLines(e: AuditEntry): string[] {
  const d = e.details ?? {};
  const out: string[] = [];
  const str = (k: string) => (typeof d[k] === "string" && (d[k] as string).trim() ? (d[k] as string).trim() : null);
  const num = (k: string) => (typeof d[k] === "number" ? (d[k] as number) : null);

  if (num("amount") !== null && e.action.startsWith("wallet_"))
    out.push(`Tutar: ${num("amount")! > 0 ? "+" : ""}${num("amount")} TP${num("balance_after") !== null ? ` · yeni bakiye ${num("balance_after")} TP` : ""}`);
  if (str("reason")) out.push(`Neden: ${str("reason")}`);
  if (str("note")) out.push(`Not: ${str("note")}`);
  if (str("original_reason")) out.push(`Askı nedeni: ${str("original_reason")}`);
  if (str("message")) out.push(`Mesaj: ${str("message")}`);
  if (str("body")) out.push(`Metin: ${str("body")}`);
  if (num("closed_offers")) out.push(`${num("closed_offers")} bekleyen teklif kapatıldı (10 TP iade)`);
  if (num("hidden_listings")) out.push(`${num("hidden_listings")} ilan gizlendi`);
  if (num("restored_listings")) out.push(`${num("restored_listings")} ilan yeniden yayında`);
  if (num("active_trades")) out.push(`${num("active_trades")} devam eden takasa dokunulmadı`);
  if (num("devices") !== null) out.push(`${num("devices")} cihaza ulaştı`);
  if (d.deletion_type === "hard") out.push("Teklif geçmişi yoktu, tamamen silindi");
  if (d.deletion_type === "soft") out.push("Teklif geçmişi olduğu için gizlendi");
  if (typeof d.is_active === "boolean") out.push(d.is_active ? "Yayına alındı" : "Yayından kaldırıldı");
  if (str("slug")) out.push(`Adres: takaslapp.com/blog/${str("slug")}`);
  if (str("status")) out.push(`Yeni durum: ${str("status")}`);
  return out;
}

export function AuditLogPage() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [filter, setFilter] = useState("all");

  const load = async (offset: number) => {
    setLoading(true);
    try {
      const rows = await fetchAuditLog(PAGE, offset);
      // Araya yeni kayıt girerse aynı satır iki kez gelebilir
      setEntries((prev) => {
        if (offset === 0) return rows;
        const seen = new Set(prev.map((e) => e.id));
        return [...prev, ...rows.filter((e) => !seen.has(e.id))];
      });
      setHasMore(rows.length === PAGE);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(0);
  }, []);

  const visible = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter) ?? FILTERS[0];
    return entries.filter((e) => f.match(e.action));
  }, [entries, filter]);

  return (
    <AdminShell compact kicker="Yönetim" title="İşlem Kaydı">
      <Panel
        title="Yönetici işlemleri"
        subtitle="Kim, ne zaman, ne yaptı. Kayıtlar değiştirilemez ve silinemez."
      >
        <div className="mb-4 flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                filter === f.key ? "bg-solid text-on-solid" : "bg-shell/80 text-forest hover:bg-shell"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {loading && entries.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">Yükleniyor…</p>
        ) : failed && entries.length === 0 ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center text-sm text-muted">
            İşlem kaydı yüklenemedi.
            <Button variant="secondary" size="sm" onClick={() => void load(0)}>
              Tekrar dene
            </Button>
          </div>
        ) : visible.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">
            {hasMore ? `Son ${entries.length} işlemde bu türden kayıt yok. Daha eskilere bakabilirsin.` : "Henüz kayıt yok."}
          </p>
        ) : (
          <ul className="divide-y divide-line/60">
            {visible.map((e) => {
              const lines = detailLines(e);
              return (
                <li key={e.id} className="py-3 sm:py-3.5">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            TONE[e.action] ?? "bg-shell text-ink"
                          }`}
                        >
                          {AUDIT_ACTION_LABELS[e.action] ?? e.action}
                        </span>
                        {e.target_name && (
                          <span className="min-w-0 max-w-full break-words text-sm font-semibold text-ink">{e.target_name}</span>
                        )}
                      </div>
                      {lines.map((l) => (
                        <p key={l} className="break-words text-xs text-muted whitespace-pre-wrap">
                          {l}
                        </p>
                      ))}
                    </div>
                    <div className="shrink-0 text-[11px] text-muted sm:text-right">
                      <p>{formatDate(e.created_at)}</p>
                      <p className="font-semibold text-ink/80">{e.admin_name ?? "—"}</p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {hasMore && (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              disabled={loading}
              onClick={() => void load(entries.length)}
              className="w-full sm:w-auto rounded-xl border border-line bg-card px-4 py-2 text-xs font-semibold text-ink disabled:opacity-50"
            >
              {loading ? "Yükleniyor…" : "Daha fazla göster"}
            </button>
          </div>
        )}
      </Panel>
    </AdminShell>
  );
}
