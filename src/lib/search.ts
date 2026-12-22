const FOLD: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" };

/**
 * Aramada kullanılan sade metin: büyük/küçük harf ve Türkçe karakter farkı yok sayılır.
 * Düz toLowerCase() "İstanbul"u "i̇stanbul" yaptığı için "istanbul" araması sonuç vermiyordu.
 */
export function foldText(s: string | null | undefined): string {
  return (s ?? "")
    .toLocaleLowerCase("tr")
    .replace(/[çğıöşüâîû]/g, (c) => FOLD[c])
    .trim();
}

/** Alanlardan herhangi biri aranan metni içeriyor mu? Boş arama her kayda uyar. */
export function matchesSearch(query: string, ...fields: (string | null | undefined)[]): boolean {
  const q = foldText(query).replace(/^@/, "");
  return !q || foldText(fields.filter(Boolean).join(" ")).includes(q);
}
