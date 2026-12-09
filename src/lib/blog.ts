import type { JSONContent } from "@tiptap/react";
import { logAdminAction } from "./audit";
import { notifyBlogIndexNow } from "./indexnow";
import { supabase } from "./supabase";

/* ------------------------------------------------------------------ */
/* Türler                                                               */
/* ------------------------------------------------------------------ */

export type BlogStatus = "draft" | "published";

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  cover_url: string | null;
  cover_alt: string | null;
  category: string;
  tags: string[];
  content: JSONContent;
  status: BlogStatus;
  featured: boolean;
  published_at: string | null;
  seo_title: string | null;
  seo_description: string | null;
  reading_minutes: number | null;
  author_slug: string;
  created_at: string;
  updated_at: string;
}

export type BlogPostSummary = Pick<
  BlogPost,
  | "id"
  | "slug"
  | "title"
  | "excerpt"
  | "cover_url"
  | "category"
  | "status"
  | "featured"
  | "published_at"
  | "updated_at"
  | "reading_minutes"
>;

export type BlogPostInput = Omit<BlogPost, "id" | "created_at" | "updated_at">;

export const BLOG_CATEGORIES = ["Rehber", "İpuçları", "Güvenlik", "Döngüsel Ekonomi", "Duyurular"] as const;

export const SITE_URL = "https://takaslapp.com";
export const blogUrl = (slug: string) => `${SITE_URL}/blog/${slug}`;
/** Siteden aktarılan eski kapaklar göreli yolla (/images/blog/...) kayıtlı; panelde sitenin adresinden gösterilir. */
export const imageSrc = (url: string) => (url.startsWith("/") && !url.startsWith("//") ? `${SITE_URL}${url}` : url);

export const EMPTY_DOC: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

/** Yazının sitede görünür olup olmadığı */
export type PublicState = "draft" | "scheduled" | "live";
export function publicState(p: Pick<BlogPost, "status" | "published_at">): PublicState {
  if (p.status !== "published" || !p.published_at) return "draft";
  return new Date(p.published_at).getTime() > Date.now() ? "scheduled" : "live";
}

/* ------------------------------------------------------------------ */
/* Yardımcılar                                                          */
/* ------------------------------------------------------------------ */

