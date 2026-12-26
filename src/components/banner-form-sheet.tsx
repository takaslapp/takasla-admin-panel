import { AlertTriangle, ImageUp, Loader2, Package } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  type Banner,
  type BannerTargetType,
  TARGET_TYPE_LABELS,
  createBanner,
  deleteBannerImageByUrl,
  updateBanner,
  uploadBannerImage,
} from "@/lib/banners";
import { matchesSearch } from "@/lib/search";
import { useAdminStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { BannerTargetIcon } from "./banner-target-icon";
import { Button } from "./ui/button";
import { Callout, SearchField } from "./ui/kit";
import { Sheet } from "./ui/sheet";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const inputClass =
  "h-11 w-full rounded-xl border border-line bg-card px-3 text-sm text-ink outline-none placeholder:text-muted/80 focus:border-forest focus:ring-2 focus:ring-forest/15";

function isWebUrl(value: string) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** Banner ekleme ve düzenleme. Sayfa her açılışta yeni bir "key" verir, form temiz başlar. */
export function BannerFormSheet({
  banner,
  nextOrder,
  onClose,
  onSaved,
}: {
  /** null ise yeni banner */
  banner: Banner | null;
  /** Yayına yeni giren bannerın sırası (en son) */
  nextOrder: number;
  onClose: () => void;
  onSaved: (saved: Banner) => void;
}) {
  const id = useId();
  const [title, setTitle] = useState(banner?.title ?? "");
  const [imageUrl, setImageUrl] = useState(banner?.image_url ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState("");
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [byUrl, setByUrl] = useState(false);
  const [targetType, setTargetType] = useState<BannerTargetType>(banner?.target_type ?? "explore");
  const [targetValue, setTargetValue] = useState(banner?.target_value ?? "");
  const [isActive, setIsActive] = useState(banner?.is_active ?? true);
  const [saving, setSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) return setFilePreview("");
    const url = URL.createObjectURL(file);
    setFilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const preview = filePreview || imageUrl.trim();
  const wrongRatio = size ? Math.abs(size.w / size.h - 3) > 0.05 : false;
  const tooSmall = size ? size.w < 1200 : false;

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    if (!ACCEPTED.includes(f.type)) return void toast.error("PNG, JPG ya da WebP seç.");
    if (f.size > MAX_BYTES) return void toast.error("Görsel 5 MB'dan küçük olmalı.");
    setSize(null);
    setFile(f);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const value = targetValue.trim();
    if (!preview) return void toast.error("Önce bir görsel ekle.");
    if (!file && !isWebUrl(imageUrl.trim())) return void toast.error("Görsel bağlantısı https:// ile başlamalı.");
    if (targetType === "listing_detail" && !UUID.test(value)) return void toast.error("Açılacak ilanı seç.");
    if (targetType === "external_url" && !isWebUrl(value)) {
      return void toast.error("Web adresi https:// ile başlamalı.");
    }

    setSaving(true);
    let uploaded: string | null = null;
    try {
      if (file) uploaded = (await uploadBannerImage(file)).url;
      const entersLive = isActive && !banner?.is_active;
      const fields = {
        title: title.trim(),
        image_url: uploaded ?? imageUrl.trim(),
        target_type: targetType,
        target_value: TARGET_TYPE_LABELS[targetType].requiresValue ? value : null,
        display_order: entersLive || !banner ? nextOrder : banner.display_order,
        is_active: isActive,
      };
      const saved = banner ? await updateBanner(banner.id, fields) : await createBanner(fields);
      // Eski görsel ancak kayıt başarılı olduktan sonra silinir
      if (uploaded && banner) void deleteBannerImageByUrl(banner.image_url);
      onSaved(saved);
    } catch (err) {
      // Kayıt olmadıysa yeni yüklenen görsel depoda sahipsiz kalmasın
      if (uploaded) void deleteBannerImageByUrl(uploaded);
      toast.error(`Kaydedilemedi: ${(err as Error)?.message || "Bilinmeyen hata"}`);
      setSaving(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      busy={saving}
      size="lg"
      title={banner ? "Bannerı düzenle" : "Yeni banner"}
      footer={
        <div className="flex gap-2 sm:justify-end">
          <Button
            type="button"
            variant="secondary"
            size="md"
            className="flex-1 sm:flex-none"
            onClick={onClose}
            disabled={saving}
          >
            Vazgeç
          </Button>
          <Button type="submit" form={`${id}-form`} variant="primary" size="md" className="flex-1 sm:flex-none" disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {saving ? "Kaydediliyor" : banner ? "Kaydet" : isActive ? "Kaydet ve yayına al" : "Pasif olarak kaydet"}
          </Button>
        </div>
      }
    >
      <form id={`${id}-form`} onSubmit={submit} noValidate className="space-y-7">
        {/* GÖRSEL */}
        <section className="space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-medium text-ink">Görsel</h3>
            <span className="text-xs text-muted">1200 × 400 px, en fazla 5 MB</span>
          </div>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              pickFile(e.dataTransfer.files[0]);
            }}
            aria-label={preview ? "Görseli değiştir" : "Görsel seç"}
            className={cn(
              "relative block aspect-[3/1] w-full overflow-hidden rounded-2xl bg-shell outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-forest",
              dragOver && "ring-2 ring-forest",
            )}
          >
            {preview ? (
              <>
                <img
                  key={preview}
                  src={preview}
                  alt=""
                  onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
                  onError={() => setSize(null)}
                  className="size-full object-cover"
                />
                <span className="absolute bottom-2 right-2 rounded-lg bg-scrim/80 px-2.5 py-1.5 text-xs font-medium text-chrome dark:bg-black/70">
                  Değiştir
                </span>
              </>
            ) : (
              <span className="flex size-full flex-col items-center justify-center gap-1.5 text-muted">
                <ImageUp className="size-6" />
                <span className="text-sm font-medium text-ink">Görsel seç ya da buraya bırak</span>
              </span>
            )}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPTED.join(",")}
            className="hidden"
            onChange={(e) => {
              pickFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {size && (wrongRatio || tooSmall) ? (
            <Callout tone="warn" icon={AlertTriangle}>
              Görsel {size.w} × {size.h} px.{" "}
              {wrongRatio
                ? "Oranı 3:1 olmadığı için kenarları yukarıdaki gibi kırpılır."
                : "1200 pikselden dar olduğu için telefonda bulanık görünebilir."}
            </Callout>
          ) : null}
          {byUrl ? (
            <input
              type="url"
              autoFocus
              value={file ? "" : imageUrl}
              onChange={(e) => {
                setFile(null);
                setSize(null);
                setImageUrl(e.target.value);
              }}
              aria-label="Görsel bağlantısı"
              placeholder="https://"
              className={inputClass}
            />
          ) : (
            <button
              type="button"
              onClick={() => setByUrl(true)}
              className="py-1 text-xs font-medium text-forest underline-offset-2 hover:underline"
            >
              Dosya yerine bağlantı kullan
            </button>
          )}
        </section>

        {/* BAŞLIK */}
        <section className="space-y-2">
          <label htmlFor={`${id}-title`} className="block text-sm font-medium text-ink">
            Başlık <span className="font-normal text-muted">(isteğe bağlı)</span>
          </label>
          <input
            id={`${id}-title`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            placeholder="Örn. Bahar takas festivali"
            className={inputClass}
          />
          <p className="text-xs text-muted">Bannerı listede kolayca tanımanı sağlar.</p>
        </section>

        {/* HEDEF */}
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium text-ink">Dokununca ne açılsın?</legend>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {(Object.keys(TARGET_TYPE_LABELS) as BannerTargetType[]).map((type) => {
              const on = targetType === type;
              return (
                <label
                  key={type}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-3 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-forest",
                    on ? "bg-solid font-medium text-on-solid" : "bg-shell/70 text-ink hover:bg-shell",
                  )}
                >
                  <input
                    type="radio"
                    name={`${id}-target`}
                    checked={on}
                    onChange={() => {
                      setTargetType(type);
                      setTargetValue(type === banner?.target_type ? (banner.target_value ?? "") : "");
                    }}
                    className="sr-only"
                  />
                  <BannerTargetIcon type={type} className={cn("size-4 shrink-0", !on && "text-muted")} />
                  {TARGET_TYPE_LABELS[type].label}
                </label>
              );
            })}
          </div>
          {targetType === "external_url" ? (
            <input
              type="url"
              value={targetValue}
              onChange={(e) => setTargetValue(e.target.value)}
              aria-label="Web adresi"
              placeholder="https://takaslapp.com/kampanya"
              className={inputClass}
            />
          ) : null}
          {targetType === "listing_detail" ? <ListingPicker value={targetValue} onChange={setTargetValue} /> : null}
        </fieldset>

        {/* DURUM */}
        <section className="flex items-center justify-between gap-4 rounded-2xl bg-shell/70 p-4">
          <div>
            <p id={`${id}-active`} className="text-sm font-medium text-ink">
              Yayında
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {!isActive
                ? "Pasif bölümünde durur, uygulamada görünmez."
                : banner?.is_active
                  ? "Uygulamada görünüyor, sırası değişmez."
                  : "Kaydedince uygulamada en son sırada görünür."}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isActive}
            aria-labelledby={`${id}-active`}
            onClick={() => setIsActive((v) => !v)}
            className={cn(
              "relative h-7 w-12 shrink-0 rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-forest focus-visible:ring-offset-2 focus-visible:ring-offset-card",
              isActive ? "bg-solid" : "bg-muted/50",
            )}
          >
            <span
              className={cn(
                "absolute left-1 top-1 size-5 rounded-full bg-white transition-transform",
                isActive && "translate-x-5",
              )}
            />
          </button>
        </section>
      </form>
    </Sheet>
  );
}

