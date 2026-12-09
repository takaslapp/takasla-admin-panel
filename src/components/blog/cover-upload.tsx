import { ImagePlus, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { IMAGE_ACCEPT, formatBytes, imageSrc, uploadBlogImage } from "@/lib/blog";
import { cn } from "@/lib/utils";

export interface CoverInfo {
  width: number;
  height: number;
  originalBytes: number;
  bytes: number;
}

/** Kapak görseli: sürükle-bırak / tıkla / yapıştır, otomatik WebP ve boyutlandırma */
export function CoverUpload({
  url,
  alt,
  onChange,
  onAltChange,
}: {
  url: string | null;
  alt: string;
  onChange: (url: string | null) => void;
  onAltChange: (alt: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [info, setInfo] = useState<CoverInfo | null>(null);

  const handle = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const up = await uploadBlogImage(file, "cover");
      onChange(up.url);
      setInfo(up);
      toast.success(`Kapak yüklendi · ${formatBytes(up.originalBytes)} → ${formatBytes(up.bytes)} WebP`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const ratio = info ? info.width / info.height : null;
  const warnings: string[] = [];
  if (info && info.width < 1200) warnings.push(`Görsel ${info.width}px genişliğinde; paylaşımlarda net görünmesi için en az 1200px önerilir.`);
  if (ratio && (ratio < 1.5 || ratio > 2.1))
    warnings.push("Kapak sitede 16:9 oranında gösterilir; görselin kenarları kırpılabilir.");

  return (
    <div className="space-y-2">
      <div
        role="button"
        tabIndex={0}
        aria-label={url ? "Kapak görselini değiştir" : "Kapak görseli yükle"}
        onClick={() => !busy && inputRef.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !busy && inputRef.current?.click()}
        onPaste={(e) => {
          const f = Array.from(e.clipboardData.files).find((x) => x.type.startsWith("image/"));
          if (f) {
            e.preventDefault();
            void handle(f);
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void handle(Array.from(e.dataTransfer.files).find((x) => x.type.startsWith("image/")));
        }}
        className={cn(
          "group relative aspect-[16/9] w-full overflow-hidden rounded-2xl border-2 border-dashed outline-none transition-colors focus-visible:ring-2 focus-visible:ring-forest/30",
          url ? "border-transparent bg-shell" : "border-line bg-card hover:border-forest/40 hover:bg-shell/60",
          dragOver && "border-forest bg-accent-soft",
        )}
      >
        {url ? (
          <>
            <img src={imageSrc(url)} alt={alt} className="absolute inset-0 size-full object-cover" />
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-end gap-2 bg-gradient-to-t from-black/60 to-transparent p-3 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-visible:opacity-100">
              <span className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-card/95 px-3 text-xs font-semibold text-ink">
                <RefreshCw className="size-3.5" /> Değiştir
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(null);
                  setInfo(null);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-card/95 px-3 text-xs font-semibold text-bad"
              >
                <Trash2 className="size-3.5" /> Kaldır
              </button>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-shell text-forest">
              <ImagePlus className="size-6" />
            </span>
            <p className="text-sm font-semibold text-ink">Kapak görseli ekleyin</p>
            <p className="max-w-xs text-xs text-muted">
              Sürükleyip bırakın, tıklayın veya yapıştırın (Ctrl+V). JPG, PNG, WebP; otomatik olarak küçültülüp WebP'ye çevrilir.
              İdeal ölçü 1600×900.
            </p>
          </div>
        )}
        {busy ? (
          <div className="absolute inset-0 grid place-items-center bg-card/80 backdrop-blur-sm">
            <span className="inline-flex items-center gap-2 text-sm font-medium text-ink">
              <Loader2 className="size-4 animate-spin" /> WebP'ye çevriliyor ve yükleniyor…
            </span>
          </div>
        ) : null}
      </div>

      {info ? (
        <p className="text-xs text-muted">
          {info.width}×{info.height} · {formatBytes(info.originalBytes)} → <b className="text-forest">{formatBytes(info.bytes)}</b> WebP
          {info.originalBytes > info.bytes ? ` (%${Math.round((1 - info.bytes / info.originalBytes) * 100)} küçüldü)` : ""}
        </p>
      ) : null}
      {warnings.map((w) => (
        <p key={w} className="text-xs text-warn">
          {w}
        </p>
      ))}

      {url ? (
        <label className="block text-xs font-medium text-ink">
          Kapak alternatif metni <span className="font-normal text-muted">(Google Görseller ve erişilebilirlik)</span>
          <input
            value={alt}
            onChange={(e) => onAltChange(e.target.value)}
            maxLength={160}
            placeholder="Görselde ne görünüyor? Örn: Takas için hazırlanmış ikinci el eşyalar"
            className="mt-1 h-10 w-full rounded-xl border border-line bg-card px-3 text-sm font-normal outline-none focus:border-forest focus:ring-2 focus:ring-forest/15"
          />
        </label>
      ) : null}

      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_ACCEPT}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          void handle(f);
        }}
      />
    </div>
  );
}