const TR_MAP: Record<string, string> = { ç: "c", ğ: "g", ı: "i", İ: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" };

/** "Eşya Takası Nedir?" → "esya-takasi-nedir" */
export function slugify(text: string): string {
  return text
    .replace(/[çğıİöşüâîû]/gi, (c) => TR_MAP[c] ?? TR_MAP[c.toLowerCase()] ?? c)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

export const isValidSlug = (s: string) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s);

/** Belgedeki düz metin */
export function docText(node: JSONContent | null | undefined): string {
  if (!node) return "";
  if (node.type === "text") return node.text ?? "";
  const parts = (node.content ?? []).map(docText);
  const block = node.type && !["text", "hardBreak"].includes(node.type);
  return parts.join(block ? "\n" : "");
}

export function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

/** Dakikada ~200 kelime */
export function readingMinutes(words: number): number {
  return Math.max(1, Math.round(words / 200));
}

/** Belgedeki düğümleri gezer */
export function walkDoc(node: JSONContent | null | undefined, fn: (n: JSONContent) => void) {
  if (!node) return;
  fn(node);
  for (const c of node.content ?? []) walkDoc(c, fn);
}

export function formatDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("tr-TR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

/* ------------------------------------------------------------------ */
/* Veritabanı                                                           */
/* ------------------------------------------------------------------ */

export const BLOG_SETUP_MISSING =
  "Blog tablosu henüz kurulmamış. supabase_blog.sql dosyasını Supabase SQL Editor'de çalıştırın.";

function friendlyError(error: { code?: string; message?: string } | null, fallback: string): Error {
  if (!error) return new Error(fallback);
  if (error.code === "42P01" || /blog_posts/.test(error.message ?? "") && /does not exist|schema cache/.test(error.message ?? ""))
    return new Error(BLOG_SETUP_MISSING);
  if (error.code === "23505") return new Error("Bu adres (URL) başka bir yazıda kullanılıyor. Farklı bir adres girin.");
  if (error.code === "42501") return new Error("Bu işlem için yetkiniz yok (admin hesabıyla giriş yapın).");
  if (error.code === "23514") return new Error("Kayıt geçersiz: adres yalnızca küçük harf, rakam ve tire içerebilir.");
  return new Error(error.message || fallback);
}

const SUMMARY_COLS = "id,slug,title,excerpt,cover_url,category,status,featured,published_at,updated_at,reading_minutes";

export async function fetchBlogPosts(): Promise<BlogPostSummary[]> {
  const { data, error } = await supabase.from("blog_posts").select(SUMMARY_COLS).order("updated_at", { ascending: false });
  if (error) throw friendlyError(error, "Yazılar yüklenemedi.");
  return (data ?? []) as BlogPostSummary[];
}

export async function fetchBlogPost(id: string): Promise<BlogPost> {
  const { data, error } = await supabase.from("blog_posts").select("*").eq("id", id).maybeSingle();
  if (error) throw friendlyError(error, "Yazı yüklenemedi.");
  if (!data) throw new Error("Yazı bulunamadı. Silinmiş olabilir.");
  return data as BlogPost;
}

export async function saveBlogPost(input: BlogPostInput, id?: string, previous?: BlogPost | null): Promise<BlogPost> {
  const query = id
    ? supabase.from("blog_posts").update(input).eq("id", id).select("*").single()
    : supabase.from("blog_posts").insert(input).select("*").single();
  const { data, error } = await query;
  if (error) throw friendlyError(error, "Yazı kaydedilemedi.");
  const saved = data as BlogPost;

  const wasLive = previous ? publicState(previous) === "live" : false;
  const isLive = publicState(saved) === "live";
  const action = !id
    ? "blog_post_created"
    : isLive && !wasLive
      ? "blog_post_published"
      : wasLive && !isLive
        ? "blog_post_unpublished"
        : "blog_post_updated";
  void logAdminAction(action, "blog_post", saved.id, { title: saved.title, slug: saved.slug });

  // Arama motorlarına haber ver (yayına girdi, güncellendi, adresi değişti veya yayından kalktı)
  if (isLive || wasLive) {
    const slugs = [saved.slug];
    if (previous && previous.slug !== saved.slug && wasLive) slugs.push(previous.slug);
    notifyBlogIndexNow(slugs);
  }
  return saved;
}

export async function deleteBlogPost(post: Pick<BlogPost, "id" | "slug" | "title" | "status" | "published_at">) {
  const { error } = await supabase.from("blog_posts").delete().eq("id", post.id);
  if (error) throw friendlyError(error, "Yazı silinemedi.");
  void logAdminAction("blog_post_deleted", "blog_post", post.id, { title: post.title, slug: post.slug });
  if (publicState(post) === "live") notifyBlogIndexNow([post.slug]);
}

/* ------------------------------------------------------------------ */
/* Görsel yükleme: tarayıcıda boyutlandırma + WebP, ardından R2          */
/* ------------------------------------------------------------------ */

export interface UploadedImage {
  url: string;
  width: number;
  height: number;
  originalBytes: number;
  bytes: number;
}

const MAX_INPUT_BYTES = 20 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif", "image/heic", "image/heif"];
export const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/avif,image/gif";

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* aşağıdaki yönteme düş */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("Görsel açılamadı. JPG, PNG, WebP veya AVIF bir dosya seçin.");
  }
}

function toWebP(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("WebP dönüşümü başarısız oldu."))), "image/webp", quality),
  );
}

/**
 * Görseli en fazla `maxWidth` genişliğe küçültür ve WebP'ye çevirir.
 * Dosya hedef boyutun üstündeyse kaliteyi kademeli düşürür.
 */
export async function convertToWebP(
  file: File,
  { maxWidth = 1600, quality = 0.84, targetBytes = 350 * 1024 } = {},
): Promise<{ blob: Blob; width: number; height: number }> {
  if (file.type === "image/svg+xml") throw new Error("SVG desteklenmiyor. JPG, PNG veya WebP yükleyin.");
  if (file.type && !ACCEPTED.includes(file.type)) throw new Error("Desteklenmeyen dosya türü. JPG, PNG, WebP veya AVIF yükleyin.");
  if (file.size > MAX_INPUT_BYTES) throw new Error("Görsel 20 MB'tan küçük olmalı.");

  const img = await decode(file);
  try {
    const scale = Math.min(1, maxWidth / img.width);
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Tarayıcı görseli işleyemedi.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img.source, 0, 0, width, height);

    let q = quality;
    let blob = await toWebP(canvas, q);
    while (blob.size > targetBytes && q > 0.6) {
      q -= 0.08;
      blob = await toWebP(canvas, q);
    }
    if (blob.type !== "image/webp") throw new Error("Bu tarayıcı WebP üretemiyor. Chrome, Edge veya Safari'nin güncel sürümünü kullanın.");
    return { blob, width, height };
  } finally {
    img.close();
  }
}

