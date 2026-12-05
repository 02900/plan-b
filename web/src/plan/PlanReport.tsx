/**
 * The written report of one video, under it: Markdown from `reports/<id>.md` in the plan's
 * folder. Images are paths in the plan folder's `media/` (`![caption](media/shot.png)`); a
 * paragraph made only of images is a gallery, each image's alt text is its caption, and a
 * click opens it full size. An «image» whose path ends in `.mp4` or `.webm` is a looping clip.
 *
 * The text is commented on as a document is (CommentableMarkdown): by block or by selection,
 * with its questions for the owner on top. Those threads carry the report's id (`videoId`).
 */
import { useState, type ReactNode } from "react";
import { CommentableMarkdown } from "../doc/CommentableMarkdown";
import { t } from "../i18n";
import type { MdNode } from "../md/Markdown";
import { Lightbox, type Zoom } from "../ui/Lightbox";
import type { DocComment } from "./comments";
import { mediaUrl, reportOf } from "./current";

/** Where an image of a plan's text is served: only files in its media/ folder; anything else shows its alt text. */
export const planImage = (url: string): string | null => {
  const path = url.replace(/^\.\//, "");
  return path.startsWith("media/") && !path.includes("..") ? mediaUrl(decodeURI(path.slice("media/".length))) : null;
};

export { Lightbox, type Zoom };

const isClip = (src: string) => /\.(mp4|webm)$/i.test(src);

export function Figure({ src, alt, onOpen }: { src: string; alt: string; onOpen: (z: Zoom) => void }) {
  if (isClip(src)) {
    return (
      <figure className="flex min-w-0 flex-col gap-1.5">
        <video src={src} controls loop muted autoPlay playsInline preload="metadata" className="w-full rounded-lg border border-border bg-black" />
        {alt ? <figcaption className="text-center text-xs text-muted">{alt}</figcaption> : null}
      </figure>
    );
  }
  return (
    <figure className="flex min-w-0 flex-col gap-1.5">
      <button type="button" onClick={() => onOpen({ src, alt })} className="cursor-zoom-in overflow-hidden rounded-lg border border-border bg-black" title={t.viewFull}>
        <img src={src} alt={alt} loading="lazy" className="mx-auto max-h-[70vh] w-full object-contain" />
      </button>
      {alt ? <figcaption className="text-center text-xs text-muted">{alt}</figcaption> : null}
    </figure>
  );
}

/** A paragraph made only of images, as a gallery (null for any other paragraph). */
export function galleryOf(node: MdNode, onOpen: (z: Zoom) => void): ReactNode | null {
  const items = (node.children ?? []).filter((c) => !(c.type === "text" && !(c.value ?? "").trim()) && c.type !== "break");
  if (!items.length || !items.every((c) => c.type === "image")) return null;
  const shown = items.flatMap((c) => {
    const src = planImage(c.url ?? "");
    return src ? [{ src, alt: c.alt ?? "" }] : [];
  });
  if (shown.length !== items.length) return null;
  const cols = shown.length === 1 ? "grid-cols-1" : shown.length === 2 || shown.length === 4 ? "grid-cols-2" : "grid-cols-2 md:grid-cols-3";
  return (
    <div className={`my-4 grid gap-2 sm:gap-3 ${cols}`}>
      {shown.map((img, i) => (
        <Figure key={i} src={img.src} alt={img.alt} onOpen={onOpen} />
      ))}
    </div>
  );
}

export function PlanReport({
  id,
  comments,
  onAdded,
  onUpdated,
  onDeleted,
}: {
  id: string;
  comments: DocComment[];
  onAdded: (c: DocComment) => void;
  onUpdated: (c: DocComment) => void;
  onDeleted: (id: string) => void;
}) {
  const [zoom, setZoom] = useState<Zoom>(null);
  const text = reportOf(id);
  if (!text) return null;

  return (
    <div className="mt-6">
      <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted">{t.report}</h3>
      <CommentableMarkdown
        markdown={text}
        comments={comments}
        post={{ videoId: id }}
        paragraph={(_, node) => galleryOf(node, setZoom)}
        image={planImage}
        components={{ img: ({ src, alt }) => (src ? <Figure src={src} alt={alt ?? ""} onOpen={setZoom} /> : null) }}
        className="rounded-xl border border-border bg-surface p-4 text-[15px] text-foreground sm:p-7"
        onAdded={onAdded}
        onUpdated={onUpdated}
        onDeleted={onDeleted}
      />
      <Lightbox zoom={zoom} onClose={() => setZoom(null)} />
    </div>
  );
}
