/**
 * `/tickets/<n>`: one ticket. Its body (Markdown), its status (the owner moves it), where it
 * is written down too, and the conversation with the agent: the owner writes as in a
 * comment thread, the agent answers in Markdown. The owner can edit the title and the body,
 * and delete the ticket.
 */
import { ArrowLeft, Check, Copy, Pencil } from "lucide-react";
import { useEffect, useState } from "react";
import { getJson, sendJson, TICKET_STATUSES, ticketAwaitsAgent, type Ticket } from "../api";
import { dateText, t as words } from "../i18n";
import { safeHref } from "../md/Markdown";
import { AgentMessage, DeleteButton, errorText, textareaClass } from "../plan/CommentThread";
import { PlanMarkdown } from "../plan/PlanMarkdown";
import { Button } from "../ui/Button";
import { TicketStatusBadge } from "./TicketStatusBadge";

const isUrl = (s: string) => /^https?:\/\//.test(s);

/** What the copy button puts on the clipboard: enough for an agent to find the ticket (`plan-b tickets show <n>`). */
const ticketReference = (t: Ticket) => words.ticketRef(t.number, t.project, t.title);

function CopyReference({ ticket }: { ticket: Ticket }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(ticketReference(ticket));
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2000);
  };
  return (
    <button
      type="button"
      onClick={() => void copy()}
      title={words.copyRef}
      className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-muted hover:bg-surface-raised hover:text-foreground"
    >
      {state === "copied" ? <Check className="size-3.5 text-emerald-300" /> : <Copy className="size-3.5" />}
      #{ticket.number}
      <span className="text-xs">{state === "copied" ? words.copied : state === "failed" ? "×" : ""}</span>
    </button>
  );
}

