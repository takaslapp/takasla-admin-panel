import { useMemo, useState } from "react";
import { useAdminStore } from "@/lib/store";
import { countTopicsByCity, MIN_LISTINGS_TO_INDEX } from "@/lib/product-topics";
import { Panel } from "./admin-shell";
import { Button } from "./ui/button";
import { Badge, SearchField } from "./ui/kit";

const FIRST = 10;

/** Hangi ilde hangi üründen kaç ilan var; kendi sayfasını açmaya yetenler işaretlenir. */
export function TopicCityPanel() {
  const listings = useAdminStore((s) => s.listings);
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);

  const rows = useMemo(() => countTopicsByCity(listings), [listings]);
  const ready = rows.filter((r) => r.count >= MIN_LISTINGS_TO_INDEX).length;

  const q = query.trim().toLocaleLowerCase("tr");
  const filtered = q ? rows.filter((r) => `${r.city} ${r.topic} ${r.city}`.toLocaleLowerCase("tr").includes(q)) : rows;
  const shown = showAll || q ? filtered : filtered.slice(0, FIRST);

  return (
    <Panel
      title="Ürün ve şehir"
      subtitle={`Yayındaki ilanlar. ${MIN_LISTINGS_TO_INDEX} ilana ulaşanlar sitede kendi sayfasını açmaya hazır.`}
      action={<Badge tone={ready > 0 ? "ok" : "mute"}>{ready} hazır</Badge>}
    >
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">Ürün sayfalarıyla eşleşen ilan yok.</p>
      ) : (
        <div className="space-y-3">
          <SearchField value={query} onChange={setQuery} placeholder="Şehir veya ürün ara" />
          {shown.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">Aramaya uygun kayıt yok.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th className="py-2 pr-2 font-medium">Ürün</th>
                  <th className="px-2 py-2 font-medium">Şehir</th>
                  <th className="px-2 py-2 text-right font-medium">İlan</th>
                  <th className="py-2 pl-2 text-right font-medium">Durum</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((r) => (
                  <tr key={r.key}>
                    <td className="py-2.5 pr-2 font-medium text-ink">{r.topic}</td>
                    <td className="px-2 py-2.5 text-ink">{r.city}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-ink">{r.count}</td>
                    <td className="whitespace-nowrap py-2.5 pl-2 text-right">
                      {r.count >= MIN_LISTINGS_TO_INDEX ? (
                        <Badge tone="ok">Hazır</Badge>
                      ) : (
                        <span className="text-xs text-muted">{MIN_LISTINGS_TO_INDEX - r.count} ilan eksik</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!q && rows.length > FIRST ? (
            <Button variant="secondary" size="sm" onClick={() => setShowAll((v) => !v)}>
              {showAll ? "Daha az göster" : `Tümünü göster (${rows.length})`}
            </Button>
          ) : null}
        </div>
      )}
    </Panel>
  );
}
