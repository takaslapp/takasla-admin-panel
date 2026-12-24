import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { offerFunnel, weeklyOffers } from "@/lib/offer-stats";
import { useAdminStore } from "@/lib/store";
import { Panel } from "./admin-shell";
import { SelectField } from "./ui/kit";

const WEEKS = 8;

/** Teklifler: kaçı kabul edildi, kaçı yanıtsız kaldı, haftadan haftaya nasıl gidiyor */
export function OfferPanel() {
  const offers = useAdminStore((s) => s.offers);
  const [days, setDays] = useState("30");

  const funnel = useMemo(() => offerFunnel(offers, Number(days)), [offers, days]);
  const weekly = useMemo(() => weeklyOffers(offers, WEEKS), [offers]);

  const rows = [
    { label: "Kabul edildi", value: funnel.accepted, note: `${funnel.completed} tanesi tamamlandı` },
    { label: "Reddedildi", value: funnel.rejected },
    { label: "Süresi doldu ya da iptal edildi", value: funnel.unanswered },
    { label: "Yanıt bekliyor", value: funnel.waiting },
  ];

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel
        title="Tekliflerin sonucu"
        subtitle={
          funnel.acceptRate === null
            ? `${funnel.total} teklif gönderildi`
            : `${funnel.total} teklif gönderildi, sonuçlananların %${funnel.acceptRate} kadarı kabul edildi`
        }
        action={
          <SelectField
            label="Dönem"
            value={days}
            onChange={setDays}
            className="w-36"
            options={[
              { value: "7", label: "Son 7 gün" },
              { value: "30", label: "Son 30 gün" },
              { value: "90", label: "Son 90 gün" },
              { value: "36500", label: "Tüm zamanlar" },
            ]}
          />
        }
      >
        {funnel.total === 0 ? (
          <p className="py-10 text-center text-sm text-muted">Bu dönemde teklif yok.</p>
        ) : (
          <dl className="space-y-4">
            {rows.map((r) => (
              <div key={r.label}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <dt className="text-ink">
                    {r.label}
                    {r.note ? <span className="ml-2 text-xs text-muted">{r.note}</span> : null}
                  </dt>
                  <dd className="shrink-0 font-semibold tabular-nums text-ink">
                    {r.value}
                    <span className="ml-1.5 text-xs font-normal text-muted">
                      %{Math.round((r.value / funnel.total) * 100)}
                    </span>
                  </dd>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-shell" aria-hidden>
                  <div className="h-full rounded-full bg-forest" style={{ width: `${(r.value / funnel.total) * 100}%` }} />
                </div>
              </div>
            ))}
          </dl>
        )}
      </Panel>

      <Panel title="Haftalık teklifler" subtitle={`Son ${WEEKS} hafta, haftanın başladığı güne göre`}>
        <div className="h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weekly} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid stroke="var(--color-line)" vertical={false} />
              <XAxis dataKey="hafta" tick={{ fill: "var(--color-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fill: "var(--color-muted)", fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: "var(--color-shell)" }}
                contentStyle={{ background: "var(--color-tooltip)", borderRadius: 12, border: "1px solid var(--color-line)", fontSize: 12 }}
              />
              <Bar dataKey="teklif" name="Gönderilen" fill="var(--color-chart-2)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="kabul" name="Kabul edilen" fill="var(--color-chart-3)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-3 flex items-center justify-center gap-6 text-xs font-medium text-ink">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-chart-2" /> Gönderilen
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-chart-3" /> Kabul edilen
          </span>
        </div>
      </Panel>
    </div>
  );
}
