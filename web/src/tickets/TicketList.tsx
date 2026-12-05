/**
 * `/tickets`: every ticket, grouped by project. The live ones (open, in progress) first;
 * done and dropped below, folded. "New ticket" opens a form: project, title, body.
 */
import { MessageSquare, Plus, Ticket as TicketIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { getJson, sendJson, ticketAwaitsAgent, ticketIsLive, type PlanSummary, type Ticket } from "../api";
import { dateText, t as words } from "../i18n";
import { errorText, textareaClass } from "../plan/CommentThread";
import { Button } from "../ui/Button";
import { TicketStatusBadge } from "./TicketStatusBadge";

const PROJECT = /^[a-z0-9][a-z0-9-]{0,60}$/;
const inputClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted focus:border-accent focus:outline-none";

function TicketRow({ t, onOpen }: { t: Ticket; onOpen: (n: number) => void }) {
  const live = ticketIsLive(t);
  const replies = t.replies?.length ?? 0;
  return (
    <li>
      <a
        href={`/tickets/${t.number}`}
        onClick={(e) => {
          e.preventDefault();
          onOpen(t.number);
        }}
        className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border px-4 py-3 transition-colors hover:bg-surface-raised ${live ? "bg-surface" : "bg-surface/60"}`}
      >
        <span className="text-sm text-muted">#{t.number}</span>
        <span className={`min-w-0 flex-1 basis-56 font-semibold ${live ? "" : "text-foreground/70"}`}>{t.title}</span>
        <TicketStatusBadge status={t.status} />
        {replies ? (
          <span className="flex items-center gap-1 text-sm text-accent" title={words.comments}>
            <MessageSquare className="size-4" />
            {replies}
          </span>
        ) : null}
        {ticketAwaitsAgent(t) ? <span className="rounded-full border border-amber-500/40 px-2 py-0.5 text-xs text-amber-200">{words.waitingAgent}</span> : null}
        <span className="text-xs text-muted" title={words.updated}>
          {dateText(t.updatedAt)}
        </span>
      </a>
    </li>
  );
}

function ByProject({ tickets, onOpen }: { tickets: Ticket[]; onOpen: (n: number) => void }) {
  const projects = [...new Set(tickets.map((t) => t.project))].sort();
  return projects.map((project) => (
    <section key={project} className="mb-8">
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{project}</h2>
      <ul className="flex flex-col gap-2">
        {tickets
          .filter((t) => t.project === project)
          .map((t) => (
            <TicketRow key={t.number} t={t} onOpen={onOpen} />
          ))}
      </ul>
    </section>
  ));
}

function NewTicket({ projects, onCreated, onCancel }: { projects: string[]; onCreated: (t: Ticket) => void; onCancel: () => void }) {
  const [project, setProject] = useState(projects[0] ?? "");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = PROJECT.test(project) && title.trim().length > 0;

  const create = async () => {
    if (!ok || busy) return;
    setBusy(true);
    setError(null);
    try {
      const t = await sendJson<Ticket>("POST", "/api/tickets", { project, title, body });
      if (t) onCreated(t);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <form
      className="mb-8 flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
    >
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted">
          {words.project} <span className="text-xs">({words.projectHint})</span>
        </span>
        <input
          list="ticket-projects"
          value={project}
          onChange={(e) => setProject(e.target.value.toLowerCase())}
          placeholder="my-project"
          className={inputClass}
        />
        <datalist id="ticket-projects">
          {projects.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted">{words.title}</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted">{words.body}</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={6} className={textareaClass} />
      </label>
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          {words.cancel}
        </Button>
        <Button size="sm" type="submit" disabled={!ok || busy}>
          {busy ? words.creating : words.create}
        </Button>
      </div>
    </form>
  );
}

export function TicketList({ onOpen }: { onOpen: (n: number) => void }) {
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [projects, setProjects] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [showClosed, setShowClosed] = useState(false);

  useEffect(() => {
    let live = true;
    getJson<Ticket[]>("/api/tickets").then(
      (list) => live && setTickets(list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))),
      (err) => live && setError(errorText(err)),
    );
    // The projects the site knows, to offer them in the form.
    getJson<PlanSummary[]>("/api/plans").then(
      (plans) => live && setProjects((have) => [...new Set([...have, ...plans.map((p) => p.project)])].sort()),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);

  const known = [...new Set([...projects, ...(tickets ?? []).map((t) => t.project)])].sort();
  const open = (tickets ?? []).filter(ticketIsLive);
  const closed = (tickets ?? []).filter((t) => !ticketIsLive(t));

  return (
    <main className="mx-auto w-full max-w-[1000px] flex-1 p-4 sm:p-8">
      <header className="mb-6 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="flex items-center gap-2 text-2xl font-bold sm:text-3xl">
            <TicketIcon className="size-7 text-accent" />
            {words.tickets}
          </h1>
          <p className="mt-1 text-sm text-muted">{words.ticketsLead}</p>
        </div>
        {creating ? null : (
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" />
            {words.newTicket}
          </Button>
        )}
      </header>

      {creating ? (
        <NewTicket
          projects={known}
          onCancel={() => setCreating(false)}
          onCreated={(t) => {
            setCreating(false);
            onOpen(t.number);
          }}
        />
      ) : null}

      {error ? <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">{words.homeListError}: {error}</p> : null}
      {tickets && tickets.length === 0 ? <p className="text-sm text-muted">{words.noTickets}</p> : null}
      {tickets && tickets.length > 0 && open.length === 0 ? <p className="mb-8 text-sm text-muted">{words.ticketsNone}</p> : null}

      <ByProject tickets={open} onOpen={onOpen} />

      {closed.length ? (
        <div className="mt-10 border-t border-border pt-6">
          <button type="button" onClick={() => setShowClosed((v) => !v)} className="mb-4 cursor-pointer text-sm font-semibold text-muted hover:text-foreground">
            {words.closedTickets(closed.length)}
          </button>
          {showClosed ? <ByProject tickets={closed} onOpen={onOpen} /> : null}
        </div>
      ) : null}
    </main>
  );
}
