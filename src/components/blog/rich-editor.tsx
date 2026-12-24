import {
  EditorContent,
  Node,
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  mergeAttributes,
  useEditor,
  useEditorState,
  type Editor,
  type JSONContent,
  type NodeViewProps,
} from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { CharacterCount, Placeholder } from "@tiptap/extensions";
import {
  Bold,
  Columns3,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Lightbulb,
  Link2,
  Link2Off,
  List,
  ListOrdered,
  Loader2,
  Pilcrow,
  Quote,
  Redo2,
  Rows3,
  Table2,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { IMAGE_ACCEPT, formatBytes, uploadBlogImage } from "@/lib/blog";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* İpucu kutusu (sitede yeşil "Önemli İpucu" kutusu olarak görünür)     */
/* ------------------------------------------------------------------ */

function CalloutView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  return (
    <NodeViewWrapper as="aside" className="blog-callout" data-callout="">
      <div className="mb-1 flex items-center gap-2" contentEditable={false}>
        <Lightbulb className="size-4 shrink-0 text-forest" />
        <input
          value={String(node.attrs.title ?? "")}
          onChange={(e) => updateAttributes({ title: e.target.value })}
          placeholder="Kutu başlığı"
          aria-label="İpucu kutusu başlığı"
          className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-forest outline-none placeholder:text-forest/50"
        />
        <button
          type="button"
          onClick={deleteNode}
          aria-label="İpucu kutusunu kaldır"
          className="grid size-7 place-items-center rounded-md text-muted hover:bg-card hover:text-bad"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <NodeViewContent className="blog-callout-body" />
    </NodeViewWrapper>
  );
}

const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "paragraph+",
  defining: true,
  addAttributes() {
    return { title: { default: "Önemli İpucu" } };
  },
  parseHTML() {
    return [
      {
        tag: "aside[data-callout]",
        getAttrs: (el) => ({ title: (el as HTMLElement).getAttribute("data-title") || "Önemli İpucu" }),
      },
    ];
  },
  renderHTML({ HTMLAttributes, node }) {
    return ["aside", mergeAttributes(HTMLAttributes, { "data-callout": "", "data-title": node.attrs.title }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(CalloutView);
  },
});

/* ------------------------------------------------------------------ */
/* Görsel yükleme                                                       */
/* ------------------------------------------------------------------ */

async function uploadAndInsert(editor: Editor, files: File[], pos?: number) {
  const images = files.filter((f) => f.type.startsWith("image/"));
  for (const file of images) {
    const id = toast.loading(`"${file.name}" WebP'ye çevriliyor ve yükleniyor…`);
    try {
      const up = await uploadBlogImage(file, "inline");
      const chain = editor.chain().focus();
      const node = { type: "image", attrs: { src: up.url, alt: "", title: null, width: up.width, height: up.height } };
      if (typeof pos === "number") chain.insertContentAt(pos, node).run();
      else chain.insertContent(node).run();
      toast.success(`Görsel eklendi · ${formatBytes(up.originalBytes)} → ${formatBytes(up.bytes)} WebP`, { id });
    } catch (e) {
      toast.error((e as Error).message, { id });
    }
  }
}

const BlogImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: { default: null },
      height: { default: null },
    };
  },
});

/* ------------------------------------------------------------------ */
/* Araç çubuğu                                                          */
/* ------------------------------------------------------------------ */

