/**
 * Comments on one video. Focusing the box pauses the player and pins the comment to the line
 * on screen (a beat: scene and line); a comment's marker takes the player back there. A
 * comment can carry images (attachments.tsx). Once the agent has answered, the owner can
 * reply and the thread goes on (CommentThread).
 */
import { MessageSquarePlus } from "lucide-react";
import { useState, type RefObject } from "react";
import type { BeatAnchor } from "../api";
import { t } from "../i18n";
import type { PlayerHandle } from "../player/NarratedPlayer";
import { Button } from "../ui/Button";
import { AttachButton, AttachmentPreviews, dropClass, useAttachments } from "./attachments";
import type { MomentComment } from "./comments";
import { commentsUrl } from "./current";
import { CommentThread, errorText, sendComment, textareaClass } from "./CommentThread";

const label = (at: BeatAnchor) => t.beatOf(at.scene + 1, at.beat + 1);

export function PlanVideoComments({
  videoId,
  player,
  comments,
  onAdded,
  onUpdated,
  onDeleted,
}: {
  videoId: string;
  player: RefObject<PlayerHandle | null>;
  comments: MomentComment[];
  onAdded: (comment: MomentComment) => void;
  onUpdated: (comment: MomentComment) => void;
  onDeleted: (id: string) => void;
}) {
  const [text, setText] = useState("");
  const [at, setAt] = useState<BeatAnchor | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const att = useAttachments();

  const pin = () => {
    const p = player.current;
    if (!p) return;
    p.pause();
    setAt(p.at());
  };

  const submit = async () => {
    const body = text.trim();
    const where = at ?? player.current?.at() ?? { scene: 0, beat: 0 };
    if ((!body && !att.names.length) || busy || att.busy) return;
    setBusy(true);
    setError(null);
    const input = { videoId, at: where, text: body, ...(att.names.length ? { images: att.names } : {}) };
    const failure = await sendComment<MomentComment>("POST", commentsUrl(), input).then(
      (comment) => {
        if (comment) onAdded(comment);
        setText("");
        setAt(null);
        att.sent();
        return null;
      },
      errorText,
    );
    setError(att.recover(failure));
    setBusy(false);
  };

  const sorted = [...comments].sort((a, b) => a.at.scene - b.at.scene || a.at.beat - b.at.beat || a.createdAt.localeCompare(b.createdAt));

  return (
    <section className="mt-6 rounded-xl border border-border bg-surface p-4" data-no-quote="">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <MessageSquarePlus className="size-4" />
        {t.commentsAndQuestions} {comments.length ? <span className="text-muted">({comments.length})</span> : null}
      </h3>

      <div className={`flex flex-col gap-2 ${dropClass(att)}`} {...att.drop}>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={att.onPaste}
          onFocus={() => {
            if (at === null) pin();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void submit();
          }}
          rows={3}
          maxLength={4000}
          placeholder={t.momentPlaceholder}
          aria-label={t.commentsAndQuestions}
          className={textareaClass}
        />
        <AttachmentPreviews att={att} />
        <div className="flex flex-wrap items-center gap-2">
          {at ? <span className="text-sm font-semibold tabular-nums text-foreground">{label(at)}</span> : null}
          <Button variant="ghost" size="sm" onClick={pin}>
            {t.commentHere}
          </Button>
          <AttachButton att={att} />
          <Button className="ml-auto" size="sm" onClick={() => void submit()} disabled={busy || att.busy || (!text.trim() && !att.names.length)}>
            {busy ? t.commenting : t.comment}
          </Button>
        </div>
        {error ? <p className="text-sm text-red-400">{error}</p> : null}
      </div>

      {sorted.length ? (
        <ul className="mt-6 flex flex-col gap-8">
          {sorted.map((c) => (
            <CommentThread
              key={c.id}
              comment={c}
              marker={
                <button
                  type="button"
                  onClick={() => player.current?.seekTo(c.at)}
                  title={t.goTo}
                  className="shrink-0 rounded bg-accent/20 px-2 py-0.5 text-xs font-semibold tabular-nums text-accent hover:bg-accent/30"
                >
                  {label(c.at)}
                </button>
              }
              onUpdated={onUpdated}
              onDeleted={onDeleted}
            />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
