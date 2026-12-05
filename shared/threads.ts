// The shapes of threads and tickets, shared by the server, the page and the agent's CLI.

/** One message in a thread after the first answer: by the owner (`user`) or by the agent. */
export type Reply = {
  id: string;
  author: 'user' | 'agent';
  text: string;
  /** The owner's images (IMAGE_NAME). Only the owner's messages have them. */
  images?: string[];
  createdAt: string;
};

/** Kinds of Markdown block a comment can sit on (the syntax tree's names). */
export type BlockKind = 'heading' | 'paragraph' | 'listItem' | 'table' | 'code' | 'blockquote';

/**
 * Where a comment on a text sits: the block's kind, the heading of its section, a hash of
 * the block's text and the start of that text (shared/blocks.ts).
 */
export type BlockAnchor = { kind: BlockKind; section: string; hash: string; excerpt: string; question?: true };

/**
 * A comment on a selection: the text as selected, a few characters on each side of it and
 * where it started, all in the block's text without whitespace (web/src/doc/quotes.ts).
 */
export type QuoteAnchor = { text: string; prefix: string; suffix: string; offset: number };

/** A moment of a video: a narration beat of a scene. */
export type BeatAnchor = { scene: number; beat: number };

/**
 * A thread. It sits on a moment of a video (`videoId`, `at`), on a block of the document
 * (`block`), or on a block of a video's report (`videoId`, `block`); `quote` when it is on
 * a selection inside the block. `answer` is the agent's first answer; the conversation then
 * goes on in `replies`, oldest first.
 */
export type Comment = {
  id: string;
  videoId?: string;
  at?: BeatAnchor;
  block?: BlockAnchor;
  quote?: QuoteAnchor;
  /** May be empty when the comment has images. */
  text: string;
  images?: string[];
  createdAt: string;
  answer: string | null;
  replies?: Reply[];
};

/** True when the last word in the thread is the owner's. */
export function awaitsAgent(c: Pick<Comment, 'answer' | 'replies'>): boolean {
  const last = c.replies?.at(-1);
  return last ? last.author === 'user' : c.answer === null;
}

/** A question for the owner in a text (`> [!QUESTION]`, shared/blocks.ts); a report's carries its videoId. */
export type Question = { hash: string; section: string; excerpt: string; videoId?: string; written?: true };

/**
 * Answered when its answer is written in the text (`written`, see shared/blocks.ts) or when it
 * has a thread: the owner's comment on its block is the answer.
 */
export const isAnswered = (q: Pick<Question, 'hash' | 'videoId' | 'written'>, threads: Pick<Comment, 'block' | 'videoId'>[]) =>
  q.written === true || threads.some((c) => c.block?.hash === q.hash && (c.videoId ?? '') === (q.videoId ?? ''));

export const openQuestions = <Q extends Pick<Question, 'hash' | 'videoId' | 'written'>>(questions: Q[], threads: Pick<Comment, 'block' | 'videoId'>[]) =>
  questions.filter((q) => !isAnswered(q, threads));

export type TicketStatus = 'open' | 'in-progress' | 'done' | 'dropped';
export const TICKET_STATUSES: TicketStatus[] = ['open', 'in-progress', 'done', 'dropped'];

/** Work on a project that no plan holds, with its conversation. */
export type Ticket = {
  number: number;
  project: string;
  title: string;
  body: string;
  status: TicketStatus;
  author: 'user' | 'agent';
  /** Where the work is also written down: a path or a URL. */
  source: string | null;
  createdAt: string;
  updatedAt: string;
  replies?: Reply[];
};

/** Open or in progress. */
export const ticketIsLive = (t: Pick<Ticket, 'status'>) => t.status === 'open' || t.status === 'in-progress';

/** A live ticket whose last word is the owner's. */
export function ticketAwaitsAgent(t: Ticket): boolean {
  if (!ticketIsLive(t)) return false;
  const last = t.replies?.at(-1);
  return last ? last.author === 'user' : t.author === 'user';
}
