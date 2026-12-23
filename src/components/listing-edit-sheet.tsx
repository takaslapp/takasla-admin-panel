import { Check } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { Listing } from "@/lib/data";
import { EMPTY_DESCRIPTION, EMPTY_WANTS, useAdminStore, type ListingEdits } from "@/lib/store";
import { Button } from "./ui/button";
import { Callout, SelectField, TextAreaField } from "./ui/kit";
import { Sheet } from "./ui/sheet";

/** Küçük hataları ilan sahibini beklemeden panelden düzeltme penceresi */
export function ListingEditSheet({ listing, onClose }: { listing: Listing | null; onClose: () => void }) {
  if (!listing) return null;
  return <EditForm key={listing.id} listing={listing} onClose={onClose} />;
}

function EditForm({ listing, onClose }: { listing: Listing; onClose: () => void }) {
  const listings = useAdminStore((s) => s.listings);
  const editListing = useAdminStore((s) => s.editListing);
  const approveListing = useAdminStore((s) => s.approveListing);

  const [initial] = useState({
    title: listing.title,
    category: listing.category,
    wants: listing.wants === EMPTY_WANTS ? "" : listing.wants,
    description: listing.description === EMPTY_DESCRIPTION ? "" : listing.description,
  });
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState<"save" | "publish" | null>(null);

  // Uygulamada gerçekten kullanılan kategoriler; elle yeni kategori yazılamaz
  const categories = useMemo(
    () =>
      [...new Set([initial.category, ...listings.map((l) => l.category)])]
        .filter((c) => c && (c !== "Genel" || c === initial.category))
        .sort((a, b) => a.localeCompare(b, "tr"))
        .map((c) => ({ value: c, label: c })),
    [listings, initial.category],
  );

  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  const edits: ListingEdits = {};
  for (const key of ["title", "category", "wants", "description"] as const) {
    if (form[key].trim() !== initial[key].trim()) edits[key] = key === "title" ? form.title.trim().replace(/\s+/g, " ") : form[key].trim();
  }
  const changed = Object.keys(edits).length > 0;
  const isLive = listing.status === "approved" || listing.status === "yayinda";
  const canSave = !saving && form.title.trim().length >= 3;

  const submit = async (publish: boolean) => {
    if (!canSave) return;
    setSaving(publish ? "publish" : "save");
    let textSaved = false;
    let notifyProblem: string | null = null;
    try {
      if (changed) notifyProblem = await editListing(listing.id, edits);
      textSaved = changed;
      if (publish) notifyProblem = await approveListing(listing.id, { editedByAdmin: changed });
      toast.success(publish ? `"${form.title.trim()}" yayına alındı.` : "Değişiklikler kaydedildi.");
      if (notifyProblem) toast.warning(`İlan sahibine bildirim gitmedi. ${notifyProblem}`, { duration: 10000 });
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : "İşlem tamamlanamadı.";
      toast.error(textSaved ? `Metin kaydedildi ama ilan yayına alınamadı: ${message}` : `Kaydedilemedi: ${message}`);
    } finally {
      setSaving(null);
    }
  };

  return (
    <Sheet
      variant="center"
      size="lg"
      open
      busy={!!saving}
      onClose={onClose}
      title="İlanı düzenle"
      description={`${listing.ownerName} · ${listing.city}`}
      footer={
        isLive ? (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" size="md" disabled={!!saving} onClick={onClose}>
              Vazgeç
            </Button>
            <Button variant="primary" size="md" disabled={!canSave || !changed} onClick={() => submit(false)}>
              {saving ? "Kaydediliyor…" : "Kaydet"}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" size="md" disabled={!canSave || !changed} onClick={() => submit(false)}>
              {saving === "save" ? "Kaydediliyor…" : "Yayınlamadan kaydet"}
            </Button>
            <Button variant="primary" size="md" disabled={!canSave} onClick={() => submit(true)}>
              <Check className="size-4" />
              {saving === "publish" ? "Yayınlanıyor…" : changed ? "Kaydet ve yayınla" : "Yayınla"}
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        {listing.adminNote ? (
          <Callout tone="warn">
            <p className="font-semibold">İstenen düzeltme</p>
            <p className="mt-0.5 whitespace-pre-wrap">{listing.adminNote}</p>
          </Callout>
        ) : null}
        <TextAreaField id="edit-title" label="Başlık" required rows={2} value={form.title} onChange={set("title")} />
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-ink">Kategori</p>
          <SelectField label="Kategori" value={form.category} onChange={set("category")} options={categories} />
        </div>
        <TextAreaField
          id="edit-wants"
          label="Karşılığında istenen"
          rows={2}
          value={form.wants}
          onChange={set("wants")}
        />
        <TextAreaField
          id="edit-description"
          label="Açıklama"
          hint="Yazım ve düzen hatalarını düzelt. Ürünün durumu hakkında sahibinin yazmadığı bir bilgi ekleme."
          rows={7}
          value={form.description}
          onChange={set("description")}
        />
        <p className="text-xs leading-relaxed text-muted">
          {isLive ? "Kaydedince" : "Yayınlayınca"} ilan sahibine düzenleme yapıldığı bildirilir.
        </p>
      </div>
    </Sheet>
  );
}