function ToolButton({
  onClick,
  active,
  disabled,
  label,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-lg text-ink/80 transition-colors disabled:opacity-35",
        active ? "bg-solid text-on-solid" : "hover:bg-shell hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

const Sep = () => <span className="mx-1 h-6 w-px shrink-0 bg-line" aria-hidden />;

function LinkEditor({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const current = String(editor.getAttributes("link").href ?? "");
  const [href, setHref] = useState(current);
  const apply = () => {
    let v = href.trim();
    if (!v) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      onClose();
      return;
    }
    // takaslapp.com bağlantılarını site içi göreli yola çevir
    v = v.replace(/^https?:\/\/(www\.)?takaslapp\.com/i, "") || "/";
    if (!v.startsWith("/") && !/^(https?:|mailto:|tel:)/i.test(v)) v = `https://${v}`;
    editor.chain().focus().extendMarkRange("link").setLink({ href: v }).run();
    onClose();
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
      className="flex w-[min(92vw,26rem)] items-center gap-1.5 rounded-xl border border-line bg-card p-1.5 shadow-lg"
    >
      <input
        autoFocus
        value={href}
        onChange={(e) => setHref(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        placeholder="/ilanlar veya https://…"
        aria-label="Bağlantı adresi"
        className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-card px-2.5 text-sm outline-none focus:border-forest"
      />
      <button type="submit" className="h-9 rounded-lg bg-solid px-3 text-xs font-semibold text-on-solid">
        Uygula
      </button>
      {current ? (
        <button
          type="button"
          onClick={() => {
            editor.chain().focus().extendMarkRange("link").unsetLink().run();
            onClose();
          }}
          aria-label="Bağlantıyı kaldır"
          className="grid size-9 place-items-center rounded-lg text-muted hover:bg-shell hover:text-bad"
        >
          <Link2Off className="size-4" />
        </button>
      ) : null}
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Editör                                                               */
/* ------------------------------------------------------------------ */

export function RichEditor({
  initialContent,
  onChange,
  onReady,
}: {
  initialContent: JSONContent;
  onChange: (doc: JSONContent) => void;
  onReady?: (editor: Editor) => void;
}) {
  const editorRef = useRef<Editor | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        underline: false,
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: "https",
          HTMLAttributes: { rel: null, target: null },
        },
      }),
      Callout,
      BlogImage.configure({ allowBase64: false }),
      TableKit.configure({ table: { resizable: false } }),
      Placeholder.configure({
        placeholder: ({ node }) =>
          node.type.name === "heading" ? "Ara başlık" : "Yazmaya başlayın… Görselleri sürükleyip bırakabilir veya yapıştırabilirsiniz.",
      }),
      CharacterCount,
    ],
    content: initialContent,
    editorProps: {
      attributes: { class: "blog-editor", spellcheck: "true", lang: "tr" },
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []);
        if (files.some((f) => f.type.startsWith("image/")) && editorRef.current) {
          event.preventDefault();
          void uploadAndInsert(editorRef.current, files);
          return true;
        }
        return false;
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;
        const files = Array.from(event.dataTransfer?.files ?? []);
        if (!files.some((f) => f.type.startsWith("image/")) || !editorRef.current) return false;
        event.preventDefault();
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        void uploadAndInsert(editorRef.current, files, pos);
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => onChangeRef.current(ed.getJSON()),
  });

  editorRef.current = editor;

  useEffect(() => {
    if (editor) onReady?.(editor);
  }, [editor, onReady]);

  // Araç çubuğu, editör hazır olduktan sonra ayrı bileşende kurulur: useEditorState
  // null bir editörle başlatılırsa sonradan gelen editöre abone olmuyor ve sonsuza dek
  // yükleniyor durumunda kalıyordu.
  if (!editor) return <EditorSpinner />;
  return <EditorBody editor={editor} />;
}

function EditorSpinner() {
  return (
    <div className="grid min-h-[28rem] place-items-center rounded-2xl border border-line bg-card text-sm text-muted">
      <Loader2 className="size-5 animate-spin" />
    </div>
  );
}

