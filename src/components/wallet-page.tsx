import {
  AlertTriangle,
  ChevronRight,
  Coins,
  Minus,
  Plus,
  RefreshCw,
  ShoppingBag,
  Wallet,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { logAdminAction } from "@/lib/audit";
import { resolveAvatar } from "@/lib/data";
import { sendListingNotificationPush } from "@/lib/fcm";
import { cn } from "@/lib/utils";
import {
  ADJUST_REASONS,
  WALLET_ADJUST_ENABLED,
  adjustWallet,
  fetchWalletInfo,
  fetchWalletOverview,
  fetchWalletTransactions,
  formatDateTime,
  formatTP,
  type WalletInfo,
  type WalletRow,
  type WalletTx,
} from "@/lib/wallet";
import { AdminShell } from "./admin-shell";
import {
  Badge,
  Callout,
  EmptyState,
  FilterTabs,
  SearchField,
  SectionLabel,
  SelectField,
  TextAreaField,
} from "./ui/kit";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";
import { UserAvatar } from "./user-detail-sheet";

type Tab = "balances" | "purchases";
type Filter = "all" | "with_balance" | "buyers";
type Sort = "balance" | "purchased" | "activity";

const displayName = (r: { full_name: string | null; username: string | null }) =>
  r.full_name?.trim() || (r.username ? `@${r.username}` : "Kullanıcı");
const handleOf = (u: string | null) => (u ? `@${u.replace(/^@/, "")}` : "");
const avatarOf = (r: WalletRow) => ({ avatar: resolveAvatar(r.avatar_url), name: displayName(r) });

function initialUserFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("kullanici");
}

