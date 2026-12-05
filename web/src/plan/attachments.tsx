/**
 * Images in a comment thread. The owner attaches them while writing a comment or a reply: a
 * button that opens the file picker (on a tablet or a phone it offers the camera and the
 * gallery), pasting an image into the box, or dropping one on it. Each is drawn again in the
 * browser, which drops its metadata (a photo's GPS position among it) and shrinks it when it
 * is big (a tablet's photo), sent to the server at once
 * (POST /api/comment-images/<key>), and shown as a thumbnail that can be removed before
 * sending. The message then names the images the server gave back.
 *
 * Under a message, its images are thumbnails that open full size (ui/Lightbox).
 */
import { ImagePlus, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { Button } from "../ui/Button";
import { Lightbox, type Zoom } from "../ui/Lightbox";
import { uploadImage } from "../api";
import { LANG, t } from "../i18n";
import { commentImageUrl, currentKey } from "./current";

/** What the server takes (never SVG); it checks the bytes too. */
const TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_IMAGES = 8;
/** A bigger photo is shrunk to this long side before it is sent. */
const LONG_SIDE = 2560;
/** What the server answers when an image waited more than a day in the box and was removed. */
const SWEPT = /image (\S+) was not uploaded/;

type Item = { key: number; preview: string; name: string | null };

const mbText = (bytes: number) => `${(bytes / 1024 / 1024).toLocaleString(LANG, { maximumFractionDigits: 1 })} MB`;

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * The image as it is sent: drawn again in its own format, so that none of its metadata goes
 * (EXIF, GPS included; the orientation is applied first), shrunk to LONG_SIDE when it is
 * longer, and as a JPEG when it is still over the cap. A GIF goes as it is: it may move, and
 * carries no photo metadata.
 */
async function prepare(file: File): Promise<Blob> {
  if (file.type === "image/gif") return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(t.imageNotRead(file.name));
  }
  const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  let blob = await encode(canvas, file.type, 0.9);
  if (!blob || blob.size > MAX_BYTES) blob = (await encode(canvas, "image/jpeg", 0.85)) ?? blob;
  return blob ?? file;
}

class Shown extends Error {}

const upload = (blob: Blob) => uploadImage(currentKey(), blob);

const forget = (name: string) => void fetch(commentImageUrl(name), { method: "DELETE", headers: { "x-plan-b": "1" } }).catch(() => undefined);

/**
 * The images of the message being written. `names` go with it when it is sent; `sent()`
 * clears the box after the server took the message; `discard()` drops them (a cancelled
 * reply) and removes them from the server. Images left when the box goes away are removed
 * too; the server also removes, after a day, any image no message names.
 */
export function useAttachments() {
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const live = useRef<Item[]>([]);
  live.current = items;
  const next = useRef(0);
  /**
   * The items still in the box, kept at once (`items` only changes on the next render): an
   * upload that ends after its item was removed, or after the box closed, removes its copy
   * from the server and its preview.
   */
  const keys = useRef(new Set<number>());
  const mounted = useRef(true);
  const present = (key: number) => mounted.current && keys.current.has(key);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      for (const item of live.current) {
        if (item.preview) URL.revokeObjectURL(item.preview);
        if (item.name) forget(item.name);
      }
      keys.current.clear();
    };
  }, []);

  const add = (files: File[]) => {
    if (!files.length) return;
    setError(null);
    const room = MAX_IMAGES - live.current.length;
    if (files.length > room) setError(t.imageTooMany(MAX_IMAGES));
    for (const file of files.slice(0, Math.max(0, room))) {
      if (!TYPES.includes(file.type)) {
        setError(t.imageNotType(file.name));
        continue;
      }
      const key = next.current++;
      keys.current.add(key);
      const placeholder: Item = { key, preview: "", name: null };
      setItems((list) => [...list, placeholder]);
      void (async () => {
        let preview = "";
        try {
          const blob = await prepare(file);
          if (blob.size > MAX_BYTES) throw new Shown(t.imageTooBigNamed(file.name, mbText(blob.size)));
          if (!present(key)) return;
          preview = URL.createObjectURL(blob);
          setItems((list) => list.map((it) => (it.key === key ? { ...it, preview } : it)));
          const name = await upload(blob);
          // Removed, or the box closed, while it was being sent: remove it from the server too.
          if (!present(key)) {
            URL.revokeObjectURL(preview);
            return forget(name);
          }
          setItems((list) => list.map((it) => (it.key === key ? { ...it, name } : it)));
        } catch (err) {
          if (preview) URL.revokeObjectURL(preview);
          if (!present(key)) return;
          keys.current.delete(key);
          setItems((list) => list.filter((it) => it.key !== key));
          const text = err instanceof Error ? err.message : String(err);
          setError(err instanceof Shown ? text : t.imageUploadFailed(file.name, text));
        }
      })();
    }
  };

  const remove = (key: number) => {
    const item = live.current.find((it) => it.key === key);
    if (!item) return;
    keys.current.delete(key);
    if (item.preview) URL.revokeObjectURL(item.preview);
    if (item.name) forget(item.name);
    setItems((list) => list.filter((it) => it.key !== key));
  };

  const clear = (removeFromServer: boolean) => {
    for (const item of live.current) {
      if (item.preview) URL.revokeObjectURL(item.preview);
      if (removeFromServer && item.name) forget(item.name);
    }
    keys.current.clear();
    live.current = [];
    setItems([]);
    setError(null);
  };

  return {
    items,
    error,
    dragging,
    names: items.flatMap((it) => (it.name ? [it.name] : [])),
    /** An image is still being prepared or sent: wait before sending the message. */
    busy: items.some((it) => !it.name),
    add,
    remove,
    sent: () => clear(false),
    discard: () => clear(true),
    /**
     * After a message was refused: when the server had removed one of its images (it waited
     * more than a day in the box), takes that image out and says so, and returns null; else
     * returns the error as it was.
     */
    recover: (failure: string | null): string | null => {
      const name = failure ? SWEPT.exec(failure)?.[1] : undefined;
      const item = name ? live.current.find((it) => it.name === name) : undefined;
      if (!item) return failure;
      keys.current.delete(item.key);
      if (item.preview) URL.revokeObjectURL(item.preview);
      setItems((list) => list.filter((it) => it.key !== item.key));
      setError(t.imageExpired);
      return null;
    },
    /** On the text box: a pasted image is attached. */
    onPaste: (e: ClipboardEvent) => {
      const files = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      if (!e.clipboardData.types.includes("text/plain")) e.preventDefault();
      add(files);
    },
    /** On the box around the text: a dropped image is attached. */
    drop: {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setDragging(true);
      },
      onDragLeave: (e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      },
      onDrop: (e: DragEvent) => {
        setDragging(false);
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        add([...e.dataTransfer.files]);
      },
    },
  };
}

