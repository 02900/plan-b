/**
 * A plan's document (doc.md), read and commented on by block or by selection
 * (CommentableMarkdown). A paragraph that is only a link to `#video:<id>` plays that video of
 * the plan there, narrated, with its own comments on its lines (DocVideo).
 */
import { AlertTriangle, MessageSquare, MessageSquarePlus, Play } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { placedVideosOf } from "../../../shared/blocks.ts";
import { planVideo } from "../../../engine/timing.ts";
import type { PlanDef, Video } from "../../../engine/types.ts";
import { t } from "../i18n";
import { NarratedPlayer, type PlayerHandle } from "../player/NarratedPlayer";
import { minutes, type Comment, type DocComment, type MomentComment, isBlockComment, isMoment } from "../plan/comments";
import { galleryOf, planImage, Figure, Lightbox, type Zoom } from "../plan/PlanReport";
import { PlanVideoComments } from "../plan/PlanVideoComments";
import { CommentableMarkdown } from "./CommentableMarkdown";

type Handlers = { onAdded: (c: Comment) => void; onUpdated: (c: Comment) => void; onDeleted: (id: string) => void };

export function DocPanel({
  plan,
  markdown,
  mediaBase,
  comments,
  ...handlers
}: { plan: PlanDef; markdown: string; mediaBase: string; comments: Comment[] } & Handlers) {
  const [zoom, setZoom] = useState<Zoom>(null);
  const videos = plan.videos ?? [];
  // The paragraphs that place a video, by where they start in the Markdown.
  const placed = useMemo(() => new Map(placedVideosOf(markdown).map((v) => [v.start, v.id])), [markdown]);

  return (
    <>
      <p className="mb-4 flex items-center gap-2 text-sm text-muted">
        <MessageSquarePlus className="size-4 shrink-0" />
        {t.docHint}
      </p>
      <CommentableMarkdown
        markdown={markdown}
        comments={comments.filter((c): c is DocComment => isBlockComment(c) && c.videoId === undefined)}
        paragraph={(_, node) => {
          const id = placed.get(node.position?.start.offset ?? -1);
          if (id === undefined) return galleryOf(node, setZoom);
          const video = videos.find((v) => v.id === id);
          if (!video) return <MissingVideo id={id} />;
          return (
            <DocVideo
              plan={plan}
              video={video}
              mediaBase={mediaBase}
              comments={comments.filter((c): c is MomentComment => isMoment(c) && c.videoId === id)}
              {...handlers}
            />
          );
        }}
        image={planImage}
        components={{ img: ({ src, alt }) => (src ? <Figure src={src} alt={alt ?? ""} onOpen={setZoom} /> : null) }}
        className="rounded-xl border border-border bg-surface p-4 text-[15px] text-foreground sm:p-7"
        onAdded={handlers.onAdded}
        onUpdated={(c) => handlers.onUpdated(c)}
        onDeleted={handlers.onDeleted}
      />
      <Lightbox zoom={zoom} onClose={() => setZoom(null)} />
    </>
  );
}

function DocVideo({ plan, video, mediaBase, comments, onAdded, onUpdated, onDeleted }: { plan: PlanDef; video: Video; mediaBase: string; comments: MomentComment[] } & Handlers) {
  const player = useRef<PlayerHandle>(null);
  const [open, setOpen] = useState(false);
  const shown = open || comments.length > 0;
  const seconds = useMemo(() => planVideo(video).total / 30, [video]);

  return (
    <figure id={`video-${video.id}`} data-no-quote="" className="my-6 scroll-mt-24">
      <NarratedPlayer plan={plan} videoId={video.id} mediaBase={mediaBase} handle={player} />
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex min-w-0 flex-1 basis-56 items-baseline gap-2 font-semibold">
          <Play className="size-3.5 shrink-0 translate-y-0.5 fill-current text-accent" />
          <span className="min-w-0 break-words">{video.title}</span>
        </span>
        <span className="shrink-0 text-xs tabular-nums text-muted">{minutes(seconds)}</span>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={shown}
          className="flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs text-muted hover:bg-surface-raised hover:text-foreground"
        >
          <MessageSquare className="size-3.5" />
          {t.commentsAndQuestions}
          {comments.length ? ` (${comments.length})` : ""}
        </button>
      </figcaption>
      {video.tagline ? <p className="mt-1 text-sm text-muted">{video.tagline}</p> : null}
      {shown ? (
        <PlanVideoComments
          videoId={video.id}
          player={player}
          comments={comments}
          onAdded={onAdded}
          onUpdated={(c) => onUpdated(c)}
          onDeleted={onDeleted}
        />
      ) : null}
    </figure>
  );
}

/** A link to `#video:<id>` that names no video of the plan: said, never hidden. */
function MissingVideo({ id }: { id: string }) {
  return (
    <p className="my-4 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
      <AlertTriangle className="size-4 shrink-0" />
      <span>{t.missingVideo(id)}</span>
    </p>
  );
}
