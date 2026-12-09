/**
 * İlan yayına girdiğinde veya yayından kalktığında arama motorlarına (Bing, Yandex vb.)
 * IndexNow üzerinden haber verir. İstek sitenin /api/indexnow uç noktasına gider.
 * Arka planda çalışır: hata olursa admin işlemi etkilenmez.
 */
const ENDPOINT = "https://takaslapp.com/api/indexnow";

type IndexNowItem = { listingNo?: number | null; title?: string | null };

export function notifyIndexNow(items: IndexNowItem[]): void {
  const ilanlar = items
    .filter((i) => typeof i.listingNo === "number" && Number.isInteger(i.listingNo))
    .map((i) => ({ no: i.listingNo, baslik: i.title ?? "" }));
  if (ilanlar.length === 0) return;

  void fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ilanlar }),
    keepalive: true,
  }).catch(() => {
    /* bildirim başarısız olsa da admin işlemi tamamlanmıştır */
  });
}

/** Blog yazısı yayına girdiğinde / güncellendiğinde / kalktığında haber verir. */
export function notifyBlogIndexNow(slugs: string[]): void {
  const bloglar = slugs.filter((s) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s));
  if (bloglar.length === 0) return;
  void fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bloglar }),
    keepalive: true,
  }).catch(() => {
    /* bildirim başarısız olsa da kayıt tamamlanmıştır */
  });
}

/** Sayı ya da sayısal metin olarak gelen listing_no değerini okur. */
export function toListingNo(v: unknown): number | undefined {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}