export type Attachments = ReturnType<typeof useAttachments>;

/** Classes for the box a composer's drop handlers sit on, while an image is dragged over it. */
export const dropClass = (att: Attachments) => (att.dragging ? "rounded-lg ring-2 ring-accent ring-offset-2 ring-offset-surface" : "");

/** "Imagen": opens the file picker (on a tablet: the camera or the gallery). */
export function AttachButton({ att }: { att: Attachments }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => input.current?.click()}
        title={t.imageTitle}
        aria-label={t.attachImages}
      >
        <ImagePlus className="size-4" />
        {t.image}
      </Button>
      <input
        ref={input}
        type="file"
        accept={TYPES.join(",")}
        multiple
        hidden
        onChange={(e) => {
          att.add([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
    </>
  );
}

/** The images about to be sent, each with its ×, and what went wrong attaching one. */
export function AttachmentPreviews({ att }: { att: Attachments }) {
  if (!att.items.length && !att.error) return null;
  return (
    <div className="flex flex-col gap-2">
      {att.items.length ? (
        <ul className="flex flex-wrap gap-2" aria-label={t.imagesToSend}>
          {att.items.map((it, i) => (
            <li key={it.key} className="relative size-16 overflow-hidden rounded-md border border-border bg-background sm:size-20">
              {it.preview ? <img src={it.preview} alt={t.imageNofM(i + 1, att.items.length)} className="size-full object-cover" /> : null}
              {!it.name ? (
                <span role="status" className="absolute inset-0 flex items-center justify-center bg-background/60">
                  <Loader2 aria-hidden="true" className="size-5 animate-spin text-foreground" />
                  <span className="sr-only">{t.uploadingImage(i + 1)}</span>
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => att.remove(it.key)}
                aria-label={t.removeImage(i + 1)}
                title={t.remove}
                className="absolute top-0.5 right-0.5 flex size-6 cursor-pointer items-center justify-center rounded-full bg-background/80 text-foreground hover:bg-surface-raised"
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {att.error ? <p className="text-sm text-red-400">{att.error}</p> : null}
    </div>
  );
}

/** A message's images: thumbnails under its text; a tap opens one full size. */
export function MessageImages({ images }: { images?: string[] }) {
  const [zoom, setZoom] = useState<Zoom>(null);
  if (!images?.length) return null;
  return (
    <>
      <ul className="mt-2 flex flex-wrap gap-2" aria-label={t.images}>
        {images.map((name, i) => {
          const alt = images.length === 1 ? t.imageAttached : t.imageNofM(i + 1, images.length);
          return (
            <li key={name}>
              <button
                type="button"
                onClick={() => setZoom({ src: commentImageUrl(name), alt })}
                title={t.viewFull}
                className="block cursor-zoom-in overflow-hidden rounded-md border border-border bg-background"
              >
                <img src={commentImageUrl(name)} alt={alt} loading="lazy" className="size-24 object-cover sm:size-28" />
              </button>
            </li>
          );
        })}
      </ul>
      <Lightbox zoom={zoom} onClose={() => setZoom(null)} />
    </>
  );
}
