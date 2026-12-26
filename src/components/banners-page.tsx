import {
  AlertTriangle,
  GripVertical,
  ImageIcon,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  type Banner,
  TARGET_TYPE_LABELS,
  deleteBanner,
  fetchAllBanners,
  saveBannerOrder,
  setBannerActive,
} from "@/lib/banners";
import { useAdminStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { AdminShell } from "./admin-shell";
import { BannerFormSheet } from "./banner-form-sheet";
import { BannerTargetIcon } from "./banner-target-icon";
import { Button } from "./ui/button";
import { Callout, EmptyState, FilterTabs } from "./ui/kit";
import { Sheet } from "./ui/sheet";

type Tab = "live" | "passive";

const SLIDE_MS = 6000;

/** Uygulamadaki sıra: önce sıra numarası, eşitse yeni eklenen önde */
const byOrder = (a: Banner, b: Banner) =>
  a.display_order - b.display_order || b.created_at.localeCompare(a.created_at);

const nameOf = (b: Banner) => b.title.trim() || "Başlıksız banner";

const addedOn = (b: Banner) =>
  new Date(b.created_at).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });

export function BannersPage() {
  const [banners, setBannersState] = useState<Banner[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("live");
  const [form, setForm] = useState<{ banner: Banner | null } | null>(null);
  const [toDelete, setToDelete] = useState<Banner | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Art arda yapılan işlemler hep son hâl üzerinden hesaplanır ve sırayla yazılır
  const current = useRef<Banner[]>([]);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const setBanners = useCallback((next: Banner[]) => {
    current.current = next;
    setBannersState(next);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      await queue.current;
      setBanners(await fetchAllBanners());
      setLoaded(true);
      setError(null);
    } catch (e) {
      setError((e as Error)?.message || "Bilinmeyen hata");
    } finally {
      setLoading(false);
    }
  }, [setBanners]);

  useEffect(() => {
    void load();
  }, [load]);

  const live = useMemo(() => banners.filter((b) => b.is_active).sort(byOrder), [banners]);
  const passive = useMemo(
    () => banners.filter((b) => !b.is_active).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [banners],
  );
  const nextOrder = live.reduce((max, b) => Math.max(max, b.display_order), 0) + 1;

  /** Ekranı hemen günceller, yazma başarısız olursa sunucudaki gerçek hâli geri yükler */
  const write = (next: Banner[], save: () => Promise<void>, onDone?: () => void) => {
    setBanners(next);
    queue.current = queue.current.then(save).then(onDone, (e) => {
      toast.error(`Kaydedilemedi: ${(e as Error)?.message || "Bilinmeyen hata"}`);
      // Kuyruk bittikten sonra yüklesin diye beklenmez
      void load();
    });
  };

  const setActive = (banner: Banner, active: boolean, order?: number) => {
    const all = current.current;
    const last = all.reduce((max, b) => (b.is_active ? Math.max(max, b.display_order) : max), 0) + 1;
    const display_order = order ?? (active ? last : banner.display_order);
    write(
      all.map((b) => (b.id === banner.id ? { ...b, is_active: active, display_order } : b)),
      () => setBannerActive(banner.id, active, display_order),
      () =>
        toast.success(active ? "Banner yayında." : "Banner yayından kaldırıldı.", {
          action:
            order === undefined
              ? { label: "Geri al", onClick: () => setActive(banner, !active, banner.display_order) }
              : undefined,
        }),
    );
  };

  const reorder = (ids: string[]) => {
    const position = new Map(ids.map((id, i) => [id, i + 1]));
    const changes = current.current
      .filter((b) => position.has(b.id) && position.get(b.id) !== b.display_order)
      .map((b) => ({ id: b.id, display_order: position.get(b.id)! }));
    if (changes.length === 0) return;
    write(
      current.current.map((b) => ({ ...b, display_order: position.get(b.id) ?? b.display_order })),
      () => saveBannerOrder(changes),
      () => toast.success("Sıra kaydedildi.", { id: "banner-order" }),
    );
  };

  const handleSaved = (saved: Banner) => {
    const all = current.current;
    const isNew = !all.some((b) => b.id === saved.id);
    setBanners(isNew ? [...all, saved] : all.map((b) => (b.id === saved.id ? saved : b)));
    setTab(saved.is_active ? "live" : "passive");
    setForm(null);
    toast.success(isNew ? (saved.is_active ? "Banner yayında." : "Banner pasif olarak kaydedildi.") : "Banner kaydedildi.");
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await queue.current;
      await deleteBanner(toDelete.id, toDelete.image_url);
      setBanners(current.current.filter((b) => b.id !== toDelete.id));
      toast.success("Banner silindi.");
      setToDelete(null);
    } catch (e) {
      toast.error(`Silinemedi: ${(e as Error)?.message || "Bilinmeyen hata"}`);
    } finally {
      setDeleting(false);
    }
  };

  const openNew = () => setForm({ banner: null });

  return (
    <AdminShell
      kicker="Uygulama ana sayfası"
      title="Bannerlar"
      actions={
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="md" onClick={() => void load()} disabled={loading} aria-label="Yenile">
            <RefreshCw className={cn("size-4", loading && "animate-spin")} />
          </Button>
          <Button variant="primary" size="md" onClick={openNew} disabled={!loaded}>
            <Plus className="size-4" /> Yeni banner
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {error ? (
          <Callout tone="bad" icon={AlertTriangle}>
            <p>Bannerlar yüklenemedi: {error}</p>
            <button type="button" onClick={() => void load()} className="mt-1 font-semibold underline underline-offset-2">
              Tekrar dene
            </button>
          </Callout>
        ) : null}

        {!loaded ? (
          loading ? (
            <ListSkeleton />
          ) : null
        ) : (
          <>
            <FilterTabs<Tab>
              ariaLabel="Banner durumu"
              value={tab}
              onChange={setTab}
              items={[
                { value: "live", label: "Yayında", count: live.length },
                { value: "passive", label: "Pasif", count: passive.length },
              ]}
            />

            {tab === "live" ? (
              live.length === 0 ? (
                <div className="rounded-2xl bg-card">
                  <EmptyState
                    icon={ImageIcon}
                    title="Uygulamada şu an banner yok"
                    hint={
                      passive.length > 0
                        ? "Pasif bannerlardan birini yayına alabilir ya da yeni bir tane ekleyebilirsin."
                        : "İlk bannerı eklediğinde uygulamanın ana sayfasında görünür."
                    }
                    action={
                      passive.length > 0 ? (
                        <Button variant="secondary" size="md" onClick={() => setTab("passive")}>
                          Pasif bannerlara bak
                        </Button>
                      ) : (
                        <Button variant="primary" size="md" onClick={openNew}>
                          Yeni banner
                        </Button>
                      )
                    }
                  />
                </div>
              ) : (
                <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
                  <AppPreview banners={live} />
                  <LiveList
                    banners={live}
                    onReorder={reorder}
                    onEdit={(banner) => setForm({ banner })}
                    onUnpublish={(b) => setActive(b, false)}
                    onDelete={setToDelete}
                  />
                </div>
              )
            ) : passive.length === 0 ? (
              <div className="rounded-2xl bg-card">
                <EmptyState
                  icon={ImageIcon}
                  title="Pasif banner yok"
                  hint="Yayından kaldırdığın bannerlar burada durur, istediğinde yeniden yayına alırsın."
                />
              </div>
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {passive.map((b) => (
                  <li key={b.id} className="flex flex-col rounded-2xl bg-card p-3">
                    <BannerImage banner={b} className="opacity-75" />
                    <div className="flex-1 px-1 pb-3 pt-3">
                      <BannerInfo banner={b} />
                      <p className="mt-1 text-xs text-muted">{addedOn(b)} tarihinde eklendi</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button variant="primary" size="md" className="flex-1" onClick={() => setActive(b, true)}>
                        Yayına al
                      </Button>
                      <IconAction label={`Düzenle: ${nameOf(b)}`} icon={Pencil} onClick={() => setForm({ banner: b })} />
                      <IconAction label={`Sil: ${nameOf(b)}`} icon={Trash2} danger onClick={() => setToDelete(b)} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {form ? (
        <BannerFormSheet
          key={form.banner?.id ?? "new"}
          banner={form.banner}
          nextOrder={nextOrder}
          onClose={() => setForm(null)}
          onSaved={handleSaved}
        />
      ) : null}

      <Sheet
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        busy={deleting}
        variant="center"
        title="Banner silinsin mi?"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {toDelete?.is_active ? (
              <Button
                variant="secondary"
                size="md"
                disabled={deleting}
                onClick={() => {
                  setActive(toDelete, false);
                  setToDelete(null);
                }}
              >
                Yalnızca yayından kaldır
              </Button>
            ) : (
              <Button variant="secondary" size="md" disabled={deleting} onClick={() => setToDelete(null)}>
                Vazgeç
              </Button>
            )}
            <Button variant="destructive" size="md" disabled={deleting} onClick={() => void confirmDelete()}>
              {deleting ? <Loader2 className="size-4 animate-spin" /> : null}
              Kalıcı olarak sil
            </Button>
          </div>
        }
      >
        {toDelete ? (
          <div className="space-y-3">
            <BannerImage banner={toDelete} />
            <p className="text-sm text-ink">
              {toDelete.is_active ? "Bu banner şu an yayında. " : ""}
              Silersen görseli de silinir ve geri getirilemez.
            </p>
          </div>
        ) : null}
      </Sheet>
    </AdminShell>
  );
}

/* ------------------------------------------------------------------ */
/* Yayındakiler: tutamaçla sürüklenerek ya da ok tuşlarıyla sıralanır   */
/* ------------------------------------------------------------------ */

interface DragState {
  id: string;
  from: number;
  to: number;
  dy: number;
}

function LiveList({
  banners,
  onReorder,
  onEdit,
  onUnpublish,
  onDelete,
}: {
  banners: Banner[];
  onReorder: (ids: string[]) => void;
  onEdit: (b: Banner) => void;
  onUnpublish: (b: Banner) => void;
  onDelete: (b: Banner) => void;
}) {
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [shift, setShift] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= banners.length) return;
    const ids = banners.map((b) => b.id);
    const [id] = ids.splice(from, 1);
    ids.splice(to, 0, id);
    onReorder(ids);
    setAnnouncement(`${nameOf(banners[from])} ${to + 1}. sıraya taşındı.`);
  };

  const startDrag = (e: React.PointerEvent, from: number) => {
    if (e.button !== 0 || !list.current || banners.length < 2 || stopDrag.current) return;
    e.preventDefault();
    const pointerId = e.pointerId;
    const startY = e.clientY + window.scrollY;
    const rows = Array.from(list.current.children).map((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, height: r.height };
    });
    const own = rows[from];
    const gap = rows[1].top - rows[0].top - rows[0].height;
    let to = from;
    setShift(own.height + gap);
    setDrag({ id: banners[from].id, from, to, dy: 0 });

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dy = ev.clientY + window.scrollY - startY;
      // Bir satırın ortasını geçince onun yerine geçer
      to = from;
      rows.forEach((r, i) => {
        const middle = r.top + r.height / 2;
        if (i > from && own.top + own.height + dy > middle) to = i;
        if (i < from && own.top + dy < middle) to = Math.min(to, i);
      });
      setDrag({ id: banners[from].id, from, to, dy });
    };
    const finish = (commit: boolean) => {
      stopDrag.current?.();
      setDrag(null);
      if (commit) move(from, to);
    };
    const onUp = (ev: PointerEvent) => ev.pointerId === pointerId && finish(true);
    const onCancel = (ev: PointerEvent) => ev.pointerId === pointerId && finish(false);
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && finish(false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    stopDrag.current = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      stopDrag.current = null;
    };
  };

  const moveByKey = (e: React.KeyboardEvent, from: number) => {
    const step = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (!step || drag) return;
    e.preventDefault();
    const id = banners[from].id;
    move(from, from + step);
    // Satır yer değiştirince odak tutamaçta kalsın
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-handle="${id}"]`)?.focus());
  };

  const offset = (i: number) => {
    if (!drag) return undefined;
    if (i === drag.from) return `translateY(${drag.dy}px)`;
    if (i > drag.from && i <= drag.to) return `translateY(${-shift}px)`;
    if (i < drag.from && i >= drag.to) return `translateY(${shift}px)`;
    return undefined;
  };

  return (
    <div className="min-w-0 lg:order-first">
      {banners.length > 1 ? (
        <p className="mb-3 text-xs text-muted">Sırayı değiştirmek için soldaki tutamaçtan sürükle.</p>
      ) : null}
      <ol ref={list} className={cn("space-y-3", drag && "select-none")}>
        {banners.map((b, i) => {
          const dragging = drag?.id === b.id;
          return (
            <li
              key={b.id}
              style={{ transform: offset(i) }}
              className={cn(
                "relative flex gap-2 rounded-2xl bg-card p-3 pl-1.5",
                drag && !dragging && "transition-transform duration-200",
                dragging && "z-10 shadow-xl shadow-black/15",
              )}
            >
              <button
                type="button"
                data-handle={b.id}
                disabled={banners.length < 2}
                onPointerDown={(e) => startDrag(e, i)}
                onKeyDown={(e) => moveByKey(e, i)}
                aria-label={`${nameOf(b)}, ${i + 1}. sırada. Yerini yukarı ve aşağı ok tuşlarıyla değiştir`}
                className={cn(
                  "flex w-9 shrink-0 touch-none flex-col items-center justify-center gap-1 rounded-xl text-muted outline-none focus-visible:ring-2 focus-visible:ring-forest",
                  banners.length > 1 && "hover:bg-shell hover:text-ink",
                  banners.length > 1 && (dragging ? "!cursor-grabbing" : "!cursor-grab"),
                )}
              >
                <span className="text-sm font-semibold tabular-nums text-ink">{i + 1}</span>
                {banners.length > 1 ? <GripVertical className="size-4" /> : null}
              </button>
              <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:gap-4">
                <BannerImage banner={b} className="sm:w-72 sm:shrink-0 sm:self-center" />
                <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                  <BannerInfo banner={b} />
                  <div className="flex items-center gap-1">
                    <Button variant="secondary" size="sm" className="mr-auto" onClick={() => onUnpublish(b)}>
                      Yayından kaldır
                    </Button>
                    <IconAction label={`Düzenle: ${nameOf(b)}`} icon={Pencil} onClick={() => onEdit(b)} />
                    <IconAction label={`Sil: ${nameOf(b)}`} icon={Trash2} danger onClick={() => onDelete(b)} />
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Uygulama önizlemesi: gerçek sırayla ve aynı hızda döner              */
/* ------------------------------------------------------------------ */

function AppPreview({ banners }: { banners: Banner[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const count = banners.length;
  const shown = Math.min(index, count - 1);

  useEffect(() => {
    if (paused || count < 2) return;
    const t = setTimeout(() => setIndex((shown + 1) % count), SLIDE_MS);
    return () => clearTimeout(t);
  }, [paused, count, shown]);

  return (
    <section aria-label="Uygulamadaki görünüm" className="min-w-0 rounded-2xl bg-card p-4 lg:sticky lg:top-6">
      <div className="mb-3 flex h-8 items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">Uygulamadaki görünüm</h2>
        {count > 1 ? (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? "Önizlemeyi oynat" : "Önizlemeyi durdur"}
            className="grid size-8 place-items-center rounded-lg text-muted hover:bg-shell hover:text-ink"
          >
            {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
          </button>
        ) : null}
      </div>
      <div className="overflow-hidden rounded-xl bg-shell">
        <div
          className="flex transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${shown * 100}%)` }}
        >
          {banners.map((b, i) => (
            <img
              key={b.id}
              src={b.image_url}
              alt={nameOf(b)}
              aria-hidden={i !== shown}
              draggable={false}
              className="aspect-[3/1] w-full shrink-0 object-cover"
            />
          ))}
        </div>
      </div>
      {count > 1 ? (
        <div className="mt-1 flex justify-center">
          {banners.map((b, i) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`${i + 1}. bannerı göster`}
              aria-current={i === shown}
              className="grid h-7 min-w-6 place-items-center"
            >
              <span
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  i === shown ? "w-5 bg-forest" : "w-1.5 bg-muted/40",
                )}
              />
            </button>
          ))}
        </div>
      ) : null}
      <p className="mt-2 text-xs text-muted">
        {count > 1 ? "Bannerlar 6 saniyede bir, bu sırayla değişir." : "Tek banner olduğu için sabit durur."}
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Ortak parçalar                                                      */
/* ------------------------------------------------------------------ */

