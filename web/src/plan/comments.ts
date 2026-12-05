// The thread shapes the page uses, from shared/threads.ts, and small helpers.

import type { BlockAnchor, Comment, QuoteAnchor } from "../api";
import { t } from "../i18n";

export type { BlockAnchor, BlockKind, BeatAnchor, Comment, Question, QuoteAnchor, Reply } from "../../../shared/threads.ts";
export { awaitsAgent, isAnswered, openQuestions } from "../../../shared/threads.ts";

/** What every thread has, wherever it sits. */
export type ThreadComment = Pick<Comment, "id" | "text" | "images" | "createdAt" | "answer" | "replies">;
/** A comment on a block of a text: the document, or a video's report (`videoId`). */
export type DocComment = Comment & { block: BlockAnchor; quote?: QuoteAnchor };
/** A comment on a moment of a video. */
export type MomentComment = Comment & { videoId: string; at: { scene: number; beat: number } };

export const isMoment = (c: Comment): c is MomentComment => c.videoId !== undefined && c.at !== undefined;
export const isBlockComment = (c: Comment): c is DocComment => c.block !== undefined;

/** A length in whole minutes, at least one. */
export const minutes = (seconds: number): string => t.minutes(Math.max(1, Math.round(seconds / 60)));