/** İlan kimliği yapıştırmak yerine yayındaki ilanlardan seçtirir */
function ListingPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const listings = useAdminStore((s) => s.listings);
  const loadedAt = useAdminStore((s) => s.loadedAt);
  const [q, setQ] = useState("");
  const selected = listings.find((l) => l.id === value);

  const results = useMemo(
    () =>
      listings
        .filter((l) => l.status === "approved" || l.status === "yayinda")
        .filter((l) => matchesSearch(q, l.title, l.ownerName, l.ownerUsername, String(l.listingNo ?? ""), l.id))
        .slice(0, 6),
    [listings, q],
  );

  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-xl bg-shell/70 p-2">
        <ListingThumb src={selected?.images[0]} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ink">{selected?.title ?? "İlan listede bulunamadı"}</p>
          <p className="truncate text-xs text-muted">{selected?.ownerName ?? value}</p>
        </div>
        <Button type="button" variant="secondary" size="sm" onClick={() => onChange("")}>
          Değiştir
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <SearchField value={q} onChange={setQ} placeholder="Yayındaki ilanlarda ara" />
      {results.length === 0 ? (
        <p className="px-1 py-2 text-xs text-muted">
          {loadedAt ? "Yayında böyle bir ilan yok." : "İlanlar yükleniyor."}
        </p>
      ) : (
        <ul className="space-y-1">
          {results.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                onClick={() => onChange(l.id)}
                className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-shell"
              >
                <ListingThumb src={l.images[0]} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-ink">{l.title}</span>
                  <span className="block truncate text-xs text-muted">{l.ownerName}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ListingThumb({ src }: { src?: string }) {
  return src ? (
    <img src={src} alt="" loading="lazy" className="size-10 shrink-0 rounded-lg object-cover" />
  ) : (
    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-shell text-muted">
      <Package className="size-4" />
    </span>
  );
}
