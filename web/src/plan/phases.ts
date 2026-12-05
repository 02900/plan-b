// Colours of a phase's progress; the labels are in i18n.ts.

import type { PhaseStatus } from "../api";

export type { PhaseCommit, PhasePr, PhaseProgress, PhaseStatus } from "../api";

/** Tailwind classes of a status dot or chip. */
export const STATUS_TONE: Record<PhaseStatus, string> = {
  pending: "bg-zinc-500",
  "in-progress": "bg-amber-400",
  done: "bg-emerald-400",
  dropped: "bg-red-400",
};
