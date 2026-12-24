import { ArrowLeftRight, BellRing, Check, Clock } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { fetchAuditLog } from "@/lib/audit";
import type { Listing } from "@/lib/data";
import { sendTargetedAnnouncement } from "@/lib/fcm";
import { elapsed } from "@/lib/owner-insight";
import {
  ASK_TITLE,
  askBody,
  type AskRecord,
  canAskAgain,
  isStaleTrade,
  lastAsk,
  type SwapTrade,
  type TradeSide,
} from "@/lib/swap-trades";
import { ListingThumb } from "./listing-detail";
import { Badge } from "./ui/kit";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";

const dateText = (time: number) =>
  time ? new Date(time).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }) : "—";

/** "5 saat kaldı": bekleyen teklifin yanıt süresi */
function remaining(expiresAt: number, now = Date.now()) {
  const hours = Math.floor((expiresAt - now) / 3600000);
  return hours < 1 ? "1 saatten az kaldı" : `${hours} saat kaldı`;
}

/** Takas kartları: bekleyen teklifler, süren ve biten takaslar */
export function SwapTradeList({ trades, onOpen }: { trades: SwapTrade[]; onOpen: (l: Listing) => void }) {
  const hasOngoing = trades.some((t) => t.status === "accepted");
  // Sorulanlar işlem kaydından okunur (başka cihazdan sorulan da görünür); null: henüz okunmadı
  const [asks, setAsks] = useState<AskRecord[] | null>(null);
  const [target, setTarget] = useState<{ own: TradeSide; other: TradeSide } | null>(null);
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    if (!hasOngoing) return;
    let alive = true;
    void fetchAuditLog(500).then(
      (entries) => {
        if (!alive) return;
        const fromLog = entries
          .filter((e) => e.action === "announcement_targeted" && e.details?.title === ASK_TITLE)
          .map((e) => ({
            userId: e.target_id ?? "",
            body: String(e.details.body),
            at: Date.parse(e.created_at),
            devices: Number(e.details.devices) || 0,
          }));
        setAsks((prev) => [...(prev ?? []), ...fromLog]);
      },
      () => {
        if (!alive) return;
        setAsks((prev) => prev ?? []);
        toast.error("Daha önce sorulanlar okunamadı; aynı kişiye ikinci kez sormamaya dikkat et.");
      },
    );
    return () => {
      alive = false;
    };
  }, [hasOngoing]);

  const send = async () => {
    if (!target || isSending) return;
    setIsSending(true);
    try {
      const body = askBody(target.own, target.other);
      const res = await sendTargetedAnnouncement({ userIdOrUsername: target.own.userId, title: ASK_TITLE, body });
      if (!res.success) {
        toast.error(`Soru gönderilemedi: ${res.error || "İşlem tamamlanamadı"}`);
        return;
      }
      setAsks((prev) => [
        ...(prev ?? []),
        { userId: target.own.userId, body, at: Date.now(), devices: res.devicesReached },
      ]);
      if (res.devicesReached > 0) toast.success(`${target.own.name} kullanıcısına soruldu.`);
      else toast.warning(`${target.own.name} kullanıcısının telefonuna bildirim ulaşmadı.`, { duration: 10000 });
      setTarget(null);
    } finally {
      setIsSending(false);
    }
  };

  const askRow = (own: TradeSide, other: TradeSide) => {
    if (own.confirmed) {
      return (
        <p className="flex items-center gap-1.5 text-xs font-medium text-forest">
          <Check className="size-3.5" />
          Takası onayladı
        </p>
      );
    }
    const last = lastAsk(asks ?? [], own, other);
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">
          Henüz onaylamadı
          {last ? (
            <span className="block">
              {elapsed(last.at)} önce soruldu{last.devices > 0 ? "" : ", telefonuna ulaşmadı"}
            </span>
          ) : null}
        </p>
        <Button
          variant="secondary"
          size="sm"
          disabled={!own.userId || asks === null || !canAskAgain(last)}
          onClick={() => setTarget({ own, other })}
        >
          <BellRing className="size-3.5" />
          {last && !canAskAgain(last) ? "Soruldu" : "Takas oldu mu?"}
        </Button>
      </div>
    );
  };

  return (
    <>
      <ul className="grid gap-3 lg:grid-cols-2">
        {trades.map((t) => (
          <li key={t.id} className="min-w-0 rounded-2xl border border-line bg-card p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1.5">
              <StatusBadge trade={t} />
              <span className="flex items-center gap-1 text-xs text-muted">
                {t.expiresAt ? <Clock className="size-3.5" /> : null}
                {t.expiresAt
                  ? remaining(t.expiresAt)
                  : t.status === "accepted"
                    ? `${elapsed(t.time)} önce kabul edildi`
                    : `${t.receiver ? "Kabul" : "İlan"}: ${dateText(t.time)}`}
              </span>
            </div>
            <div className="flex flex-col gap-1 sm:flex-row sm:items-start">
              <Side side={t.sender} role={t.receiver ? "Teklif eden" : undefined} onOpen={onOpen}>
                {t.status === "accepted" && t.receiver ? askRow(t.sender, t.receiver) : null}
              </Side>
              <span className="grid size-7 shrink-0 place-items-center self-center rounded-full bg-shell text-forest">
                <ArrowLeftRight className="size-3.5 rotate-90 sm:rotate-0" />
              </span>
              {t.receiver ? (
                <Side side={t.receiver} role="İlan sahibi" onOpen={onOpen}>
                  {t.status === "accepted" ? askRow(t.receiver, t.sender) : null}
                </Side>
              ) : (
                <p className="flex-1 self-center p-1.5 text-xs text-muted">
                  Bu ilan takaslandı görünüyor ama teklif kaydı yok, karşı taraf bilinmiyor.
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>

      <Sheet
        variant="center"
        open={!!target}
        busy={isSending}
        onClose={() => setTarget(null)}
        title="Bu soru gönderilsin mi?"
        description={target ? `Alıcı: ${target.own.name}` : undefined}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" size="md" disabled={isSending} onClick={() => setTarget(null)}>
              Vazgeç
            </Button>
            <Button variant="primary" size="md" disabled={isSending} onClick={send}>
              {isSending ? "Gönderiliyor…" : "Evet, gönder"}
            </Button>
          </div>
        }
      >
        {target ? (
          <div className="rounded-xl border border-line bg-shell/50 p-3 text-sm text-ink">
            <p className="font-semibold">{ASK_TITLE}</p>
            <p className="mt-0.5">{askBody(target.own, target.other)}</p>
          </div>
        ) : null}
      </Sheet>
    </>
  );
}

function StatusBadge({ trade }: { trade: SwapTrade }) {
  if (trade.status === "pending") {
    return (
      <Badge tone="warn" dot>
        Yanıt bekliyor
      </Badge>
    );
  }
  if (trade.status === "accepted") {
    return isStaleTrade(trade) ? (
      <Badge tone="warn" dot>
        Uzun süredir bitmedi
      </Badge>
    ) : (
      <Badge tone="info" dot>
        Takas devam ediyor
      </Badge>
    );
  }
  return trade.receiver ? (
    <Badge tone="info" dot>
      Takas tamamlandı
    </Badge>
  ) : (
    <Badge tone="mute" dot>
      Teklif kaydı yok
    </Badge>
  );
}

function Side({
  side,
  role,
  onOpen,
  children,
}: {
  side: TradeSide;
  role?: string;
  onOpen: (l: Listing) => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="min-w-0 flex-1">
      {side.listings.map((l) => (
        <button
          key={l.id}
          type="button"
          onClick={() => onOpen(l)}
          className="flex w-full min-w-0 items-center gap-2.5 rounded-lg p-1.5 text-left hover:bg-shell/70"
        >
          <ListingThumb listing={l} className="size-12" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-ink">{l.title}</span>
            <span className="block truncate text-xs text-muted">{l.city}</span>
          </span>
        </button>
      ))}
      {side.listings.length === 0 ? <p className="p-1.5 text-xs text-muted">İlanın kaydı bulunamadı</p> : null}
      <p className="truncate px-1.5 pt-1 text-xs text-ink">
        {side.name}
        {role ? <span className="text-muted"> · {role}</span> : null}
      </p>
      {children ? <div className="px-1.5 pt-1.5">{children}</div> : null}
    </div>
  );
}
