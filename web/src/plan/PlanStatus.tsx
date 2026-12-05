/**
 * A plan's end of life on the page: the "Completed" badge and banner (the status an agent sets
 * with `plan-b status`), and the owner's button that moves the plan to the workspace's trash,
 * with its confirmation. Nothing is deleted from disk: the plan's folder, its threads and their
 * images go to trash/, from where they can be moved back by hand.
 */
import { CheckCircle2, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PlanDef } from "../../../engine/types.ts";
import { deletePlan } from "../api";
import { dateText, t } from "../i18n";
import { Button } from "../ui/Button";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function CompletedBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-400/10 px-2 py-0.5 text-xs font-semibold normal-case tracking-normal text-emerald-200 ${className}`}
    >
      <CheckCircle2 className="size-3.5" />
      {t.completed}
    </span>
  );
}

/** Under a completed plan's title: when, its note, and the prominent trash button. */
export function CompletedBanner({ plan, children }: { plan: Pick<PlanDef, "status" | "completedAt" | "note">; children: ReactNode }) {
  if (plan.status !== "completed") return null;
  return (
    <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-4 py-3">
      <CheckCircle2 className="size-5 shrink-0 text-emerald-300" />
      <div className="min-w-0 flex-1 basis-60 text-sm">
        <p className="font-semibold text-emerald-100">{plan.completedAt ? t.completedOn(dateText(`${plan.completedAt}T12:00:00`)) : t.completedBanner}</p>
        {plan.note ? <p className="mt-0.5 break-words text-emerald-100/80">{plan.note}</p> : null}
      </div>
      {children}
    </div>
  );
}

type Props = { planKey: string; title: string; prominent: boolean; onDeleted: (title: string) => void };

/** Quiet on an open plan, red on a completed one. Opens the confirmation. */
export function DeletePlanButton({ planKey, title, prominent, onDeleted }: Props) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={opener}
        variant={prominent ? "danger" : "ghost"}
        size={prominent ? "md" : "sm"}
        className={prominent ? "" : "text-muted hover:text-red-300"}
        onClick={() => setOpen(true)}
        title={t.moveToTrash}
      >
        <Trash2 className="size-4" />
        {t.moveToTrash}
      </Button>
      {open ? (
        <DeleteDialog
          planKey={planKey}
          title={title}
          onClose={() => {
            setOpen(false);
            opener.current?.focus();
          }}
          onDeleted={onDeleted}
        />
      ) : null}
    </>
  );
}

function DeleteDialog({ planKey, title, onClose, onDeleted }: Omit<Props, "prominent"> & { onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);

  // Escape closes; Tab stays inside the dialog.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        e.preventDefault();
        onClose();
      }
      if (e.key !== "Tab" || !box.current) return;
      const items = [...box.current.querySelectorAll<HTMLElement>("button:not([disabled]), input")];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      } else if (!box.current.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const confirm = async () => {
    if (typed !== planKey) return;
    setBusy(true);
    setError(null);
    try {
      await deletePlan(planKey);
      onDeleted(title);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onClick={() => !busy && onClose()}>
      <div
        ref={box}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-title"
        aria-describedby="delete-body"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl border border-border bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:max-w-lg sm:rounded-2xl"
      >
        <div className="mb-3 flex items-start gap-3">
          <span className="rounded-full bg-red-500/15 p-2 text-red-300">
            <Trash2 className="size-5" />
          </span>
          <h2 id="delete-title" className="min-w-0 flex-1 break-words text-lg font-bold">
            {t.trashTitle}
          </h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label={t.close} className="cursor-pointer rounded p-1 text-muted hover:bg-white/10">
            <X className="size-5" />
          </button>
        </div>
        <div id="delete-body" className="flex flex-col gap-3 text-sm">
          <p className="break-words font-semibold">{title}</p>
          <p className="text-muted">{t.trashLead}</p>
          <label className="flex flex-col gap-1">
            <span>{t.trashTypeKey(planKey)}</span>
            <input
              ref={input}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void confirm();
              }}
              autoComplete="off"
              spellCheck={false}
              className="rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground focus:border-accent focus:outline-none"
            />
          </label>
          {error ? <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-200">{error}</p> : null}
        </div>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t.cancel}
          </Button>
          <Button variant="danger" onClick={() => void confirm()} disabled={busy || typed !== planKey}>
            <Trash2 className="size-4" />
            {busy ? t.trashing : t.moveToTrash}
          </Button>
        </div>
      </div>
    </div>
  );
}
