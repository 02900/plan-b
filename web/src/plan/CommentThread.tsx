/**
 * One comment thread, the same on a video and on a document: the comment, the agent's
 * answers (Markdown, PlanMarkdown), the user's replies as typed, replying once the agent
 * has answered, and deleting. The user's comment and replies may carry images
 * (attachments.tsx), shown under their text. `marker` is what the thread is pinned to: a
 * video's moment, or a note about a document's block; `header` goes above the comment (a
 * quoted selection).
 */
import { CornerDownRight, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { sendJson } from "../api";
import { Button } from "../ui/Button";
import { AttachButton, AttachmentPreviews, dropClass, MessageImages, useAttachments } from "./attachments";
import { t } from "../i18n";
import { awaitsAgent, type Reply, type ThreadComment } from "./comments";
import { commentsUrl } from "./current";
import { PlanMarkdown } from "./PlanMarkdown";

export const sendComment = sendJson;

export const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

export const textareaClass =
  "w-full resize-y rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted focus:border-accent focus:outline-none";

export function DeleteButton({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return confirming ? (
    <span className="flex shrink-0 gap-1">
      <Button
        variant="danger"
        size="sm"
        onClick={() => {
          setConfirming(false);
          onConfirm();
        }}
      >
        {t.delete}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
        {t.no}
      </Button>
    </span>
  ) : (
    <button
      type="button"
      onClick={() => setConfirming(true)}
      aria-label={label}
      title={label}
      className="shrink-0 rounded p-1 text-muted hover:bg-surface-raised hover:text-foreground"
    >
      <Trash2 className="size-4" />
    </button>
  );
}

export function AgentMessage({ text }: { text: string }) {
  return (
    <div className="mt-2 min-w-0 rounded-md border-l-2 border-accent bg-accent/10 px-3 py-2 text-sm">
      <span className="mb-1 block text-xs font-semibold text-accent">{t.agentAnswer}</span>
      <PlanMarkdown text={text} />
    </div>
  );
}

function UserReply({ reply, onDelete }: { reply: Reply; onDelete: () => void }) {
  return (
    <div className="mt-2 flex items-start gap-2 rounded-md border-l-2 border-border bg-surface px-3 py-2 text-sm">
      <div className="min-w-0 flex-1 whitespace-pre-wrap">
        <span className="mb-1 block text-xs font-semibold text-muted">{t.yourReply}</span>
        {reply.text}
        <MessageImages images={reply.images} />
      </div>
      <DeleteButton label={t.deleteReplyLabel} onConfirm={onDelete} />
    </div>
  );
}

export function CommentThread<T extends ThreadComment>({
  comment,
  marker,
  header,
  onUpdated,
  onDeleted,
}: {
  comment: T;
  marker?: ReactNode;
  header?: ReactNode;
  onUpdated: (comment: T) => void;
  onDeleted: (id: string) => void;
}) {
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const att = useAttachments();
  const replies = comment.replies ?? [];
  const waiting = replies.length > 0 && awaitsAgent(comment);

  const reply = async () => {
    const body = text.trim();
    if ((!body && !att.names.length) || busy || att.busy) return;
    setBusy(true);
    setError(null);
    const input = { parentId: comment.id, text: body, ...(att.names.length ? { images: att.names } : {}) };
    const failure = await sendComment<T>("POST", commentsUrl(), input).then(
      (updated) => {
        if (updated) onUpdated(updated);
        setText("");
        att.sent();
        setReplying(false);
        return null;
      },
      errorText,
    );
    setError(att.recover(failure));
    setBusy(false);
  };

  /** Closes the reply box; the images attached to it are dropped. */
  const cancel = () => {
    att.discard();
    setReplying(false);
  };

  const removeReply = (replyId: string) => {
    const url = `${commentsUrl()}?id=${encodeURIComponent(comment.id)}&replyId=${encodeURIComponent(replyId)}`;
    void sendComment<T>("DELETE", url).then(
      (updated) => {
        if (updated) onUpdated(updated);
      },
      (err: unknown) => setError(t.couldNotDelete(errorText(err))),
    );
  };

  const removeComment = () => {
    void sendComment<T>("DELETE", `${commentsUrl()}?id=${encodeURIComponent(comment.id)}`).then(
      () => onDeleted(comment.id),
      (err: unknown) => {
        if (errorText(err) === "not found") onDeleted(comment.id);
        else setError(t.couldNotDelete(errorText(err)));
      },
    );
  };

  return (
    <li className="rounded-lg border border-border bg-background p-3">
      {header}
      <div className="flex items-start gap-3">
        {marker}
        <div className="min-w-0 flex-1">
          {comment.text ? <p className="whitespace-pre-wrap text-sm">{comment.text}</p> : null}
          <MessageImages images={comment.images} />
        </div>
        <DeleteButton label={t.deleteCommentLabel} onConfirm={removeComment} />
      </div>

      {comment.answer ? (
        <div className="mt-1 ml-6 sm:ml-10">
          <AgentMessage text={comment.answer} />
          {replies.map((r) =>
            r.author === "agent" ? (
              <AgentMessage key={r.id} text={r.text} />
            ) : (
              <UserReply key={r.id} reply={r} onDelete={() => removeReply(r.id)} />
            ),
          )}
          {replying ? (
            <div className={`mt-2 flex flex-col gap-2 ${dropClass(att)}`} {...att.drop}>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                onPaste={att.onPaste}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void reply();
                  if (e.key === "Escape") cancel();
                }}
                autoFocus
                rows={3}
                maxLength={4000}
                placeholder={t.replyToAgent}
                className={textareaClass}
              />
              <AttachmentPreviews att={att} />
              <div className="flex flex-wrap justify-end gap-2">
                <AttachButton att={att} />
                <Button variant="ghost" size="sm" className="ml-auto" onClick={cancel}>
                  {t.cancel}
                </Button>
                <Button size="sm" onClick={() => void reply()} disabled={busy || att.busy || (!text.trim() && !att.names.length)}>
                  {busy ? t.sending : t.reply}
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-2 flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => setReplying(true)}>
                <CornerDownRight className="size-4" />
                {t.reply}
              </Button>
              {waiting ? <span className="text-xs text-muted">{t.waitingForAgent}</span> : null}
            </div>
          )}
        </div>
      ) : null}
      {error ? <p className="mt-2 text-sm text-red-400">{error}</p> : null}
    </li>
  );
}