/**
 * Görseli WebP'ye çevirip Cloudflare R2'ye yükler (cdn.takaslapp.com).
 * Banner yüklemesiyle aynı güvenli "r2-sign" fonksiyonunu kullanır.
 */
export async function uploadBlogImage(file: File, kind: "cover" | "inline"): Promise<UploadedImage> {
  const { blob, width, height } = await convertToWebP(
    file,
    kind === "cover"
      ? { maxWidth: 1600, quality: 0.84, targetBytes: 300 * 1024 }
      : { maxWidth: 1400, quality: 0.82, targetBytes: 250 * 1024 },
  );

  const { data, error } = await supabase.functions.invoke("r2-sign", {
    body: { type: "banner", contentType: "image/webp" },
  });
  if (error || !data?.success || !data?.uploadUrl || !data?.publicUrl) {
    throw new Error(`Görsel yüklenemedi: ${data?.error || error?.message || "yükleme adresi alınamadı"}`);
  }

  const put = await fetch(data.uploadUrl as string, {
    method: "PUT",
    headers: { "Content-Type": "image/webp" },
    body: blob,
  });
  if (!put.ok) throw new Error(`Görsel yüklenemedi (HTTP ${put.status}).`);

  return { url: data.publicUrl as string, width, height, originalBytes: file.size, bytes: blob.size };
}

/* ------------------------------------------------------------------ */
/* İçerik kontrolü (SEO ve okunabilirlik)                               */
/* ------------------------------------------------------------------ */

export interface CheckItem {
  ok: boolean;
  label: string;
  hint?: string;
}

export function contentChecks(p: {
  title: string;
  excerpt: string;
  coverUrl: string | null;
  coverAlt: string;
  content: JSONContent;
  seoTitle: string;
  seoDescription: string;
}): CheckItem[] {
  const words = wordCount(docText(p.content));
  let h2 = 0;
  let images = 0;
  let imagesWithoutAlt = 0;
  let internalLinks = 0;
  walkDoc(p.content, (n) => {
    if (n.type === "heading" && n.attrs?.level === 2) h2++;
    if (n.type === "image") {
      images++;
      if (!String(n.attrs?.alt ?? "").trim()) imagesWithoutAlt++;
    }
    for (const m of n.marks ?? []) {
      const href = String(m.attrs?.href ?? "");
      if (m.type === "link" && (href.startsWith("/") || href.includes("takaslapp.com"))) internalLinks++;
    }
  });
  const title = (p.seoTitle || p.title).trim();
  const desc = (p.seoDescription || p.excerpt).trim();

  return [
    { ok: title.length >= 30 && title.length <= 65, label: "Başlık uzunluğu uygun", hint: `${title.length} karakter (ideal 30–65)` },
    { ok: desc.length >= 110 && desc.length <= 170, label: "Açıklama uzunluğu uygun", hint: `${desc.length} karakter (ideal 110–170)` },
    { ok: Boolean(p.coverUrl), label: "Kapak görseli var" },
    { ok: !p.coverUrl || p.coverAlt.trim().length >= 5, label: "Kapağın alternatif metni var" },
    { ok: words >= 600, label: "İçerik yeterince uzun", hint: `${words} kelime (en az 600 önerilir)` },
    { ok: h2 >= 2, label: "Ara başlıklar (H2) var", hint: `${h2} ara başlık` },
    { ok: internalLinks >= 1, label: "Site içi bağlantı var", hint: "İlanlara, kategorilere veya diğer yazılara bağlantı verin" },
    ...(images > 0
      ? [{ ok: imagesWithoutAlt === 0, label: "Görsellerin alternatif metni var", hint: imagesWithoutAlt ? `${imagesWithoutAlt} görselde eksik` : undefined }]
      : []),
  ];
}
