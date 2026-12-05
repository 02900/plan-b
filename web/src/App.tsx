/**
 * Two screens under one fixed header: the list of plans, grouped by project (open plans
 * first, completed ones in their own section below), and one plan (PlanView). The address
 * is `/` or `/p/<project>/<plan>`; the server answers both with this page. The tickets have their own
 * two: the list at `/tickets`, one ticket at `/tickets/<n>`.
 */
import { AlertTriangle, CheckCircle2, FileText, HelpCircle, Languages, MessageSquare, Ticket as TicketIcon, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { getJson, ticketAwaitsAgent, ticketIsLive, type PlanData, type PlanSummary, type Ticket } from "./api";
import { LANG, dateText, setLang, t } from "./i18n";
import { minutes } from "./plan/comments";
import { CompletedBadge } from "./plan/PlanStatus";
import { PlanView } from "./plan/PlanView";
import { TicketList } from "./tickets/TicketList";
import { TicketPage } from "./tickets/TicketPage";

const PLAN_PATH = /^\/p\/([a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*)\/?$/;
const keyOf = (path: string): string | null => PLAN_PATH.exec(path)?.[1] ?? null;
const TICKET_PATH = /^\/tickets\/(\d{1,6})\/?$/;
const ticketOf = (path: string): number | null => {
  const n = TICKET_PATH.exec(path)?.[1];
  return n ? Number(n) : null;
};
const isTicketList = (path: string) => /^\/tickets\/?$/.test(path);
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

function PlanRow({ p, onOpen }: { p: PlanSummary; onOpen: (key: string) => void }) {
  const done = p.status === "completed";
  return (
    <li>
      <a
        href={`/p/${p.key}`}
        onClick={(e) => {
          e.preventDefault();
          onOpen(p.key);
        }}
        className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-border px-4 py-3 transition-colors hover:bg-surface-raised ${done ? "bg-surface/60" : "bg-surface"}`}
      >
        <span className={`min-w-0 flex-1 basis-60 font-semibold ${done ? "text-foreground/80" : ""}`}>{p.title}</span>
        {done ? <CompletedBadge /> : null}
        <span className="flex items-center gap-1 text-sm text-muted">
          {p.hasDoc ? (
            <>
              <FileText className="size-4" />
              {t.document}
              {p.videos ? " · " : ""}
            </>
          ) : null}
          {p.videos ? `${t.videos(p.videos)} · ${minutes(p.seconds)}` : ""}
        </span>
        {p.errors ? (
          <span className="flex items-center gap-1 rounded-full border border-red-500/50 px-2 py-0.5 text-xs text-red-200">
            <AlertTriangle className="size-3.5" />
            {t.planErrors(p.errors)}
          </span>
        ) : null}
        {p.comments ? (
          <span className="flex items-center gap-1 text-sm text-accent" title={t.comments}>
            <MessageSquare className="size-4" />
            {p.comments}
          </span>
        ) : null}
        {p.openQuestions ? (
          <span
            className="flex items-center gap-1 rounded-full border border-amber-400/60 bg-amber-400/10 px-2 py-0.5 text-xs font-semibold text-amber-200"
            title={t.questionsOpen}
          >
            <HelpCircle className="size-3.5" />
            {t.questionsForYou(p.openQuestions)}
          </span>
        ) : null}
        {p.waiting ? (
          <span className="rounded-full border border-amber-500/40 px-2 py-0.5 text-xs text-amber-200">{t.waiting(p.waiting)}</span>
        ) : null}
        <span className="text-xs text-muted" title={done ? t.completed : t.updated}>
          {dateText(done && p.completedAt ? `${p.completedAt}T12:00:00` : p.updatedAt)}
        </span>
        {done && p.note ? <span className="basis-full break-words text-sm text-muted">{p.note}</span> : !done && p.summary ? <span className="basis-full break-words text-sm text-muted">{p.summary}</span> : null}
      </a>
    </li>
  );
}

/** The plans of one list, grouped by project in the order they come, each project's newest update first. */
function ByProject({ plans, onOpen }: { plans: PlanSummary[]; onOpen: (key: string) => void }) {
  const projects = [...new Set(plans.map((p) => p.project))];
  return projects.map((project) => (
    <section key={project} className="mb-8">
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{project}</h2>
      <ul className="flex flex-col gap-2">
        {plans
          .filter((p) => p.project === project)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .map((p) => (
            <PlanRow key={p.key} p={p} onOpen={onOpen} />
          ))}
      </ul>
    </section>
  ));
}

/** The home page's line about the tickets: how many are still to do, and how many wait for the agent. */
function TicketsLine({ tickets, onTickets }: { tickets: Ticket[]; onTickets: () => void }) {
  const live = tickets.filter(ticketIsLive).length;
  const waiting = tickets.filter(ticketAwaitsAgent).length;
  return (
    <a
      href="/tickets"
      onClick={(e) => {
        e.preventDefault();
        onTickets();
      }}
      className="mb-8 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-surface px-4 py-3 transition-colors hover:bg-surface-raised"
    >
      <TicketIcon className="size-5 text-accent" />
      <span className="min-w-0 flex-1 font-semibold">{t.tickets}</span>
      <span className="text-sm text-muted">{live === 0 ? t.ticketsNone : t.ticketsOpen(live)}</span>
      {waiting ? <span className="rounded-full border border-amber-500/40 px-2 py-0.5 text-xs text-amber-200">{t.waiting(waiting)}</span> : null}
    </a>
  );
}

function Home({
  onOpen,
  onTickets,
  deleted,
  onDismiss,
}: {
  onOpen: (key: string) => void;
  onTickets: () => void;
  deleted: string | null;
  onDismiss: () => void;
}) {
  const [plans, setPlans] = useState<PlanSummary[] | null>(null);
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getJson<PlanSummary[]>("/api/plans").then(
      (list) => live && setPlans(list),
      (err) => live && setError(message(err)),
    );
    getJson<Ticket[]>("/api/tickets").then(
      (list) => live && setTickets(list),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);

  const open = (plans ?? []).filter((p) => p.status !== "completed");
  const completed = (plans ?? []).filter((p) => p.status === "completed");

  return (
    <main className="mx-auto w-full max-w-[1000px] flex-1 p-4 sm:p-8">
      <header className="mb-8">
        <h1 className="text-2xl font-bold sm:text-3xl">{t.appName}</h1>
        <p className="mt-1 text-sm text-muted">{t.homeLead}</p>
      </header>

      {deleted ? (
        <p role="status" className="mb-6 flex items-start gap-2 rounded-lg border border-emerald-400/40 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-100">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-300" />
          <span className="min-w-0 flex-1 break-words">
            {t.deletedNotice(deleted)}
          </span>
          <button type="button" onClick={onDismiss} aria-label={t.closeNotice} className="cursor-pointer rounded p-0.5 hover:bg-white/10">
            <X className="size-4" />
          </button>
        </p>
      ) : null}

      {tickets ? <TicketsLine tickets={tickets} onTickets={onTickets} /> : null}

      {error ? <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">{t.homeListError}: {error}</p> : null}
      {plans && plans.length === 0 ? <p className="text-sm text-muted">{t.homeEmpty}</p> : null}
      {plans && plans.length > 0 && open.length === 0 ? <p className="mb-8 text-sm text-muted">{t.homeNoOpen}</p> : null}

      <ByProject plans={open} onOpen={onOpen} />

      {completed.length ? (
        <div className="mt-12 border-t border-border pt-6">
          <h2 className="mb-1 flex items-center gap-2 text-lg font-bold">
            <CheckCircle2 className="size-5 text-emerald-300" />
            {t.completedPlans}
          </h2>
          <p className="mb-5 text-sm text-muted">{t.completedLead}</p>
          <ByProject plans={completed} onOpen={onOpen} />
        </div>
      ) : null}
    </main>
  );
}

function Plan({
  planKey,
  onHome,
  onTitle,
  onDeleted,
}: {
  planKey: string;
  onHome: () => void;
  onTitle: (title: string) => void;
  onDeleted: (title: string) => void;
}) {
  const [data, setData] = useState<PlanData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getJson<PlanData>(`/api/plans/${planKey}`).then(
      (plan) => {
        if (!live) return;
        setData(plan);
        onTitle(plan.plan?.title ?? planKey);
      },
      (err) => live && setError(message(err)),
    );
    return () => {
      live = false;
    };
  }, [planKey, onTitle]);

  if (error) {
    return (
      <main className="mx-auto w-full max-w-[1000px] flex-1 p-4 sm:p-8">
        <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          <code>{planKey}</code>: {error}
        </p>
        <button type="button" onClick={onHome} className="mt-4 cursor-pointer text-sm text-accent underline underline-offset-2">
          {t.allPlans}
        </button>
      </main>
    );
  }
  if (!data) return <main className="flex-1 p-8 text-sm text-muted">{t.loading}</main>;
  return <PlanView planKey={planKey} data={data} onHome={onHome} onDeleted={onDeleted} />;
}

const HOME_TITLE = "Plan B";

/**
 * Always on top: the app's icon, which leads home, and the title of the page on screen.
 * It clears the phone's notch (safe area); the page below starts under it (`HEADER_PAD`).
 */
function AppHeader({ title, onHome, onTickets }: { title: string; onHome: () => void; onTickets: () => void }) {
  return (
    <header className="fixed inset-x-0 top-0 z-40 border-b border-border bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-[1600px] items-center gap-3 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] sm:pr-8 sm:pl-8">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onHome();
          }}
          className="flex shrink-0 items-center gap-2 rounded-lg focus-visible:outline focus-visible:outline-accent"
          aria-label={t.home}
          title={t.allPlans}
        >
          <img src="/icon.svg" alt="" width={32} height={32} className="size-8 rounded-lg" />
        </a>
        <span className="min-w-0 flex-1 truncate font-semibold">{title}</span>
        <a
          href="/tickets"
          onClick={(e) => {
            e.preventDefault();
            onTickets();
          }}
          className="flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-muted hover:bg-surface-raised hover:text-foreground"
          title={t.tickets}
        >
          <TicketIcon className="size-4" />
          <span className="hidden sm:inline">{t.tickets}</span>
        </a>
        <button
          type="button"
          onClick={() => setLang(LANG === "es" ? "en" : "es")}
          className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-muted hover:bg-surface-raised hover:text-foreground"
          title={t.languageTitle}
          aria-label={t.languageTitle}
        >
          <Languages className="size-4" />
          <span className="hidden sm:inline">{t.language}</span>
        </button>
      </div>
    </header>
  );
}

export function App() {
  const [path, setPath] = useState(window.location.pathname);
  const [title, setTitle] = useState(HOME_TITLE);
  // The plan just deleted, for the notice on the home page; any other move clears it.
  const [deleted, setDeleted] = useState<string | null>(null);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = (to: string, notice: string | null = null) => {
    setDeleted(notice);
    window.history.pushState(null, "", to);
    setPath(to);
    window.scrollTo(0, 0);
  };

  const key = keyOf(path);
  const ticket = ticketOf(path);
  const ticketList = isTicketList(path);
  const shown = key || ticket !== null ? title : ticketList ? t.tickets : HOME_TITLE;
  // A new plan or ticket shows "Loading…" until its data names it (onTitle comes later).
  useEffect(() => {
    if (key || ticket !== null) setTitle(t.loading);
  }, [key, ticket]);
  useEffect(() => {
    document.title = shown === HOME_TITLE ? HOME_TITLE : `${shown} · ${HOME_TITLE}`;
  }, [shown]);
  const onTitle = useCallback((title: string) => setTitle(title), []);

  return (
    <>
      <AppHeader title={shown} onHome={() => go("/")} onTickets={() => go("/tickets")} />
      {/* The header's height plus the notch: nothing starts under the header. */}
      <div className="flex flex-1 flex-col pt-[calc(3.5rem+1px+env(safe-area-inset-top))]">
        {key ? (
          <Plan key={key} planKey={key} onHome={() => go("/")} onTitle={onTitle} onDeleted={(title) => go("/", title)} />
        ) : ticket !== null ? (
          <TicketPage key={ticket} number={ticket} onList={() => go("/tickets")} onTitle={onTitle} />
        ) : ticketList ? (
          <TicketList onOpen={(n) => go(`/tickets/${n}`)} />
        ) : (
          <Home onOpen={(k) => go(`/p/${k}`)} onTickets={() => go("/tickets")} deleted={deleted} onDismiss={() => setDeleted(null)} />
        )}
      </div>
    </>
  );
}
