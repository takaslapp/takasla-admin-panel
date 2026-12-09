import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ExternalLink,
  FileText,
  ImageOff,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Star,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  BLOG_SETUP_MISSING,
  blogUrl,
  deleteBlogPost,
  fetchBlogPosts,
  formatDate,
  publicState,
  type BlogPostSummary,
  type PublicState,
  imageSrc,
} from "@/lib/blog";
import { AdminShell } from "../admin-shell";
import { Button } from "../ui/button";
import { Badge, Callout, EmptyState, FilterTabs, SearchField } from "../ui/kit";
import { Sheet } from "../ui/sheet";

type Filter = "all" | PublicState;

const STATE_BADGE: Record<PublicState, React.ReactNode> = {
  live: (
    <Badge tone="ok" dot>
      Yayında
    </Badge>
  ),
  scheduled: (
    <Badge tone="info" dot>
      Planlandı
    </Badge>
  ),
  draft: (
    <Badge tone="mute" dot>
      Taslak
    </Badge>
  ),
};

export function BlogListPage() {
  const [posts, setPosts] = useState<BlogPostSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [toDelete, setToDelete] = useState<BlogPostSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPosts(await fetchBlogPosts());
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

  const counts = useMemo(() => {
    const c = { all: posts.length, live: 0, scheduled: 0, draft: 0 };
    for (const p of posts) c[publicState(p)]++;
    return c;
  }, [posts]);

  const visible = useMemo(() => {
    const query = q.trim().toLocaleLowerCase("tr");
    return posts.filter(
      (p) =>
        (filter === "all" || publicState(p) === filter) &&
        (!query || `${p.title} ${p.excerpt} ${p.category} ${p.slug}`.toLocaleLowerCase("tr").includes(query)),
    );
  }, [posts, filter, q]);

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deleteBlogPost(toDelete);
      setPosts((ps) => ps.filter((p) => p.id !== toDelete.id));
      toast.success("Yazı silindi.");
      setToDelete(null);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AdminShell
      kicker="İçerik"
      title="Blog"
      actions={
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="md" onClick={() => void load()} disabled={loading} aria-label="Yenile">
            <RefreshCw className={loading ? "size-4 animate-spin" : "size-4"} />
          </Button>
          <Button asChild variant="primary" size="md">
            <Link to="/blog/yeni">
              <Plus className="size-4" /> Yeni yazı
            </Link>
          </Button>
        </div>
      }
    >
      {error ? (
        <Callout tone={error === BLOG_SETUP_MISSING ? "warn" : "bad"} icon={AlertTriangle}>
          {error}
        </Callout>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "Yayında", value: counts.live },
              { label: "Planlandı", value: counts.scheduled },
              { label: "Taslak", value: counts.draft },
            ].map((s) => (
              <div key={s.label} className="rounded-2xl border border-line bg-card p-4">
                <p className="text-xs text-muted">{s.label}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{loading ? "—" : s.value}</p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-line bg-card p-3 sm:p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <FilterTabs
                ariaLabel="Yazı durumu"
                value={filter}
                onChange={setFilter}
                items={[
                  { value: "all", label: "Tümü", count: counts.all },
                  { value: "live", label: "Yayında", count: counts.live },
                  { value: "scheduled", label: "Planlandı", count: counts.scheduled },
                  { value: "draft", label: "Taslak", count: counts.draft },
                ]}
              />
              <SearchField value={q} onChange={setQ} placeholder="Başlık, kategori veya adres ara" className="sm:w-72" />
            </div>

            {loading ? (
              <div className="grid place-items-center py-16 text-muted">
                <Loader2 className="size-6 animate-spin" />
              </div>
            ) : visible.length === 0 ? (
              <EmptyState
                icon={FileText}
                title={posts.length ? "Bu filtrede yazı yok" : "Henüz blog yazısı yok"}
                hint={posts.length ? "Farklı bir filtre veya arama deneyin." : "İlk yazınızı oluşturun; kapak görseli otomatik WebP'ye çevrilir."}
                action={
                  posts.length ? null : (
                    <Button asChild variant="primary" size="md">
                      <Link to="/blog/yeni">
                        <Plus className="size-4" /> Yeni yazı
                      </Link>
                    </Button>
                  )
                }
              />
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {visible.map((p) => {
                  const st = publicState(p);
                  return (
                    <li key={p.id} className="flex items-center gap-3 py-3 sm:gap-4">
                      <Link
                        to="/blog/$id"
                        params={{ id: p.id }}
                        className="relative aspect-[16/9] w-24 shrink-0 overflow-hidden rounded-lg bg-shell sm:w-36"
                      >
                        {p.cover_url ? (
                          <img src={imageSrc(p.cover_url)} alt="" loading="lazy" className="size-full object-cover" />
                        ) : (
                          <span className="grid size-full place-items-center text-muted">
                            <ImageOff className="size-5" />
                          </span>
                        )}
                      </Link>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {STATE_BADGE[st]}
                          <Badge>{p.category}</Badge>
                          {p.featured ? (
                            <Badge tone="warn">
                              <Star className="size-3" /> Öne çıkan
                            </Badge>
                          ) : null}
                        </div>
                        <Link
                          to="/blog/$id"
                          params={{ id: p.id }}
                          className="mt-1 line-clamp-2 text-sm font-semibold text-ink hover:underline sm:text-base"
                        >
                          {p.title || "Adsız taslak"}
                        </Link>
                        <p className="mt-0.5 text-xs text-muted">
                          {st === "draft"
                            ? `Son düzenleme ${formatDate(p.updated_at, true)}`
                            : st === "scheduled"
                              ? `${formatDate(p.published_at, true)} tarihinde yayınlanacak`
                              : `${formatDate(p.published_at)} yayınlandı`}
                          {p.reading_minutes ? ` · ${p.reading_minutes} dk okuma` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {st === "live" ? (
                          <a
                            href={blogUrl(p.slug)}
                            target="_blank"
                            rel="noreferrer"
                            aria-label="Sitede gör"
                            title="Sitede gör"
                            className="grid size-9 place-items-center rounded-lg text-muted hover:bg-shell hover:text-ink"
                          >
                            <ExternalLink className="size-4" />
                          </a>
                        ) : null}
                        <Link
                          to="/blog/$id"
                          params={{ id: p.id }}
                          aria-label="Düzenle"
                          title="Düzenle"
                          className="grid size-9 place-items-center rounded-lg text-muted hover:bg-shell hover:text-ink"
                        >
                          <Pencil className="size-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => setToDelete(p)}
                          aria-label="Sil"
                          title="Sil"
                          className="grid size-9 place-items-center rounded-lg text-muted hover:bg-bad-soft hover:text-bad"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      <Sheet
        open={Boolean(toDelete)}
        onClose={() => setToDelete(null)}
        title="Yazıyı sil"
        variant="center"
        size="sm"
        busy={deleting}
      >
        {toDelete ? (
          <div className="space-y-4">
            <p className="text-sm text-ink">
              <b>{toDelete.title || "Adsız taslak"}</b> kalıcı olarak silinecek. Bu işlem geri alınamaz.
            </p>
            {publicState(toDelete) === "live" ? (
              <Callout tone="warn" icon={AlertTriangle}>
                Yazı şu an yayında. Silinirse takaslapp.com/blog/{toDelete.slug} adresi açılmaz ve Google'dan düşer.
                Geçici olarak gizlemek istiyorsanız yazıyı açıp "Yayından kaldır" deyin.
              </Callout>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setToDelete(null)} disabled={deleting}>
                Vazgeç
              </Button>
              <Button variant="destructive" onClick={() => void confirmDelete()} disabled={deleting}>
                {deleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                Kalıcı olarak sil
              </Button>
            </div>
          </div>
        ) : null}
      </Sheet>
    </AdminShell>
  );
}