function EditorBody({ editor }: { editor: Editor }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [uploading, setUploading] = useState(false);

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            p: e.isActive("paragraph"),
            h2: e.isActive("heading", { level: 2 }),
            h3: e.isActive("heading", { level: 3 }),
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            link: e.isActive("link"),
            ul: e.isActive("bulletList"),
            ol: e.isActive("orderedList"),
            quote: e.isActive("blockquote"),
            callout: e.isActive("callout"),
            table: e.isActive("table"),
            image: e.isActive("image"),
            imageAlt: String(e.getAttributes("image").alt ?? ""),
            imageTitle: String(e.getAttributes("image").title ?? ""),
            canUndo: e.can().undo(),
            canRedo: e.can().redo(),
            words: e.storage.characterCount.words() as number,
            chars: e.storage.characterCount.characters() as number,
          }
        : null,
  });

  if (!state) return <EditorSpinner />;

  const chain = () => editor.chain().focus();
  const pickImage = () => fileRef.current?.click();

  return (
    <div className="rounded-2xl border border-line bg-card">
      {/* Araç çubuğu */}
      <div className="sticky top-0 z-20 rounded-t-2xl border-b border-line bg-card/95 backdrop-blur">
        <div className="no-scrollbar flex items-center gap-0.5 overflow-x-auto px-2 py-1.5">
          <ToolButton label="Paragraf" active={state.p} onClick={() => chain().setParagraph().run()}>
            <Pilcrow className="size-4" />
          </ToolButton>
          <ToolButton label="Ara başlık (H2)" active={state.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
            <Heading2 className="size-4" />
          </ToolButton>
          <ToolButton label="Alt başlık (H3)" active={state.h3} onClick={() => chain().toggleHeading({ level: 3 }).run()}>
            <Heading3 className="size-4" />
          </ToolButton>
          <Sep />
          <ToolButton label="Kalın (Ctrl+B)" active={state.bold} onClick={() => chain().toggleBold().run()}>
            <Bold className="size-4" />
          </ToolButton>
          <ToolButton label="İtalik (Ctrl+I)" active={state.italic} onClick={() => chain().toggleItalic().run()}>
            <Italic className="size-4" />
          </ToolButton>
          <ToolButton label="Bağlantı (Ctrl+K)" active={state.link} onClick={() => setLinkOpen((v) => !v)}>
            <Link2 className="size-4" />
          </ToolButton>
          <Sep />
          <ToolButton label="Madde işaretli liste" active={state.ul} onClick={() => chain().toggleBulletList().run()}>
            <List className="size-4" />
          </ToolButton>
          <ToolButton label="Numaralı liste" active={state.ol} onClick={() => chain().toggleOrderedList().run()}>
            <ListOrdered className="size-4" />
          </ToolButton>
          <ToolButton label="Alıntı" active={state.quote} onClick={() => chain().toggleBlockquote().run()}>
            <Quote className="size-4" />
          </ToolButton>
          <ToolButton
            label="İpucu kutusu"
            active={state.callout}
            onClick={() =>
              state.callout
                ? chain().lift("callout").run()
                : chain().wrapIn("callout", { title: "Önemli İpucu" }).run()
            }
          >
            <Lightbulb className="size-4" />
          </ToolButton>
          <Sep />
          <ToolButton
            label="Tablo ekle"
            active={state.table}
            onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
          >
            <Table2 className="size-4" />
          </ToolButton>
          <ToolButton label="Görsel ekle" onClick={pickImage} disabled={uploading}>
            {uploading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
          </ToolButton>
          <Sep />
          <ToolButton label="Geri al (Ctrl+Z)" disabled={!state.canUndo} onClick={() => chain().undo().run()}>
            <Undo2 className="size-4" />
          </ToolButton>
          <ToolButton label="Yinele (Ctrl+Y)" disabled={!state.canRedo} onClick={() => chain().redo().run()}>
            <Redo2 className="size-4" />
          </ToolButton>
        </div>

        {linkOpen ? (
          <div className="border-t border-line px-2 py-2">
            <LinkEditor editor={editor} onClose={() => setLinkOpen(false)} />
          </div>
        ) : null}

        {state.table ? (
          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto border-t border-line px-2 py-1.5 text-xs">
            <span className="mr-1 shrink-0 font-semibold text-muted">Tablo:</span>
            {[
              { label: "Satır ekle", icon: Rows3, run: () => chain().addRowAfter().run() },
              { label: "Sütun ekle", icon: Columns3, run: () => chain().addColumnAfter().run() },
              { label: "Satırı sil", icon: Rows3, run: () => chain().deleteRow().run(), bad: true },
              { label: "Sütunu sil", icon: Columns3, run: () => chain().deleteColumn().run(), bad: true },
            ].map((b) => (
              <button
                key={b.label}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={b.run}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 font-medium hover:bg-shell",
                  b.bad ? "text-bad" : "text-ink",
                )}
              >
                <b.icon className="size-3.5" />
                {b.label}
              </button>
            ))}
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => chain().deleteTable().run()}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-bad/30 px-2.5 font-medium text-bad hover:bg-bad-soft"
            >
              <Trash2 className="size-3.5" />
              Tabloyu sil
            </button>
          </div>
        ) : null}

        {state.image ? (
          <div className="grid gap-2 border-t border-line px-3 py-2 sm:grid-cols-2">
            <label className="text-xs font-medium text-ink">
              Alternatif metin <span className="font-normal text-muted">(görme engelliler ve Google için)</span>
              <input
                value={state.imageAlt}
                onChange={(e) => editor.chain().updateAttributes("image", { alt: e.target.value }).run()}
                placeholder="Görselde ne var? Örn: İkinci el telefonun ekran kontrolü"
                className="mt-1 h-9 w-full rounded-lg border border-line bg-card px-2.5 text-sm font-normal outline-none focus:border-forest"
              />
            </label>
            <label className="text-xs font-medium text-ink">
              Görsel altı yazı <span className="font-normal text-muted">(isteğe bağlı)</span>
              <input
                value={state.imageTitle}
                onChange={(e) => editor.chain().updateAttributes("image", { title: e.target.value || null }).run()}
                placeholder="Görselin altında görünecek kısa açıklama"
                className="mt-1 h-9 w-full rounded-lg border border-line bg-card px-2.5 text-sm font-normal outline-none focus:border-forest"
              />
            </label>
          </div>
        ) : null}
      </div>

      <BubbleMenu
        editor={editor}
        shouldShow={({ editor: e, state: s }) =>
          !s.selection.empty && !e.isActive("image") && !e.isActive("table") && e.isEditable
        }
      >
        <div className="flex items-center gap-0.5 rounded-xl border border-line bg-card p-1 shadow-lg">
          <ToolButton label="Kalın" active={state.bold} onClick={() => chain().toggleBold().run()}>
            <Bold className="size-4" />
          </ToolButton>
          <ToolButton label="İtalik" active={state.italic} onClick={() => chain().toggleItalic().run()}>
            <Italic className="size-4" />
          </ToolButton>
          <ToolButton label="Bağlantı" active={state.link} onClick={() => setLinkOpen(true)}>
            <Link2 className="size-4" />
          </ToolButton>
          <ToolButton label="Ara başlık" active={state.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
            <Heading2 className="size-4" />
          </ToolButton>
        </div>
      </BubbleMenu>

      <div
        className="px-4 py-5 sm:px-8 sm:py-8"
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
            e.preventDefault();
            setLinkOpen(true);
          }
        }}
      >
        <EditorContent editor={editor} />
      </div>

      <div className="flex items-center justify-between gap-3 rounded-b-2xl border-t border-line px-4 py-2 text-xs text-muted">
        <span>
          {state.words.toLocaleString("tr-TR")} kelime · {state.chars.toLocaleString("tr-TR")} karakter
        </span>
        <span className="hidden sm:inline">Görselleri sürükleyin veya yapıştırın · otomatik WebP</span>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept={IMAGE_ACCEPT}
        multiple
        hidden
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (!files.length) return;
          setUploading(true);
          await uploadAndInsert(editor, files);
          setUploading(false);
        }}
      />
    </div>
  );
}