export function WalletPage() {
  const [info, setInfo] = useState<WalletInfo | null>(null);
  const [rows, setRows] = useState<WalletRow[]>([]);
  const [purchases, setPurchases] = useState<WalletTx[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<Tab>("balances");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("balance");
  const [selectedId, setSelectedId] = useState<string | null>(initialUserFromUrl);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [i, r, p] = await Promise.all([
        fetchWalletInfo(),
        fetchWalletOverview(),
        fetchWalletTransactions({ purchasesOnly: true, limit: 500 }),
      ]);
      setInfo(i);
      setRows(r);
      setPurchases(p);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = useMemo(() => {
    const monthAgo = Date.now() - 30 * 24 * 3600 * 1000;
    const recent = purchases.filter((p) => new Date(p.created_at).getTime() >= monthAgo);
    return {
      circulating: rows.reduce((s, r) => s + r.balance, 0),
      withBalance: rows.filter((r) => r.balance > 0).length,
      buyers: rows.filter((r) => r.purchase_count > 0).length,
      purchasedTotal: rows.reduce((s, r) => s + r.purchased_total, 0),
      recentCount: recent.length,
      recentTotal: recent.reduce((s, p) => s + p.amount, 0),
    };
  }, [rows, purchases]);

  const visibleRows = useMemo(() => {
    let list = rows;
    if (filter === "with_balance") list = list.filter((r) => r.balance > 0);
    else if (filter === "buyers") list = list.filter((r) => r.purchase_count > 0);
    const query = q.trim().toLowerCase().replace(/^@/, "");
    if (query) {
      list = list.filter((r) =>
        `${r.full_name ?? ""} ${r.username ?? ""} ${r.user_id}`.toLowerCase().includes(query),
      );
    }
    const t = (s: string | null) => (s ? new Date(s).getTime() : 0);
    return [...list].sort((a, b) => {
      if (sort === "purchased")
        return b.purchased_total - a.purchased_total || b.balance - a.balance;
      if (sort === "activity") return t(b.last_activity_at) - t(a.last_activity_at);
      return b.balance - a.balance || b.purchased_total - a.purchased_total;
    });
  }, [rows, filter, q, sort]);

  const visiblePurchases = useMemo(() => {
    const query = q.trim().toLowerCase().replace(/^@/, "");
    if (!query) return purchases;
    return purchases.filter((p) =>
      `${p.full_name ?? ""} ${p.username ?? ""} ${p.title ?? ""} ${p.user_id}`
        .toLowerCase()
        .includes(query),
    );
  }, [purchases, q]);

  const selected = useMemo(
    () => rows.find((r) => r.user_id === selectedId) ?? null,
    [rows, selectedId],
  );

  const tabs = [
    { value: "balances" as const, label: "Bakiyeler", count: rows.length },
    { value: "purchases" as const, label: "Satın alımlar", count: purchases.length },
  ];

  return (
    <AdminShell
      kicker="Ekonomi"
      title="TakasPara"
      actions={
        <Button variant="pill" size="sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
          Yenile
        </Button>
      }
    >
      <div className="space-y-4">
        {error ? (
          <Callout tone="bad" icon={AlertTriangle}>
            {error}
          </Callout>
        ) : null}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile
            icon={Coins}
            label="Dolaşımdaki bakiye"
            value={formatTP(stats.circulating)}
            hint={`${stats.withBalance} kullanıcıda bakiye var`}
          />
          <StatTile
            icon={ShoppingBag}
            label="Satın alan kullanıcı"
            value={stats.buyers.toLocaleString("tr-TR")}
          />
          <StatTile
            icon={Wallet}
            label="Toplam satın alınan"
            value={formatTP(stats.purchasedTotal)}
          />
          <StatTile
            icon={ShoppingBag}
            label="Son 30 gün satın alım"
            value={stats.recentCount.toLocaleString("tr-TR")}
            hint={formatTP(stats.recentTotal)}
          />
        </div>

        {!WALLET_ADJUST_ENABLED ? (
          <Callout tone="warn" icon={AlertTriangle}>
            Bakiyeler kontrol ediliyor: buradaki bakiye uygulamadakiyle uyuşmayabilir. Satın alım
            listesi doğrudur.
          </Callout>
        ) : null}

        {info ? (
          <p className="px-1 text-xs text-muted">
            {info.source === "column" ? (
              <>
                Bakiye kaynağı: <span className="font-mono">profiles.{info.balance_column}</span>
              </>
            ) : (
              <>Bakiye sütunu bulunamadı; bakiye cüzdan hareketlerinin toplamından hesaplanıyor.</>
            )}
          </p>
        ) : null}

        <FilterTabs items={tabs} value={tab} onChange={setTab} ariaLabel="TakasPara görünümü" />

        <div className="flex flex-col gap-2 sm:flex-row">
          <SearchField
            value={q}
            onChange={setQ}
            placeholder="İsim, @kullanıcı adı veya ID"
            className="sm:flex-1"
          />
          {tab === "balances" ? (
            <>
              <SelectField
                label="Filtre"
                value={filter}
                onChange={(v) => setFilter(v as Filter)}
                className="sm:w-48"
                options={[
                  { value: "all", label: "Tüm kullanıcılar" },
                  { value: "with_balance", label: "Bakiyesi olanlar" },
                  { value: "buyers", label: "Satın alım yapanlar" },
                ]}
              />
              <SelectField
                label="Sıralama"
                value={sort}
                onChange={(v) => setSort(v as Sort)}
                className="sm:w-48"
                options={[
                  { value: "balance", label: "En yüksek bakiye" },
                  { value: "purchased", label: "En çok satın alan" },
                  { value: "activity", label: "Son hareket" },
                ]}
              />
            </>
          ) : null}
        </div>

        <section className="overflow-hidden rounded-2xl border border-line bg-card">
          {loading && rows.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted">Yükleniyor…</p>
          ) : tab === "balances" ? (
            visibleRows.length === 0 ? (
              <EmptyState icon={Wallet} title="Kayıt bulunamadı" />
            ) : (
              <>
                <ul className="divide-y divide-line md:hidden">
                  {visibleRows.map((r) => (
                    <li key={r.user_id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(r.user_id)}
                        className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-shell/60"
                      >
                        <UserAvatar user={avatarOf(r)} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-ink">
                            {displayName(r)}
                          </span>
                          <span className="block truncate text-xs text-muted">
                            {handleOf(r.username)}
                            {r.purchase_count > 0 ? ` · ${r.purchase_count} satın alım` : ""}
                          </span>
                        </span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums text-ink">
                          {formatTP(r.balance)}
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted" />
                      </button>
                    </li>
                  ))}
                </ul>
                <table className="hidden w-full table-fixed text-left text-sm md:table">
                  <thead className="border-b border-line bg-shell/50 text-xs text-muted">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Kullanıcı</th>
                      <th className="w-32 px-2 py-2.5 text-right font-medium">Bakiye</th>
                      <th className="w-36 px-2 py-2.5 text-right font-medium">Satın aldığı</th>
                      <th className="hidden w-40 px-2 py-2.5 font-medium lg:table-cell">
                        Son satın alım
                      </th>
                      <th className="w-10 px-2 py-2.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {visibleRows.map((r) => (
                      <tr
                        key={r.user_id}
                        onClick={() => setSelectedId(r.user_id)}
                        className="cursor-pointer transition-colors hover:bg-shell/60"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <UserAvatar user={avatarOf(r)} />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-ink">{displayName(r)}</p>
                              <p className="truncate font-mono text-xs text-muted">
                                {handleOf(r.username)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-3 text-right font-semibold tabular-nums text-ink">
                          {formatTP(r.balance)}
                        </td>
                        <td className="px-2 py-3 text-right tabular-nums text-muted">
                          {r.purchase_count > 0 ? (
                            <>
                              {formatTP(r.purchased_total)}
                              <span className="block text-[11px]">{r.purchase_count} işlem</span>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="hidden px-2 py-3 text-xs text-muted lg:table-cell">
                          {formatDateTime(r.last_purchase_at)}
                        </td>
                        <td className="px-2 py-3 text-muted">
                          <ChevronRight className="size-4" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )
          ) : visiblePurchases.length === 0 ? (
            <EmptyState
              icon={ShoppingBag}
              title="Satın alım yok"
              hint="Google Play üzerinden yapılan TakasPara satın alımları burada görünür."
            />
          ) : (
            <ul className="divide-y divide-line">
              {visiblePurchases.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(p.user_id)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-shell/60"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-fg">
                      <ShoppingBag className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">
                        {displayName(p)}
                      </span>
                      <span className="block truncate text-xs text-muted">
                        {p.title || "Satın alım"} · {formatDateTime(p.created_at)}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-forest">
                      {formatTP(p.amount, true)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {tab === "balances" && visibleRows.length > 0 ? (
          <p className="px-1 text-xs text-muted">
            {visibleRows.length} / {rows.length} kullanıcı gösteriliyor
          </p>
        ) : null}
      </div>

      <WalletUserSheet
        row={selected}
        onClose={() => {
          setSelectedId(null);
          if (typeof window !== "undefined" && window.location.search.includes("kullanici=")) {
            window.history.replaceState(null, "", window.location.pathname);
          }
        }}
        onChanged={() => void load()}
      />
    </AdminShell>
  );
}

function StatTile({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-card p-3 sm:p-4">
      <p className="flex items-center gap-1.5 text-xs text-muted">
        <Icon className="size-3.5 shrink-0" />
        <span className="truncate">{label}</span>
      </p>
      <p className="mt-1 truncate text-lg font-semibold tabular-nums text-ink sm:text-xl">
        {value}
      </p>
      {hint ? <p className="truncate text-[11px] text-muted">{hint}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function WalletUserSheet({
  row,
  onClose,
  onChanged,
}: {
  row: WalletRow | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [history, setHistory] = useState<WalletTx[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [mode, setMode] = useState<"add" | "remove">("add");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);

  const userId = row?.user_id ?? null;

  const loadHistory = useCallback(async (id: string) => {
    setHistoryLoading(true);
    try {
      setHistory(await fetchWalletTransactions({ userId: id, limit: 300 }));
    } catch (e) {
      toast.error((e as Error).message);
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    setMode("add");
    setAmount("");
    setReason("");
    setNotify(true);
    setHistory([]);
    if (userId) void loadHistory(userId);
  }, [userId, loadHistory]);

  const parsed = Number.parseInt(amount, 10);
  const valid = Number.isFinite(parsed) && parsed > 0 && String(parsed) === amount.trim();
  const signed = valid ? (mode === "add" ? parsed : -parsed) : 0;
  const after = row ? row.balance + signed : 0;
  const tooLow = valid && after < 0;

  const submit = async () => {
    if (!row || !valid || tooLow) return;
    if (reason.trim().length < 3) {
      toast.error("Lütfen bir gerekçe yaz veya seç.");
      return;
    }
    setBusy(true);
    try {
      const res = await adjustWallet(row.user_id, signed, reason.trim());
      void logAdminAction("wallet_adjusted", "user", row.user_id, {
        title: displayName(row),
        amount: signed,
        reason: reason.trim(),
        balance_after: res.after,
      });
      if (notify) {
        await sendListingNotificationPush({
          userId: row.user_id,
          title:
            signed > 0 ? `Hesabına ${parsed} TakasPara eklendi` : "TakasPara bakiyen güncellendi",
          body:
            signed > 0
              ? `${reason.trim()}\nYeni bakiyen: ${formatTP(res.after)}`
              : `Bakiyenden ${parsed} TP düşüldü.\nNeden: ${reason.trim()}\nYeni bakiyen: ${formatTP(res.after)}`,
          type: "system",
        });
      }
      toast.success(
        `${displayName(row)}: ${formatTP(signed, true)} işlendi. Yeni bakiye ${formatTP(res.after)}.`,
      );
      setAmount("");
      setReason("");
      onChanged();
      void loadHistory(row.user_id);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const reasons = mode === "add" ? ADJUST_REASONS.add : ADJUST_REASONS.remove;

  return (
    <Sheet
      open={!!row}
      onClose={onClose}
      busy={busy}
      size="lg"
      title={
        row ? (
          <span className="flex items-center gap-3">
            <UserAvatar
              user={avatarOf(row)}
              className="size-10 shrink-0 rounded-full bg-shell object-cover ring-1 ring-line"
            />
            <span className="min-w-0">
              <span className="block truncate">{displayName(row)}</span>
              <span className="block truncate font-mono text-xs font-normal text-muted">
                {handleOf(row.username)}
              </span>
            </span>
          </span>
        ) : (
          ""
        )
      }
    >
      {row ? (
        <div className="space-y-6">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-line bg-shell/50 p-3">
              <p className="text-[11px] text-muted">Bakiye</p>
              <p className="text-lg font-semibold tabular-nums text-ink">{formatTP(row.balance)}</p>
            </div>
            <div className="rounded-xl border border-line p-3">
              <p className="text-[11px] text-muted">Satın aldığı</p>
              <p className="text-sm font-semibold tabular-nums text-ink">
                {formatTP(row.purchased_total)}
              </p>
              <p className="text-[11px] text-muted">{row.purchase_count} işlem</p>
            </div>
            <div className="rounded-xl border border-line p-3">
              <p className="text-[11px] text-muted">Son hareket</p>
              <p className="text-xs font-medium text-ink">{formatDateTime(row.last_activity_at)}</p>
            </div>
          </div>

          {!WALLET_ADJUST_ENABLED ? (
            <Callout tone="warn" icon={AlertTriangle}>
              Bakiye düzenleme geçici olarak kapalı. Paneldeki bakiye uygulamadakiyle uyuşmayabilir;
              aşağıdaki hareketler doğrudur.
            </Callout>
          ) : null}

          {/* BAKİYE DÜZENLE */}
          {WALLET_ADJUST_ENABLED ? (
            <div className="space-y-3 rounded-2xl border border-line p-4">
              <SectionLabel className="mb-0">Bakiye düzenle</SectionLabel>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMode("add");
                    setReason("");
                  }}
                  aria-pressed={mode === "add"}
                  className={cn(
                    "flex h-10 items-center justify-center gap-1.5 rounded-xl border text-sm font-medium",
                    mode === "add"
                      ? "border-forest bg-forest text-card"
                      : "border-line bg-card text-ink hover:bg-shell",
                  )}
                >
                  <Plus className="size-4" /> Ekle
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("remove");
                    setReason("");
                  }}
                  aria-pressed={mode === "remove"}
                  className={cn(
                    "flex h-10 items-center justify-center gap-1.5 rounded-xl border text-sm font-medium",
                    mode === "remove"
                      ? "border-bad bg-bad text-white"
                      : "border-line bg-card text-ink hover:bg-shell",
                  )}
                >
                  <Minus className="size-4" /> Düş
                </button>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="wallet-amount" className="block text-sm font-medium text-ink">
                  Miktar (TP) <span className="text-bad">*</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    id="wallet-amount"
                    inputMode="numeric"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 6))}
                    placeholder="0"
                    className="h-10 w-28 rounded-xl border border-line bg-card px-3 text-sm tabular-nums text-ink outline-none focus:border-forest focus:ring-2 focus:ring-forest/15"
                  />
                  {[10, 25, 50, 100].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setAmount(String(n))}
                      className="h-10 rounded-xl border border-line bg-card px-3 text-xs font-medium text-ink hover:bg-shell"
                    >
                      {n}
                    </button>
                  ))}
                </div>
                {valid ? (
                  <p className={cn("text-xs", tooLow ? "text-bad" : "text-muted")}>
                    {tooLow
                      ? `Bakiye yetersiz: en fazla ${formatTP(row.balance)} düşülebilir.`
                      : `Yeni bakiye: ${formatTP(after)}`}
                  </p>
                ) : null}
              </div>

              <div>
                <p className="mb-1.5 text-xs font-medium text-muted">Hazır gerekçeler</p>
                <div className="flex flex-wrap gap-1.5">
                  {reasons.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setReason(r)}
                      className={cn(
                        "rounded-lg border px-2.5 py-1.5 text-left text-xs",
                        reason === r
                          ? "border-forest bg-forest text-card"
                          : "border-line bg-card text-ink/80 hover:border-forest/40 hover:bg-shell",
                      )}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <TextAreaField
                id="wallet-reason"
                label="Gerekçe"
                required
                value={reason}
                onChange={setReason}
                rows={2}
                maxLength={300}
                hint="Kullanıcının cüzdan geçmişinde ve işlem kaydında görünür."
              />
              <label className="flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={notify}
                  onChange={(e) => setNotify(e.target.checked)}
                  className="size-4 accent-forest"
                />
                Kullanıcıya bildirim gönder
              </label>
              <Button
                variant={mode === "add" ? "primary" : "destructive"}
                size="md"
                className="w-full"
                disabled={!valid || tooLow || busy || reason.trim().length < 3}
                onClick={() => void submit()}
              >
                {busy
                  ? "İşleniyor…"
                  : valid
                    ? mode === "add"
                      ? `${parsed} TP ekle`
                      : `${parsed} TP düş`
                    : "Miktar gir"}
              </Button>
            </div>
          ) : null}

          {/* GEÇMİŞ */}
          <div>
            <SectionLabel>Cüzdan hareketleri</SectionLabel>
            {historyLoading ? (
              <p className="py-6 text-center text-xs text-muted">Yükleniyor…</p>
            ) : history.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">
                Henüz hareket yok.
              </p>
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {history.map((t) => (
                  <li key={t.id} className="flex items-start justify-between gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-ink">
                        <span className="min-w-0 break-words">{t.title || "İşlem"}</span>
                        {t.is_purchase ? <Badge tone="ok">Satın alım</Badge> : null}
                        {t.type === "admin_adjustment" ? <Badge tone="info">Yönetici</Badge> : null}
                      </p>
                      {t.description ? (
                        <p className="break-words text-xs text-muted whitespace-pre-wrap">
                          {t.description}
                        </p>
                      ) : null}
                      <p className="text-[11px] text-muted">{formatDateTime(t.created_at)}</p>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 text-sm font-semibold tabular-nums",
                        t.amount > 0 ? "text-forest" : t.amount < 0 ? "text-bad" : "text-muted",
                      )}
                    >
                      {formatTP(t.amount, true)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}
