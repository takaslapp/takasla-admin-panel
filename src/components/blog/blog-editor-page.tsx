import { Link, useNavigate } from "@tanstack/react-router";
import type { Editor, JSONContent } from "@tiptap/react";
import {
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  Circle,
  ExternalLink,
  Eye,
  History,
  Loader2,
  Lock,
  Pencil,
  Save,
  Send,
  Star,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  BLOG_CATEGORIES,
  EMPTY_DOC,
  blogUrl,
  contentChecks,
  docText,
  fetchBlogPost,
  formatDate,
  isValidSlug,
  publicState,
  readingMinutes,
  saveBlogPost,
  slugify,
  wordCount,
  type BlogPost,
  type BlogPostInput,
  type BlogStatus,
} from "@/lib/blog";
import { cn } from "@/lib/utils";
import { AdminShell } from "../admin-shell";
import { Button } from "../ui/button";
import { Badge, Callout, SelectField } from "../ui/kit";
import { CoverUpload } from "./cover-upload";
import { RichEditor } from "./rich-editor";

/* ------------------------------------------------------------------ */
/* Form durumu                                                          */
/* ------------------------------------------------------------------ */

interface FormState {
  title: string;
  slug: string;
  slugAuto: boolean;
  excerpt: string;
  coverUrl: string | null;
  coverAlt: string;
  category: string;
  tags: string[];
  content: JSONContent;
  status: BlogStatus;
  /** datetime-local biçiminde ("2026-12-09T14:30") */
  publishedAt: string;
  featured: boolean;
  seoTitle: string;
  seoDescription: string;
}

const EMPTY_FORM: FormState = {
  title: "",
  slug: "",
  slugAuto: true,
  excerpt: "",
  coverUrl: null,
  coverAlt: "",
  category: "Rehber",
  tags: [],
  content: EMPTY_DOC,
  status: "draft",
  publishedAt: "",
  featured: false,
  seoTitle: "",
  seoDescription: "",
};

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const fromLocalInput = (v: string): string | null => (v ? new Date(v).toISOString() : null);

function formFromPost(p: BlogPost): FormState {
  return {
    title: p.title,
    slug: p.slug,
    slugAuto: false,
    excerpt: p.excerpt,
    coverUrl: p.cover_url,
    coverAlt: p.cover_alt ?? "",
    category: p.category,
    tags: p.tags ?? [],
    content: p.content?.type === "doc" ? p.content : EMPTY_DOC,
    status: p.status,
    publishedAt: toLocalInput(p.published_at),
    featured: p.featured,
    seoTitle: p.seo_title ?? "",
    seoDescription: p.seo_description ?? "",
  };
}

function toInput(f: FormState, status: BlogStatus, publishedAtIso: string | null): BlogPostInput {
  const words = wordCount(docText(f.content));
  return {
    slug: f.slug,
    title: f.title.trim(),
    excerpt: f.excerpt.trim(),
    cover_url: f.coverUrl,
    cover_alt: f.coverAlt.trim() || null,
    category: f.category,
    tags: f.tags,
    content: f.content,
    status,
    featured: f.featured,
    published_at: publishedAtIso,
    seo_title: f.seoTitle.trim() || null,
    seo_description: f.seoDescription.trim() || null,
    reading_minutes: readingMinutes(words),
    author_slug: "recep-aydogan",
  };
}

const snapshot = (f: FormState) => JSON.stringify({ ...f, slugAuto: undefined });
const draftKey = (id?: string) => `takasla-blog-draft:${id ?? "yeni"}`;

/* ------------------------------------------------------------------ */
/* Küçük bileşenler                                                     */
/* ------------------------------------------------------------------ */

