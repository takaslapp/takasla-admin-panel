/**
 * Sitedeki ürün takas sayfalarının (takaslapp.com/takas/<slug>) ilan eşleştirme kuralları.
 * Kaynak: takasla-website/src/lib/takas-topics.ts. Orada ürün ya da kelime değişirse burası da güncellenmeli.
 */
import type { Listing } from "./data";

export interface ProductTopic {
  slug: string;
  name: string;
  /** Sadeleştirilmiş başlıkta kelime başında aranır. Sonda boşluk = tam kelime. */
  terms: string[];
  exclude?: string[];
}

/** Sitede bir liste sayfasının Google'a açılması için gereken en az ilan (sitedeki MIN_LISTINGS_TO_INDEX) */
export const MIN_LISTINGS_TO_INDEX = 3;

const TR: Record<string, string> = { ç: "c", ğ: "g", ı: "i", İ: "i", I: "i", ö: "o", ş: "s", ü: "u" };

function normalizeText(s: string): string {
  return ` ${s
    .replace(/[İIı]/g, (c) => TR[c])
    .toLowerCase()
    .replace(/[çğıöşü]/g, (c) => TR[c])
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
}

function matchesTopic(normalizedTitle: string, t: ProductTopic): boolean {
  if (t.exclude?.some((x) => normalizedTitle.includes(` ${x}`))) return false;
  return t.terms.some((x) => normalizedTitle.includes(` ${x}`));
}

export interface TopicCityRow {
  key: string;
  topic: string;
  city: string;
  count: number;
}

/** Yayındaki (süresi dolmamış) ilanları ürün + il olarak sayar; çoktan aza sıralı döner. */
export function countTopicsByCity(listings: Listing[], now = Date.now()): TopicCityRow[] {
  const rows = new Map<string, TopicCityRow>();
  for (const l of listings) {
    if (l.status !== "approved" && l.status !== "yayinda") continue;
    if (l.expiresAt && Date.parse(l.expiresAt) < now) continue;
    // Konum "İl, İlçe" biçiminde; ili belli olmayanlar "Türkiye" olarak gelir
    const city = l.city.split(",")[0].trim();
    if (!city || city === "Türkiye") continue;
    const title = normalizeText(l.title);
    for (const t of PRODUCT_TOPICS) {
      if (!matchesTopic(title, t)) continue;
      const key = `${t.slug}/${normalizeText(city).trim()}`;
      const row = rows.get(key) ?? { key, topic: t.name, city, count: 0 };
      row.count++;
      rows.set(key, row);
    }
  }
  return [...rows.values()].sort(
    (a, b) => b.count - a.count || a.topic.localeCompare(b.topic, "tr") || a.city.localeCompare(b.city, "tr"),
  );
}

export const PRODUCT_TOPICS: ProductTopic[] = [
  {
    slug: "telefon",
    name: "Telefon",
    terms: ["iphone", "samsung galaxy", "galaxy s", "galaxy a", "galaxy note", "galaxy z", "xiaomi", "redmi", "poco ", "huawei p", "huawei nova", "huawei mate", "oppo", "realme", "honor", "telefon", "cep telefonu"],
    exclude: ["watch", "saat", "tablet", "ipad", "matepad", "matpad", "tab "],
  },
  {
    slug: "iphone",
    name: "iPhone",
    terms: ["iphone"],
  },
  {
    slug: "ps5",
    name: "PS5",
    terms: ["ps5", "playstation 5", "ps 5 "],
    exclude: ["controller", "wolverine", "dualsense"],
  },
  {
    slug: "ps4",
    name: "PS4",
    terms: ["ps4", "playstation 4", "ps 4 "],
    exclude: ["lego", "uncharted", "oyun cd", "kol "],
  },
  {
    slug: "nintendo-switch",
    name: "Nintendo Switch",
    terms: ["nintendo switch", "nintendo swich", "switch oled", "swich oled", "switch lite", "switch 2 "],
  },
  {
    slug: "xbox",
    name: "Xbox",
    terms: ["xbox"],
    exclude: ["controller", "kol ", "elite"],
  },
  {
    slug: "laptop",
    name: "Laptop",
    terms: ["laptop", "notebook", "dizustu", "macbook", "airm1", "air m1", "victus", "thinkpad", "ideapad", "zenbook", "vivobook", "rog strix", "tuf gaming", "omen", "monster abra", "monster tulpar", "casper excalibur"],
  },
  {
    slug: "macbook",
    name: "MacBook",
    terms: ["macbook", "airm1", "air m1", "mac book"],
  },
  {
    slug: "tablet",
    name: "Tablet",
    terms: ["ipad", "tablet", "matepad", "matpad", "galaxy tab", "xiaomi pad", "redmi pad", "lenovo tab"],
  },
  {
    slug: "drone",
    name: "Drone",
    terms: ["drone", "dron ", "dronlar", "dronu", "dji mini", "dji avata", "dji neo", "dji air", "dji mavic", "dji lito", "dji flip", "dj mini", "dji goggles", "dji googles", "fpv"],
  },
  {
    slug: "fotograf-makinesi",
    name: "Fotoğraf Makinesi",
    terms: ["fotograf makinesi", "nikon", "canon", "sony alpha", "sony a7", "fujifilm", "handycam", "kamera", "gopro", "osmo pocket", "osmo 360", "dj osmo", "dji osmo", "insta360"],
    exclude: ["webcam", "kiyo", "gimbal", "osmo mobil"],
  },
  {
    slug: "3d-yazici",
    name: "3D Yazıcı",
    terms: ["3d yazici", "3d printer", "bambu lab", "bambu a1", "bambu p1", "creality", "ender 3", "flash forge", "flashforge", "anycubic", "elegoo", "prusa"],
  },
  {
    slug: "bisiklet",
    name: "Bisiklet",
    terms: ["bisiklet", "bmx", "dag bisikleti", "yol bisikleti"],
  },
  {
    slug: "elektrikli-scooter",
    name: "Elektrikli Scooter",
    terms: ["scooter", "elektrikli kaykay", "xiaomi m365", "segway"],
  },
  {
    slug: "akilli-saat",
    name: "Akıllı Saat",
    terms: ["akilli saat", "apple watch", "galaxy watch", "huawei watch", "watch gt", "xiaomi watch", "amazfit", "garmin", "mi band"],
  },
  {
    slug: "kulaklik",
    name: "Kulaklık",
    terms: ["kulakl", "airpods", "headset", "soundcore", "sony wh", "sony wf", "jbl tune", "jbl live", "jbl525", "bose", "galaxy buds"],
  },
  {
    slug: "bilgisayar",
    name: "Bilgisayar",
    terms: ["bilgisayar", "masaustu", "toplama pc", "oyuncu pc", "gaming pc", "ekran karti", "rtx", "gtx", "rx5", "rx6", "rx7", "monitor", "harddisk", "hard disk", "ssd "],
    exclude: ["laptop", "dizustu", "notebook", "macbook", "victus"],
  },
];