function Editor({ ticket, onSaved, onCancel }: { ticket: Ticket; onSaved: (t: Ticket) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(ticket.title);
  const [body, setBody] = useState(ticket.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const t = await sendJson<Ticket>("PATCH", `/api/tickets/${ticket.number}`, { title, body });
      if (t) onSaved(t);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={200}
        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-lg font-semibold focus:border-accent focus:outline-none"
      />
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={12} className={textareaClass} />
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          {words.cancel}
        </Button>
        <Button size="sm" onClick={() => void save()} disabled={busy || !title.trim()}>
          {busy ? words.saving : words.save}
        </Button>
      </div>
    </div>
  );
}

export function TicketPage({ number, onList, onTitle }: { number: number; onList: () => void; onTitle: (title: string) => void }) {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getJson<Ticket>(`/api/tickets/${number}`).then(
      (t) => {
        if (!live) return;
        setTicket(t);
        onTitle(`#${t.number} ${t.title}`);
      },
      (err) => live && setError(errorText(err)),
    );
    return () => {
      live = false;
    };
  }, [number, onTitle]);

  const update = (t: Ticket | null) => {
    if (!t) return;
    setTicket(t);
    onTitle(`#${t.number} ${t.title}`);
  };

  const act = async (fn: () => Promise<Ticket | null>) => {
    setActionError(null);
    try {
      update(await fn());
    } catch (err) {
      setActionError(errorText(err));
    }
  };

  const reply = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    await act(() => sendJson<Ticket>("POST", `/api/tickets/${number}/replies`, { text: body }));
    setText("");
    setBusy(false);
  };

  if (error) {
    return (
      <main className="mx-auto w-full max-w-[900px] flex-1 p-4 sm:p-8">
        <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          #{number}: {error}
        </p>
        <button type="button" onClick={onList} className="mt-4 cursor-pointer text-sm text-accent underline underline-offset-2">
          {words.tickets}
        </button>
      </main>
    );
  }
  if (!ticket) return <main className="flex-1 p-8 text-sm text-muted">{words.loading}</main>;

  return (
    <main className="mx-auto w-full max-w-[900px] flex-1 p-4 sm:p-8">
      <button type="button" onClick={onList} className="mb-4 flex cursor-pointer items-center gap-1 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="size-4" />
        {words.tickets}
      </button>

      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm text-muted">
        <CopyReference ticket={ticket} />
        <span>·</span>
        <span className="font-semibold uppercase tracking-wider">{ticket.project}</span>
        <TicketStatusBadge status={ticket.status} />
        <span>· {words.openedBy(ticket.author === "agent" ? words.agentWord : words.ownerWord, dateText(ticket.createdAt))}</span>
      </div>

      {editing ? (
        <Editor
          ticket={ticket}
          onCancel={() => setEditing(false)}
          onSaved={(t) => {
            update(t);
            setEditing(false);
          }}
        />
      ) : (
        <>
          <div className="mb-4 flex items-start gap-2">
            <h1 className="min-w-0 flex-1 break-words text-2xl font-bold">{ticket.title}</h1>
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label={words.edit}
              title={words.edit}
              className="shrink-0 rounded p-1.5 text-muted hover:bg-surface-raised hover:text-foreground"
            >
              <Pencil className="size-4" />
            </button>
            <DeleteButton label={words.deleteTicket} onConfirm={() => void sendJson("DELETE", `/api/tickets/${number}`).then(onList, (err: unknown) => setActionError(errorText(err)))} />
          </div>
          {ticket.body ? (
            <div className="rounded-lg border border-border bg-surface px-4 py-3 text-sm">
              <PlanMarkdown text={ticket.body} />
            </div>
          ) : (
            null
          )}
        </>
      )}

      {ticket.source ? (
        <p className="mt-3 break-words text-sm text-muted">
          {words.alsoIn}:{" "}
          {isUrl(ticket.source) ? (
            <a href={safeHref(ticket.source)} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">
              {ticket.source}
            </a>
          ) : (
            <code className="rounded bg-surface-raised px-1 py-0.5 font-mono text-[0.85em]">{ticket.source}</code>
          )}
        </p>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted">{words.status}:</span>
        {TICKET_STATUSES.map((s) => (
          <Button
            key={s}
            size="sm"
            variant={ticket.status === s ? "primary" : "secondary"}
            aria-pressed={ticket.status === s}
            onClick={() => {
              if (ticket.status !== s) void act(() => sendJson<Ticket>("PATCH", `/api/tickets/${number}`, { status: s }));
            }}
          >
            {words.ticketStatus[s]}
          </Button>
        ))}
      </div>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-bold">{words.comments}</h2>
        <div className="flex flex-col gap-1">
          {(ticket.replies ?? []).map((r) =>
            r.author === "agent" ? (
              <AgentMessage key={r.id} text={r.text} />
            ) : (
              <div key={r.id} className="mt-2 flex items-start gap-2 rounded-md border-l-2 border-border bg-surface px-3 py-2 text-sm">
                <div className="min-w-0 flex-1 whitespace-pre-wrap">
                  <span className="mb-1 block text-xs font-semibold text-muted">{words.you} · {dateText(r.createdAt)}</span>
                  {r.text}
                </div>
                <DeleteButton
                  label={words.deleteReplyLabel}
                  onConfirm={() => void act(() => sendJson<Ticket>("DELETE", `/api/tickets/${number}/replies?id=${encodeURIComponent(r.id)}`))}
                />
              </div>
            ),
          )}
          {(ticket.replies ?? []).length === 0 ? null : null}
        </div>
        <div className="mt-4 flex flex-col gap-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void reply();
            }}
            rows={3}
            maxLength={4000}
            placeholder={words.replyToAgent}
            aria-label={words.replyToAgent}
            className={textareaClass}
          />
          <div className="flex items-center justify-end gap-3">
            {ticketAwaitsAgent(ticket) ? <span className="text-xs text-muted">{words.waitingForAgent}</span> : null}
            <Button size="sm" onClick={() => void reply()} disabled={busy || !text.trim()}>
              {busy ? words.sending : words.send}
            </Button>
          </div>
        </div>
        {actionError ? <p className="mt-2 text-sm text-red-400">{actionError}</p> : null}
      </section>
    </main>
  );
}
