/** The progress of one phase: its status, the current note, its PRs and doc commits. */
import { ExternalLink, GitCommitHorizontal, GitPullRequest } from "lucide-react";
import { dateText, t } from "../i18n";
import { safeHref } from "../md/Markdown";
import { STATUS_TONE, type PhaseProgress, type PhasePr } from "./phases";

const PR_TONE: Record<PhasePr["state"], string> = {
  draft: "border-zinc-500/50 text-zinc-300",
  open: "border-emerald-500/50 text-emerald-300",
  merged: "border-violet-500/50 text-violet-300",
  closed: "border-red-500/50 text-red-300",
};

export function PlanPhaseProgress({ progress }: { progress: PhaseProgress | null }) {
  const status = progress?.status ?? "pending";
  const prs = progress?.prs ?? [];
  const commits = progress?.commits ?? [];
  return (
    <section className="mt-6 rounded-xl border border-border bg-surface p-4">
      <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        <span className={`size-2.5 rounded-full ${STATUS_TONE[status]}`} />
        {t.progress(t.phaseStatus[status])}
        {progress ? <span className="font-normal text-muted">{t.progressUpdated(dateText(progress.updatedAt))}</span> : null}
      </h3>
      {progress?.note ? <p className="mt-2 text-sm whitespace-pre-wrap">{progress.note}</p> : null}
      {!progress ? <p className="mt-2 text-sm text-muted">{t.progressNone}</p> : null}

      {prs.length ? (
        <ul className="mt-3 flex flex-col gap-2">
          {prs.map((pr) => (
            <li key={`${pr.repo}#${pr.number}`}>
              <a
                href={safeHref(pr.url)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm hover:bg-surface-raised"
              >
                <GitPullRequest className="size-4 shrink-0 text-muted" />
                <span className="shrink-0 font-semibold tabular-nums">
                  {pr.repo}#{pr.number}
                </span>
                <span className="min-w-0 flex-1 truncate">{pr.title}</span>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${PR_TONE[pr.state]}`}>
                  {t.prState[pr.state]}
                </span>
                <ExternalLink className="size-3.5 shrink-0 text-muted" />
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      {commits.length ? (
        <ul className="mt-3 flex flex-col gap-1 text-sm">
          {commits.map((c) => (
            <li key={`${c.repo}@${c.sha}`} className="flex items-center gap-2 text-muted">
              <GitCommitHorizontal className="size-4 shrink-0" />
              <code className="shrink-0 text-xs">
                {c.repo}@{c.sha.slice(0, 8)}
              </code>
              {safeHref(c.url) ? (
                <a href={safeHref(c.url)} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate text-foreground hover:underline">
                  {c.title}
                </a>
              ) : (
                <span className="min-w-0 truncate text-foreground">{c.title}</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