function BannerImage({ banner, className }: { banner: Banner; className?: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const box = cn("aspect-[3/1] w-full rounded-xl bg-shell", className);
  if (failedUrl === banner.image_url) {
    return (
      <div className={cn(box, "grid place-items-center text-xs text-muted")}>
        <span>Görsel açılamadı</span>
      </div>
    );
  }
  return (
    <img
      src={banner.image_url}
      alt={nameOf(banner)}
      loading="lazy"
      draggable={false}
      onError={() => setFailedUrl(banner.image_url)}
      className={cn(box, "object-cover")}
    />
  );
}

function BannerInfo({ banner }: { banner: Banner }) {
  const listing = useAdminStore((s) =>
    banner.target_type === "listing_detail" ? s.listings.find((l) => l.id === banner.target_value) : undefined,
  );
  const target = TARGET_TYPE_LABELS[banner.target_type] ?? TARGET_TYPE_LABELS.none;
  const detail = listing?.title ?? banner.target_value;
  return (
    <div className="min-w-0">
      <p className={cn("truncate text-sm font-semibold", banner.title.trim() ? "text-ink" : "text-muted")}>
        {nameOf(banner)}
      </p>
      <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
        <BannerTargetIcon type={banner.target_type} className="size-3.5 shrink-0" />
        <span className="truncate" title={detail ?? undefined}>
          {target.requiresValue && detail ? detail.replace(/^https?:\/\//, "") : target.label}
        </span>
      </p>
    </div>
  );
}

function IconAction({
  label,
  icon: Icon,
  onClick,
  danger,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={danger ? "Sil" : "Düzenle"}
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-xl text-muted outline-none transition-colors focus-visible:ring-2 focus-visible:ring-forest",
        danger ? "hover:bg-bad-soft hover:text-bad" : "hover:bg-shell hover:text-ink",
      )}
    >
      <Icon className="size-4" />
    </button>
  );
}

function ListSkeleton() {
  return (
    <div role="status" aria-label="Bannerlar yükleniyor" className="space-y-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex animate-pulse gap-4 rounded-2xl bg-card p-3">
          <div className="aspect-[3/1] w-full rounded-xl bg-shell sm:w-72" />
          <div className="hidden flex-1 space-y-2 py-1 sm:block">
            <div className="h-4 w-40 rounded bg-shell" />
            <div className="h-3 w-28 rounded bg-shell" />
          </div>
        </div>
      ))}
    </div>
  );
}
