// What the server sends the page and the CLI. The server builds these from the plan folders
// (server/plans.ts); keep the two in step.

import type { PlanDef } from '../engine/types.ts';
import type { Question } from './threads.ts';

export type PhaseStatus = 'pending' | 'in-progress' | 'done' | 'dropped';

/** A pull request of a phase, as written in phases.json. */
export type PhasePr = { repo: string; number: number; title: string; state: 'draft' | 'open' | 'merged' | 'closed'; url: string };
export type PhaseCommit = { repo: string; sha: string; title: string; url?: string };

/** A phase's progress (phases.json, by video id). */
export type PhaseProgress = {
  status: PhaseStatus;
  /** One line: what is happening now, or what came out of it. */
  note?: string;
  updatedAt: string;
  prs?: PhasePr[];
  commits?: PhaseCommit[];
};

/** One plan, as its page reads it. */
export type PlanData = {
  key: string;
  /** The project's name as shown: plan.json's `project`, else the folder's name. */
  project: string;
  /** Null when plan.json has errors: the page lists `errors` instead. */
  plan: PlanDef | null;
  errors: string[];
  /** doc.md, when the plan has one. */
  doc: string | null;
  /** Markdown per video id, from reports/<id>.md. */
  reports: Record<string, string>;
  phases: Record<string, PhaseProgress>;
  /** The questions for the owner in the document and the reports (a report's carry its videoId). */
  questions: Question[];
  updatedAt: string;
};

/** One row of the home page. */
export type PlanSummary = {
  key: string;
  project: string;
  title: string;
  summary: string | null;
  videos: number;
  /** About how long its videos take, from the narration's estimate. */
  seconds: number;
  hasDoc: boolean;
  errors: number;
  status: 'open' | 'completed';
  completedAt: string | null;
  note: string | null;
  updatedAt: string;
  comments: number;
  waiting: number;
  questions: number;
  openQuestions: number;
};