function Card({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Counter({ value, min, max }: { value: number; min: number; max: number }) {
  const tone = value === 0 ? "text-muted" : value < min || value > max ? "text-warn" : "text-forest";
  return (
    <span className={cn("text-[11px] tabular-nums", tone)}>
      {value}/{max}
    </span>
  );
}

const inputCls =
  "h-10 w-full rounded-xl border border-line bg-card px-3 text-sm text-ink outline-none placeholder:text-muted/70 focus:border-forest focus:ring-2 focus:ring-forest/15";

function TagInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const t = raw.trim().replace(/^#/, "");
    if (!t || value.some((v) => v.toLocaleLowerCase("tr") === t.toLocaleLowerCase("tr")) || value.length >= 10) return;
    onChange([...value, t.slice(0, 40)]);
  };
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-xl border border-line bg-card px-2 py-1.5 focus-within:border-forest focus-within:ring-2 focus-within:ring-forest/15">
      {value.map((t) => (
        <span key={t} className="inline-flex items-center gap-1 rounded-lg bg-shell px-2 py-1 text-xs font-medium text-ink">
          {t}
          <button
            type="button"
            onClick={() => onChange(value.filter((x) => x !== t))}
            aria-label={`${t} etiketini kaldır`}
            className="text-muted hover:text-bad"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add(draft);
            setDraft("");
          } else if (e.key === "Backspace" && !draft && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => {
          add(draft);
          setDraft("");
        }}
        placeholder={value.length ? "" : "Etiket yazıp Enter'a basın"}
        aria-label="Etiket ekle"
        className="h-7 min-w-[8rem] flex-1 bg-transparent text-sm outline-none placeholder:text-muted/70"
      />
    </div>
  );
}

function GooglePreview({ title, description, slug }: { title: string; description: string; slug: string }) {
  const t = title || "Yazı başlığı";
  const d = description || "Yazının kısa özeti burada görünecek.";
  return (
    <div className="rounded-xl border border-line bg-white p-3 font-[arial,sans-serif] dark:bg-[#202124]">
      <div className="flex items-center gap-2">
        <img src="/logo-takasla-clean.png" alt="" className="size-6 rounded-full border border-line bg-bg object-contain p-0.5" />
        <div className="min-w-0 leading-tight">
          <p className="text-[13px] text-[#202124] dark:text-[#dadce0]">Takasla</p>
          <p className="truncate text-[12px] text-[#4d5156] dark:text-[#bdc1c6]">takaslapp.com › blog › {slug || "yazi-adresi"}</p>
        </div>
      </div>
      <p className="mt-1.5 line-clamp-2 text-[18px] leading-snug text-[#1a0dab] dark:text-[#8ab4f8]">
        {t.length > 60 ? `${t.slice(0, 58)}…` : t}
      </p>
      <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-[#4d5156] dark:text-[#bdc1c6]">
        {d.length > 160 ? `${d.slice(0, 157)}…` : d}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sayfa                                                                */
/* ------------------------------------------------------------------ */

export function BlogEditorPage({ id }: { id?: string }) {
  const navigate = useNavigate();
  const [post, setPost] = useState<BlogPost | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [savedSnap, setSavedSnap] = useState(snapshot(EMPTY_FORM));
  const [loading, setLoading] = useState(Boolean(id));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState<null | "draft" | "publish">(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [localDraft, setLocalDraft] = useState<{ form: FormState; savedAt: string } | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [slugEditing, setSlugEditing] = useState(false);
  const editorRef = useRef<Editor | null>(null);

  const dirty = snapshot(form) !== savedSnap;
  const set = useCallback(<K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v })), []);

  /* Yükleme */
  useEffect(() => {
    let cancelled = false;
    const readLocal = (serverUpdatedAt?: string) => {
      try {
        const raw = localStorage.getItem(draftKey(id));
        if (!raw) return;
        const parsed = JSON.parse(raw) as { form: FormState; savedAt: string };
        if (!serverUpdatedAt || new Date(parsed.savedAt) > new Date(serverUpdatedAt)) setLocalDraft(parsed);
      } catch {
        /* bozuk kayıt */
      }
    };
    if (!id) {
      readLocal();
      return;
    }
    setLoading(true);
    fetchBlogPost(id)
      .then((p) => {
        if (cancelled) return;
        const f = formFromPost(p);
        setPost(p);
        setForm(f);
        setSavedSnap(snapshot(f));
        setLastSavedAt(p.updated_at);
        setEditorKey((k) => k + 1);
        readLocal(p.updated_at);
      })
      .catch((e) => !cancelled && setLoadError((e as Error).message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [id]);

  /* Yerel otomatik yedek (tarayıcı kapanırsa yazı kaybolmasın) */
  useEffect(() => {
    if (!dirty || loading) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(draftKey(id), JSON.stringify({ form, savedAt: new Date().toISOString() }));
      } catch {
        /* depolama dolu */
      }
    }, 1200);
    return () => clearTimeout(t);
  }, [form, dirty, id, loading]);

  /* Kaydedilmemiş değişiklik uyarısı */
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  /* Başlıktan otomatik adres */
  const onTitle = (v: string) =>
    setForm((f) => ({ ...f, title: v, slug: f.slugAuto ? slugify(v) : f.slug }));

  const words = useMemo(() => wordCount(docText(form.content)), [form.content]);
  const checks = useMemo(
    () =>
      contentChecks({
        title: form.title,
        excerpt: form.excerpt,
        coverUrl: form.coverUrl,
        coverAlt: form.coverAlt,
        content: form.content,
        seoTitle: form.seoTitle,
        seoDescription: form.seoDescription,
      }),
    [form],
  );
  const score = checks.filter((c) => c.ok).length;

  const state = post ? publicState(post) : "draft";
  const liveSlugLocked = Boolean(post && publicState(post) === "live");
  const scheduledInFuture = form.publishedAt && new Date(form.publishedAt).getTime() > Date.now() + 60_000;

  /* Kaydet */
  const save = useCallback(
    async (mode: "draft" | "publish" | "keep") => {
      const status: BlogStatus = mode === "keep" ? form.status : mode === "draft" ? "draft" : "published";
      const errors: string[] = [];
      if (form.title.trim().length < 5) errors.push("Başlık en az 5 karakter olmalı.");
      if (!isValidSlug(form.slug)) errors.push("Adres (URL) geçersiz: küçük harf, rakam ve tire kullanın.");
      if (status === "published") {
        if (form.excerpt.trim().length < 50) errors.push("Yayınlamak için en az 50 karakterlik bir özet yazın.");
        if (!form.coverUrl) errors.push("Yayınlamak için kapak görseli ekleyin.");
        if (words < 80) errors.push("Yayınlamak için içerik çok kısa (en az 80 kelime).");
      }
      if (errors.length) {
        toast.error(errors[0], { description: errors.length > 1 ? errors.slice(1).join(" ") : undefined });
        return;
      }

      let publishedAtIso = fromLocalInput(form.publishedAt);
      if (status === "published" && !publishedAtIso) publishedAtIso = new Date().toISOString();

      setSaving(mode === "draft" ? "draft" : "publish");
      try {
        const saved = await saveBlogPost(toInput(form, status, publishedAtIso), post?.id, post);
        const f = formFromPost(saved);
        setPost(saved);
        setForm((cur) => ({ ...f, content: cur.content }));
        setSavedSnap(snapshot({ ...f, content: form.content }));
        setLastSavedAt(saved.updated_at);
        setLocalDraft(null);
        try {
          localStorage.removeItem(draftKey(id));
          localStorage.removeItem(draftKey(saved.id));
        } catch {
          /* yok say */
        }
        const st = publicState(saved);
        toast.success(
          st === "live"
            ? post && publicState(post) === "live"
              ? "Yazı güncellendi. Sitede 1 dakika içinde görünür."
              : "Yazı yayınlandı! Sitede 1 dakika içinde görünür."
            : st === "scheduled"
              ? `Yazı ${formatDate(saved.published_at, true)} tarihinde yayınlanacak.`
              : "Taslak kaydedildi.",
        );
        if (!id) void navigate({ to: "/blog/$id", params: { id: saved.id }, replace: true });
      } catch (e) {
        toast.error((e as Error).message);
      } finally {
        setSaving(null);
      }
    },
    [form, post, id, words, navigate],
  );

  /* Ctrl+S */
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!saving) void save("keep");
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [save, saving]);

  const restoreLocal = () => {
    if (!localDraft) return;
    setForm(localDraft.form);
    editorRef.current?.commands.setContent(localDraft.form.content);
    setLocalDraft(null);
    toast.success("Kaydedilmemiş değişiklikler geri yüklendi. Kaydetmeyi unutmayın.");
  };
  const discardLocal = () => {
    try {
      localStorage.removeItem(draftKey(id));
    } catch {
      /* yok say */
    }
    setLocalDraft(null);
  };

  const onReady = useCallback((ed: Editor) => {
    editorRef.current = ed;
  }, []);

  if (loading) {
    return (
      <AdminShell kicker="Blog" title="Yazı yükleniyor…">
        <div className="grid min-h-[50vh] place-items-center text-muted">
          <Loader2 className="size-6 animate-spin" />
        </div>
      </AdminShell>
    );
  }

  if (loadError) {
    return (
      <AdminShell kicker="Blog" title="Yazı açılamadı">
        <Callout tone="bad">{loadError}</Callout>
        <Button asChild variant="secondary" className="mt-4">
          <Link to="/blog">
            <ArrowLeft className="size-4" /> Yazılara dön
          </Link>
        </Button>
      </AdminShell>
    );
  }

  const publishLabel =
    state === "live" ? "Güncelle" : scheduledInFuture ? "Yayını planla" : "Yayınla";

  const statusBadge =
    state === "live" ? (
      <Badge tone="ok" dot>
        Yayında
      </Badge>
    ) : state === "scheduled" ? (
      <Badge tone="info" dot>
        Planlandı
      </Badge>
    ) : (
      <Badge tone="mute" dot>
        Taslak
      </Badge>
    );

  return (
    <AdminShell
      kicker="Blog"
      title={id ? "Yazıyı düzenle" : "Yeni yazı"}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="secondary" size="md">
            <Link to="/blog">
              <ArrowLeft className="size-4" /> Yazılar
            </Link>
          </Button>
          {state === "live" && post ? (
            <Button asChild variant="secondary" size="md">
              <a href={blogUrl(post.slug)} target="_blank" rel="noreferrer">
                <Eye className="size-4" /> Sitede gör
              </a>
            </Button>
          ) : null}
        </div>
      }
    >
      {localDraft ? (
        <div className="mb-4">
          <Callout tone="warn" icon={History}>
            <p>
              Bu yazı için <b>{formatDate(localDraft.savedAt, true)}</b> tarihinde kaydedilmemiş değişiklikler bulundu
              (tarayıcı kapanmış olabilir).
            </p>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={restoreLocal} className="rounded-lg bg-warn px-3 py-1.5 text-xs font-semibold text-on-warn">
                Geri yükle
              </button>
              <button type="button" onClick={discardLocal} className="rounded-lg border border-warn/30 px-3 py-1.5 text-xs font-semibold">
                Yok say
              </button>
            </div>
          </Callout>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {/* ANA SÜTUN */}
        <div className="min-w-0 space-y-4">
          <CoverUpload
            url={form.coverUrl}
            alt={form.coverAlt}
            onChange={(u) => set("coverUrl", u)}
            onAltChange={(a) => set("coverAlt", a)}
          />

          <div className="rounded-2xl border border-line bg-card p-4 sm:px-8 sm:py-6">
            <textarea
              value={form.title}
              onChange={(e) => onTitle(e.target.value.replace(/\n/g, " "))}
              placeholder="Yazı başlığı"
              aria-label="Yazı başlığı"
              rows={1}
              maxLength={120}
              className="field-sizing-content w-full resize-none overflow-hidden bg-transparent text-[1.6rem] font-bold leading-tight text-ink outline-none placeholder:text-muted/50 dark:placeholder:text-muted/70 sm:text-[2rem]"
            />
            <div className="mt-3 border-t border-line pt-3">
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="blog-excerpt" className="text-xs font-semibold text-muted">
                  Kısa özet <span className="font-normal">(başlığın altında ve kartlarda görünür)</span>
                </label>
                <Counter value={form.excerpt.trim().length} min={110} max={260} />
              </div>
              <textarea
                id="blog-excerpt"
                value={form.excerpt}
                onChange={(e) => set("excerpt", e.target.value.replace(/\n/g, " "))}
                maxLength={260}
                rows={2}
                placeholder="Okuyucuya bu yazıda ne öğreneceğini 1-2 cümleyle anlatın."
                className="field-sizing-content w-full resize-none overflow-hidden bg-transparent text-base leading-relaxed text-ink/80 outline-none placeholder:text-muted/50 dark:placeholder:text-muted/70"
              />
            </div>
          </div>

          <RichEditor
            key={editorKey}
            initialContent={form.content}
            onChange={(doc) => set("content", doc)}
            onReady={onReady}
          />
        </div>

        {/* YAN SÜTUN */}
        <aside className="space-y-4 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:self-start lg:overflow-y-auto lg:pb-4">
          <Card title="Yayın" action={statusBadge}>
            <div className="space-y-3">
              <label className="block text-xs font-medium text-ink">
                Yayın tarihi
                <span className="relative mt-1 block">
                  <CalendarClock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                  <input
                    type="datetime-local"
                    value={form.publishedAt}
                    onChange={(e) => set("publishedAt", e.target.value)}
                    className={cn(inputCls, "pl-9")}
                  />
                </span>
                <span className="mt-1 block font-normal text-muted">
                  {form.publishedAt
                    ? scheduledInFuture
                      ? "İleri bir tarih: yazı o saatte otomatik yayına girer."
                      : "Boş bırakırsanız yayınladığınız an kullanılır."
                    : "Boş bırakırsanız yayınladığınız an kullanılır."}
                </span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-line px-3 py-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={form.featured}
                  onChange={(e) => set("featured", e.target.checked)}
                  className="size-4 accent-[var(--color-forest)]"
                />
                <Star className="size-4 text-warn" />
                <span>Öne çıkan yazı</span>
              </label>

              <div className="grid gap-2">
                <Button variant="primary" onClick={() => void save("publish")} disabled={Boolean(saving)}>
                  {saving === "publish" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  {publishLabel}
                </Button>
                <Button variant="secondary" onClick={() => void save("draft")} disabled={Boolean(saving)}>
                  {saving === "draft" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                  {state === "draft" ? "Taslak olarak kaydet" : "Yayından kaldır (taslağa al)"}
                </Button>
              </div>

              <p className="flex items-center gap-1.5 text-xs text-muted">
                {dirty ? (
                  <>
                    <Circle className="size-2.5 fill-warn text-warn" /> Kaydedilmemiş değişiklikler · Ctrl+S
                  </>
                ) : lastSavedAt ? (
                  <>
                    <Check className="size-3.5 text-forest" /> Kaydedildi · {formatDate(lastSavedAt, true)}
                  </>
                ) : (
                  "Henüz kaydedilmedi"
                )}
              </p>
            </div>
          </Card>

          <Card title="Adres (URL)">
            <div className="space-y-2">
              <p className="break-all rounded-lg bg-shell px-2.5 py-2 font-mono text-[12px] text-ink/80">
                takaslapp.com/blog/<b className="text-ink">{form.slug || "…"}</b>
              </p>
              {slugEditing ? (
                <input
                  autoFocus
                  value={form.slug}
                  onChange={(e) => setForm((f) => ({ ...f, slug: slugify(e.target.value), slugAuto: false }))}
                  onBlur={() => setSlugEditing(false)}
                  aria-label="Yazı adresi"
                  className={inputCls}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setSlugEditing(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-forest hover:underline"
                >
                  <Pencil className="size-3.5" /> Adresi düzenle
                </button>
              )}
              {liveSlugLocked && post && form.slug !== post.slug ? (
                <Callout tone="warn" icon={Lock}>
                  Yayındaki yazının adresini değiştiriyorsunuz. Eski adrese verilen bağlantılar ve Google sıralaması
                  kaybolabilir. Gerekmedikçe değiştirmeyin.
                </Callout>
              ) : null}
            </div>
          </Card>

          <Card title="Kategori ve etiketler">
            <div className="space-y-3">
              <SelectField
                label="Kategori"
                value={form.category}
                onChange={(v) => set("category", v)}
                options={BLOG_CATEGORIES.map((c) => ({ value: c, label: c }))}
              />
              <TagInput value={form.tags} onChange={(v) => set("tags", v)} />
            </div>
          </Card>

          <Card title="Google görünümü">
            <div className="space-y-3">
              <GooglePreview
                title={form.seoTitle || form.title}
                description={form.seoDescription || form.excerpt}
                slug={form.slug}
              />
              <label className="block text-xs font-medium text-ink">
                <span className="flex items-center justify-between">
                  SEO başlığı <Counter value={(form.seoTitle || form.title).length} min={30} max={65} />
                </span>
                <input
                  value={form.seoTitle}
                  onChange={(e) => set("seoTitle", e.target.value)}
                  maxLength={90}
                  placeholder={form.title || "Boşsa yazı başlığı kullanılır"}
                  className={cn(inputCls, "mt-1 font-normal")}
                />
              </label>
              <label className="block text-xs font-medium text-ink">
                <span className="flex items-center justify-between">
                  SEO açıklaması <Counter value={(form.seoDescription || form.excerpt).length} min={110} max={170} />
                </span>
                <textarea
                  value={form.seoDescription}
                  onChange={(e) => set("seoDescription", e.target.value.replace(/\n/g, " "))}
                  maxLength={220}
                  rows={3}
                  placeholder={form.excerpt || "Boşsa kısa özet kullanılır"}
                  className="mt-1 w-full rounded-xl border border-line bg-card p-3 text-sm font-normal leading-relaxed outline-none placeholder:text-muted/70 focus:border-forest focus:ring-2 focus:ring-forest/15"
                />
              </label>
            </div>
          </Card>

          <Card
            title="İçerik kontrolü"
            action={
              <span className={cn("text-xs font-semibold tabular-nums", score === checks.length ? "text-forest" : "text-warn")}>
                {score}/{checks.length}
              </span>
            }
          >
            <ul className="space-y-2">
              {checks.map((c) => (
                <li key={c.label} className="flex items-start gap-2 text-xs">
                  {c.ok ? (
                    <CheckCircle2 className="mt-px size-4 shrink-0 text-forest" />
                  ) : (
                    <Circle className="mt-px size-4 shrink-0 text-warn" />
                  )}
                  <span>
                    <span className={c.ok ? "text-ink" : "font-medium text-ink"}>{c.label}</span>
                    {c.hint ? <span className="block text-muted">{c.hint}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 border-t border-line pt-3 text-xs text-muted">
              Yaklaşık {readingMinutes(words)} dk okuma · {words.toLocaleString("tr-TR")} kelime
            </p>
          </Card>

          {state === "live" && post ? (
            <a
              href={blogUrl(post.slug)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-1.5 text-xs font-medium text-forest hover:underline"
            >
              <ExternalLink className="size-3.5" /> {blogUrl(post.slug).replace("https://", "")}
            </a>
          ) : null}
        </aside>
      </div>
    </AdminShell>
  );
}
