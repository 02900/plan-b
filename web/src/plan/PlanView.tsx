/**
 * A plan's page: a list on the left (its document first, when it has one, then its videos by
 * track) and the entry on the right. A video entry is the narrated player, the phase's
 * progress, its written report and the comments on its lines. The entry on screen is in the
 * URL (`?v=<video id>`, `?v=doc`), so a link opens the page at it.
 */
import { AlertTriangle, ArrowLeft, ChevronDown, FileText, HelpCircle, ListVideo, MessageSquare, SkipBack, SkipForward } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { planVideo } from "../../../engine/timing.ts";
import type { PlanDef, Video } from "../../../engine/types.ts";
import { getJson, type PlanData } from "../api";
import { DocPanel } from "../doc/DocPanel";
import { t } from "../i18n";
import { NarratedPlayer, type PlayerHandle } from "../player/NarratedPlayer";
import { Button } from "../ui/Button";
import { badgesOf, badgeWidth } from "./badges";
import { isBlockComment, isMoment, minutes, openQuestions, type Comment, type DocComment, type MomentComment } from "./comments";
import { commentsUrl, progressOf, setCurrentPlan } from "./current";
import { PlanPhaseProgress } from "./PlanPhaseProgress";
import { PlanReport } from "./PlanReport";
import { PlanVideoComments } from "./PlanVideoComments";
import { CompletedBadge, CompletedBanner, DeletePlanButton } from "./PlanStatus";
import { STATUS_TONE } from "./phases";

const DOC = "doc";
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, "0")}`;

export function PlanView({ planKey, data, onHome, onDeleted }: { planKey: string; data: PlanData; onHome: () => void; onDeleted: (title: string) => void }) {
  // Module state read by the report, the comments and the progress helpers. Set during
  // render: App mounts one PlanView per plan (keyed), so it never mixes two.
  setCurrentPlan(planKey, data);
  const [comments, setComments] = useState<Comment[]>([]);

  useEffect(() => {
    let live = true;
    getJson<Comment[]>(commentsUrl()).then(
      (list) => live && setComments(list),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);

  const plan = data.plan;
  const header = (title: string, extra?: ReactNode) => (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
          {data.project}
          {plan?.status === "completed" ? <CompletedBadge /> : null}
        </p>
        <h1 className="break-words text-2xl font-bold sm:text-3xl">{title}</h1>
        {extra}
      </div>
      <div className="flex items-center gap-2">
        {plan?.status === "completed" ? null : <DeletePlanButton planKey={planKey} title={title} prominent={false} onDeleted={onDeleted} />}
        <Button variant="secondary" onClick={onHome}>
          <ArrowLeft className="size-4" />
          {t.allPlans}
        </Button>
      </div>
    </header>
  );

  if (!plan) {
    return (
      <main className="mx-auto w-full max-w-[900px] flex-1 p-4 sm:p-8">
        {header(planKey)}
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">
          <p className="mb-2 flex items-center gap-2 font-semibold">
            <AlertTriangle className="size-4" />
            {t.planHasErrors}
          </p>
          <ul className="list-disc space-y-1 pl-5 font-mono text-xs">
            {data.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      </main>
    );
  }

  return <PlanBody planKey={planKey} data={data} plan={plan} comments={comments} setComments={setComments} header={header} onDeleted={onDeleted} />;
}

function PlanBody({
  planKey,
  data,
  plan,
  comments,
  setComments,
  header,
  onDeleted,
}: {
  planKey: string;
  data: PlanData;
  plan: PlanDef;
  comments: Comment[];
  setComments: Dispatch<SetStateAction<Comment[]>>;
  header: (title: string, extra?: ReactNode) => ReactNode;
  onDeleted: (title: string) => void;
}) {
  const videos = plan.videos ?? [];
  const hasDoc = data.doc !== null;
  const entries = useMemo(() => [...(hasDoc ? [DOC] : []), ...videos.map((v) => v.id)], [hasDoc, videos]);
  const mediaBase = `/media/${planKey}/`;
  const seconds = useMemo(() => new Map(videos.map((v) => [v.id, planVideo(v).total / 30])), [videos]);
  const total = [...seconds.values()].reduce((a, b) => a + b, 0);
  const tracks = plan.tracks ?? {};
  const trackIds = [...new Set(["0", ...Object.keys(tracks), ...videos.map((v) => v.track)])];
  const colorOf = (track: string) => tracks[track]?.color ?? "#e9eef6";
  const trackName = (id: string) => (id === "0" ? tracks["0"]?.name || t.overview : t.trackName(id, tracks[id]?.name ?? ""));
  const overview = plan.overview ?? "Plan";
  const badges = badgesOf(videos, overview);
  const badgeMinWidth = badgeWidth(videos, badges);

  const [current, setCurrent] = useState(() => {
    const id = new URLSearchParams(window.location.search).get("v");
    return Math.max(0, entries.indexOf(id ?? ""));
  });
  const [autoNext, setAutoNext] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const player = useRef<PlayerHandle>(null);
  const content = useRef<HTMLElement>(null);
  const entry = entries[current] ?? DOC;
  const video: Video | undefined = videos.find((v) => v.id === entry);

  const added = (c: Comment) => setComments((list) => [...list, c]);
  const updated = (c: Comment) => setComments((list) => list.map((x) => (x.id === c.id ? c : x)));
  const deleted = (id: string) => setComments((list) => list.filter((c) => c.id !== id));
  const handlers = { onAdded: added, onUpdated: updated, onDeleted: deleted };

  const open = openQuestions(data.questions, comments);
  const openOf = (id: string) => open.filter((q) => (q.videoId ?? DOC) === id).length;
  const countOf = (id: string) => comments.filter((c) => (id === DOC ? c.videoId === undefined || (isMoment(c) && !videos.some((v) => v.id === c.videoId)) : c.videoId === id)).length;

  const go = (next: number, play = false) => {
    setListOpen(false);
    setAutoPlay(play);
    const index = Math.min(Math.max(next, 0), entries.length - 1);
    setCurrent(index);
    // Replace, not push: App's history tracks the path, and Back leaves the plan.
    const url = new URL(window.location.href);
    url.searchParams.set("v", entries[index]);
    window.history.replaceState(window.history.state, "", url);
    const top = content.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) content.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const badgeOf = (id: string) => (id === DOC ? <FileText className="size-3.5" /> : badges.get(id));
  const docOnly = hasDoc && videos.length === 0;

  const item = (id: string, i: number, color: string, title: string) => {
    const active = i === current;
    const status = id === DOC ? undefined : progressOf(id)?.status;
    return (
      <li key={id}>
        <button
          type="button"
          onClick={() => go(i)}
          aria-current={active ? "true" : undefined}
          className={`flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left text-sm leading-5 transition-colors ${
            active ? "border-accent/60 bg-accent/15 text-foreground" : "border-border bg-surface text-muted hover:bg-surface-raised hover:text-foreground"
          }`}
        >
          <span
            className="flex h-5 shrink-0 items-center justify-center whitespace-nowrap rounded px-1.5 text-center text-xs font-bold leading-5 text-on-track"
            style={{ background: color, minWidth: badgeMinWidth }}
          >
            {badgeOf(id)}
          </span>
          <span className="line-clamp-3 min-w-0 flex-1 break-words" title={title}>
            {title}
          </span>
          <span className="flex h-5 shrink-0 items-center gap-2.5">
            {status ? <span className={`size-2 shrink-0 rounded-full ${STATUS_TONE[status]}`} title={t.phaseStatus[status]} /> : null}
            {openOf(id) ? (
              <span className="flex items-center gap-0.5 text-xs text-amber-200" title={t.questionsOpen}>
                <HelpCircle className="size-3.5" />
                {openOf(id)}
              </span>
            ) : null}
            {countOf(id) ? (
              <span className="flex items-center gap-0.5 text-xs text-accent" title={t.comments}>
                <MessageSquare className="size-3.5" />
                {countOf(id)}
              </span>
            ) : null}
            {id === DOC ? null : <span className="min-w-[4ch] text-right text-xs tabular-nums text-muted">{clock(seconds.get(id) ?? 0)}</span>}
          </span>
        </button>
      </li>
    );
  };

  const summary = videos.length ? <p className="mt-1 text-sm text-muted">{t.planSummary(videos.length, minutes(total))}</p> : plan.summary ? <p className="mt-1 text-sm text-muted">{plan.summary}</p> : null;
  const banner = <CompletedBanner plan={plan}>{<DeletePlanButton planKey={planKey} title={plan.title} prominent onDeleted={onDeleted} />}</CompletedBanner>;
  const docPanel = data.doc !== null ? <DocPanel plan={plan} markdown={data.doc} mediaBase={mediaBase} comments={comments} {...handlers} /> : null;

  if (docOnly) {
    return (
      <main className="mx-auto w-full max-w-[900px] flex-1 p-4 sm:p-8">
        {header(plan.title, summary)}
        {banner}
        {docPanel}
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[1600px] flex-1 p-4 sm:p-8">
      {header(plan.title, summary)}
      {banner}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-6 xl:grid-cols-[340px_minmax(0,1fr)]">
        {/* Below lg the list folds into a bar with the current entry, so the entry comes first. */}
        <button
          type="button"
          onClick={() => setListOpen((o) => !o)}
          aria-expanded={listOpen}
          aria-controls="plan-list"
          className="flex w-full min-w-0 items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2.5 text-left text-sm lg:hidden"
        >
          <ListVideo className="size-4 shrink-0 text-muted" />
          <span className="flex shrink-0 items-center whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-bold text-on-track" style={{ background: video ? colorOf(video.track) : "#e9eef6" }}>
            {badgeOf(entry)}
          </span>
          <span className="line-clamp-2 min-w-0 flex-1 break-words">{video?.title ?? t.docEntry}</span>
          {open.length ? (
            <span className="flex shrink-0 items-center gap-0.5 text-xs text-amber-200" title={t.questionsOpen}>
              <HelpCircle className="size-3.5" />
              {open.length}
            </span>
          ) : null}
          <span className="shrink-0 text-xs tabular-nums text-muted">
            {current + 1} / {entries.length}
          </span>
          <ChevronDown className={`size-4 shrink-0 text-muted transition-transform ${listOpen ? "rotate-180" : ""}`} />
        </button>

        <nav
          id="plan-list"
          className={`${listOpen ? "flex" : "hidden"} min-w-0 flex-col gap-4 lg:sticky lg:top-[calc(5rem+env(safe-area-inset-top))] lg:flex lg:max-h-[calc(100vh-6.5rem-env(safe-area-inset-top))] lg:self-start lg:overflow-y-auto lg:pr-1`}
        >
          {hasDoc ? <ul className="flex flex-col gap-1">{item(DOC, 0, "#e9eef6", t.docEntry)}</ul> : null}
          {trackIds.map((track) => {
            const items = videos.filter((v) => v.track === track);
            if (!items.length) return null;
            return (
              <section key={track}>
                <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wider" style={{ color: colorOf(track) }}>
                  {trackName(track)}
                </h2>
                <ul className="flex flex-col gap-1">{items.map((v) => item(v.id, entries.indexOf(v.id), colorOf(track), v.title))}</ul>
              </section>
            );
          })}
        </nav>

        <section ref={content} className="min-w-0 scroll-mt-20">
          {video ? (
            <>
              <div className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-3 sm:flex-nowrap">
                <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
                  <h2 className="break-words text-xl font-bold sm:text-2xl">
                    <span style={{ color: colorOf(video.track) }}>{badges.get(video.id)}</span>
                    {" · "}
                    {video.title}
                  </h2>
                  <p className="mt-1 text-sm text-muted">{video.tagline}</p>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    {video.track !== "0" ? (
                      <span className="rounded-full border border-border px-2.5 py-1 text-muted">{video.needs?.length ? t.needs(video.needs.join(", ")) : t.needsNone}</span>
                    ) : null}
                    {video.when ? <span className="rounded-full border border-amber-500/40 px-2.5 py-1 text-amber-200">{t.builtWhen(video.when)}</span> : null}
                  </div>
                </div>
                <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
                  <label className="mr-auto flex items-center gap-2 text-sm text-muted sm:mr-2">
                    <input type="checkbox" checked={autoNext} onChange={(e) => setAutoNext(e.target.checked)} />
                    {t.autoNext}
                  </label>
                  <Button variant="secondary" onClick={() => go(current - 1)} disabled={current === 0} aria-label={t.prevVideo} title={t.prevVideo}>
                    <SkipBack className="size-[18px]" />
                  </Button>
                  <Button variant="secondary" onClick={() => go(current + 1)} disabled={current === entries.length - 1} aria-label={t.nextVideo} title={t.nextVideo}>
                    <SkipForward className="size-[18px]" />
                  </Button>
                </div>
              </div>

              <NarratedPlayer
                key={video.id}
                plan={plan}
                videoId={video.id}
                mediaBase={mediaBase}
                autoPlay={autoPlay}
                handle={player}
                onEnded={() => {
                  if (autoNext && current < entries.length - 1) go(current + 1, true);
                }}
              />

              {video.track === "0" ? null : <PlanPhaseProgress progress={progressOf(video.id)} />}

              <PlanReport
                key={`report-${video.id}`}
                id={video.id}
                comments={comments.filter((c): c is DocComment => isBlockComment(c) && c.videoId === video.id)}
                onAdded={added}
                onUpdated={updated}
                onDeleted={deleted}
              />

              <PlanVideoComments
                key={`moments-${video.id}`}
                videoId={video.id}
                player={player}
                comments={comments.filter((c): c is MomentComment => isMoment(c) && c.videoId === video.id)}
                onAdded={added}
                onUpdated={updated}
                onDeleted={deleted}
              />
            </>
          ) : (
            docPanel
          )}
        </section>
      </div>
    </main>
  );
}

