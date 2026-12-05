/**
 * The blocks of a Markdown text a comment can sit on, and how a comment finds its block
 * again after the text changes. Used by the page, the server (which counts the questions) and
 * the CLI, so it imports only the Markdown parser.
 *
 * A block is a heading, a paragraph (one not inside a list item or a quote), a list item,
 * a table, a code block or a quote. Its anchor is its kind, the text of the heading above
 * it (its section), a hash of its plain text and the first characters of that text. The
 * comment keeps the anchor, so it does not depend on where the block is in the file.
 *
 * Finding the block again, in order: the same hash in the same section; the same hash
 * anywhere (the block moved); a block of the same kind in the same section whose text starts
 * the same (the block was edited: the thread is marked so). A comment on a selection also
 * keeps the quoted text: when the block is not found that way, a block of the same section
 * that still holds the quote takes it; when the block is found but the quote is gone, the
 * thread stays on the block, marked. Otherwise the block is gone, and the page shows the
 * thread at the end, never drops it.
 *
 * A question for the owner is a quote that starts with `[!QUESTION]` (as GitHub's alerts):
 *
 *     > [!QUESTION]
 *     > Should the cache live on disk or in memory?
 *
 * It is answered once it has a thread (the owner's comment on it is the answer), or once
 * its answer is written in the text (`written`). An answer is written when a paragraph
 * starts with an answer marker in bold (ANSWER: the word, at most one parenthesis, a colon),
 * in one of two places:
 *
 *   - inside the question's own quote, as a paragraph of its own after the first one:
 *
 *         > [!QUESTION]
 *         > Should the cache live on disk or in memory?
 *         >
 *         > **Decidido** (30-11-2026): on disk.
 *
 *   - in the block right after the quote: a paragraph, or the first paragraph of a quote
 *     that is not a question itself:
 *
 *         **Answer:** (owner, 2026-11-29) on disk.
 *
 * Nothing else counts: not a marker inside the question's first paragraph, nor further
 * down, nor "**Recomendado:**", "Por defecto:" or "Default:", which every question offers.
 * The open ones are counted with isAnswered (shared/threads.ts).
 *
 * A written answer goes with its place, not with the question's text: editing the question
 * leaves it answered (a thread's question opens again, its anchor being a hash of the text);
 * editing the answer so it no longer starts with a marker, or removing it, opens it again.
 *
 * A document whose plan has videos (in plan.json) places one with a
 * paragraph that is only a link to `#video:<id>`:
 *
 *     [Video: how a room is opened](#video:room)
 *
 * The page plays the video there (web/src/doc/DocPanel.tsx); a plain Markdown viewer shows the link's
 * text. Such a paragraph is not a block: nobody comments on it as text. Only a paragraph at
 * the top level of the text places a video; inside a list item or a quote the link is a link.
 */
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import type { BlockAnchor, BlockKind, QuoteAnchor } from "./threads.ts";

export type DocBlock = Omit<BlockAnchor, "question"> & {
  start: number;
  /** A question for the owner (`> [!QUESTION]`). */
  question: boolean;
  /** A question whose answer is written in the text (see ANSWER). */
  written: boolean;
  /** The plain text without any whitespace, to look for a quote in. */
  key: string;
};

/** What this file reads of a Markdown syntax tree node. */
type MdNode = {
  type: string;
  value?: string;
  /** A link's address. */
  url?: string;
  children?: MdNode[];
  position?: { start: { offset?: number } };
};

const KINDS = new Set<string>(["heading", "paragraph", "listItem", "table", "code", "blockquote"]);
/** Children of these are read as separate words: cells, rows, items, paragraphs. */
const SPACED = new Set<string>(["root", "list", "listItem", "blockquote", "table", "tableRow", "tableCell"]);
const EXCERPT = 140;
const PREFIX = 40;
const MARKER = /^\[!QUESTION\][ \t]*\n?/;
/** The words that mark a written answer, in English and Spanish. */
const ANSWER_WORD = "(?:Answer|Answered|Decided|Superseded|Respuesta|Respondida|Respondido|Decidida|Decidido|Reemplazada|Reemplazado)";
/**
 * How a written answer's paragraph starts (its plain text; the paragraph must also start in
 * bold, see answerParagraph). Either the marker word, then at most one parenthesis, then a
 * colon: "**Answer:**", "**Answer (later):**", "**Decidido** (30-11-2026): …",
 * "**Answer**: …". Or a replacement: "**Reemplazada por el banco de efectos.**",
 * "**Superseded by** …". Any other word between the marker and the colon makes it something
 * else: "**Respuesta por defecto:**", "**Answer options:**", "**Decided** items are…",
 * "**Answers:**" and "**Respondiste**" are not answers.
 */
export const ANSWER = new RegExp(`^(?:${ANSWER_WORD}\\s*(?:\\([^()]*\\))?\\s*:|(?:Superseded by|Reemplazada por|Reemplazado por)\\s(?!defecto\\b))`, "u");
/** The bold at the start of an answer's paragraph holds the whole marker word. */
const BOLD_WORD = new RegExp(`^${ANSWER_WORD}(?!\\p{L})`, "u");
/** The address of a link that places one of the document's videos: `#video:<id>`. */
const VIDEO_HREF = /^#video:([A-Za-z0-9-]+)$/;

const normalize = (text: string) => text.replace(/\s+/g, " ").trim();
/** A text with no whitespace at all: how quotes are compared, whatever the line breaks. */
export const squeeze = (text: string) => text.replace(/\s+/g, "");

function plain(node: MdNode): string {
  if (node.type === "text" || node.type === "inlineCode" || node.type === "code") return node.value ?? "";
  if (node.type === "break") return " ";
  return (node.children ?? []).map(plain).join(SPACED.has(node.type) ? " " : "");
}

/** The first text of a quote, when the quote is a question. */
function questionMarker(node: MdNode): MdNode | null {
  if (node.type !== "blockquote") return null;
  const text = node.children?.[0]?.type === "paragraph" ? node.children[0].children?.[0] : undefined;
  return text?.type === "text" && MARKER.test(text.value ?? "") ? text : null;
}

/**
 * A paragraph that starts in bold (`**…**` or `__…__`, the same in Markdown) and whose text
 * starts as ANSWER says. The marker word must be inside the bold.
 */
function answerParagraph(node: MdNode | undefined): boolean {
  if (node?.type !== "paragraph") return false;
  const first = node.children?.[0];
  return first?.type === "strong" && BOLD_WORD.test(plain(first)) && ANSWER.test(plain(node));
}

/** Whether the answer to `question` (a question's quote) is written in the text; `next` is the block after it. */
function writtenAnswer(question: MdNode, next: MdNode | undefined): boolean {
  if ((question.children ?? []).slice(1).some(answerParagraph)) return true;
  if (answerParagraph(next)) return true;
  return next?.type === "blockquote" && questionMarker(next) === null && answerParagraph(next.children?.[0]);
}

/**
 * A remark plugin: marks each question (`data-question` on its quote) and takes the
 * `[!QUESTION]` marker out of its text, so the page shows the question only. The quote keeps
 * its place in the file, so its block is still found by its start.
 */
export function remarkQuestions() {
  return (tree: MdNode) => {
    const visit = (node: MdNode & { data?: { hProperties?: Record<string, unknown> } }) => {
      const marker = questionMarker(node);
      if (marker) {
        marker.value = (marker.value ?? "").replace(MARKER, "");
        node.data = { ...node.data, hProperties: { ...node.data?.hProperties, dataQuestion: "" } };
      }
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}

/** The id of the video a paragraph places (it is only a link to `#video:<id>`), else null. */
function videoOf(node: MdNode): string | null {
  if (node.type !== "paragraph") return null;
  const items = (node.children ?? []).filter((c) => !(c.type === "text" && !(c.value ?? "").trim()));
  return items.length === 1 && items[0].type === "link" ? (VIDEO_HREF.exec(items[0].url ?? "")?.[1] ?? null) : null;
}

const parse = (markdown: string) => unified().use(remarkParse).use(remarkGfm).parse(markdown) as MdNode;

/** The videos a text places, in reading order: the id, and where the paragraph starts in the Markdown. */
export const placedVideosOf = (markdown: string): { id: string; start: number }[] =>
  (parse(markdown).children ?? []).flatMap((node) => {
    const id = videoOf(node);
    const start = node.position?.start.offset;
    return id !== null && start !== undefined ? [{ id, start }] : [];
  });

/** FNV-1a, 32 bits, as 8 hex digits: short, stable, enough to tell blocks apart. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** The text's blocks in reading order. `start` is the block's offset in the Markdown. */
export function blocksOf(markdown: string): DocBlock[] {
  const tree = parse(markdown);
  const blocks: DocBlock[] = [];
  let section = "";
  const walk = (node: MdNode, nested: boolean) => {
    const children = node.children ?? [];
    children.forEach((child, i) => {
      const question = questionMarker(child) !== null;
      const written = question && writtenAnswer(child, children[i + 1]);
      // A question's anchor and text leave the marker out, as the page shows it.
      const raw = KINDS.has(child.type) ? plain(child).replace(question ? MARKER : /^$/, "") : "";
      const text = normalize(raw);
      if (child.type === "heading") section = text.slice(0, 200);
      const start = child.position?.start.offset;
      // A paragraph that places a video (top level only) is the video, not a text to comment on.
      const video = !nested && videoOf(child) !== null;
      if (KINDS.has(child.type) && !(nested && child.type === "paragraph") && !video && start !== undefined) {
        blocks.push({ kind: child.type as BlockKind, section, hash: hash(text), excerpt: text.slice(0, EXCERPT), start, question, written, key: squeeze(raw) });
      }
      if (child.type === "list" || child.type === "listItem" || child.type === "blockquote") {
        walk(child, nested || child.type !== "list");
      }
    });
  };
  walk(tree, false);
  return blocks;
}

/**
 * The questions for the owner in a text, for the counters.
 * `written` when the text holds the answer (isAnswered counts it answered).
 */
export const questionsOf = (markdown: string) =>
  blocksOf(markdown)
    .filter((b) => b.question)
    .map(({ hash, section, excerpt, written }) => ({ hash, section, excerpt, ...(written ? { written: true as const } : {}) }));

/** The anchor a new comment on `block` keeps. */
export const anchorOf = ({ kind, section, hash, excerpt, question }: DocBlock): BlockAnchor => ({
  kind,
  section,
  hash,
  excerpt,
  ...(question ? { question: true as const } : {}),
});

/** What placing needs of a comment. */
type Anchored = { block: BlockAnchor; quote?: QuoteAnchor };

/**
 * `changed`: found by the start of its text, or by its quote: the block was edited.
 * `quoteLost`: on its block, but the quoted text is no longer in it.
 */
export type Placed<C extends Anchored> = { comment: C; changed: boolean; quoteLost: boolean };

/** Each comment on its block (by the block's `start`), and those whose block is gone. */
export function place<C extends Anchored>(blocks: DocBlock[], comments: C[]): { byBlock: Map<number, Placed<C>[]>; lost: C[] } {
  const byBlock = new Map<number, Placed<C>[]>();
  const lost: C[] = [];
  const prefix = (text: string) => text.slice(0, PREFIX);
  for (const comment of comments) {
    const a = comment.block;
    const quote = comment.quote ? squeeze(comment.quote.text) : "";
    const exact = blocks.find((b) => b.hash === a.hash && b.section === a.section) ?? blocks.find((b) => b.hash === a.hash);
    const edited = exact ? undefined : blocks.find((b) => b.kind === a.kind && b.section === a.section && prefix(b.excerpt) === prefix(a.excerpt));
    const byQuote = exact || edited || !quote ? undefined : blocks.find((b) => b.section === a.section && b.key.includes(quote));
    const block = exact ?? edited ?? byQuote;
    if (!block) {
      lost.push(comment);
      continue;
    }
    const placed = { comment, changed: !exact, quoteLost: quote !== "" && !block.key.includes(quote) };
    byBlock.set(block.start, [...(byBlock.get(block.start) ?? []), placed]);
  }
  return { byBlock, lost };
}

const KIND_LABEL: Record<"es" | "en", Record<BlockKind, string>> = {
  es: { heading: "Título", paragraph: "Párrafo", listItem: "Elemento de lista", table: "Tabla", code: "Código", blockquote: "Cita" },
  en: { heading: "Heading", paragraph: "Paragraph", listItem: "List item", table: "Table", code: "Code", blockquote: "Quote" },
};

/** "Paragraph in «Setup»: The first…", for a thread shown away from its block. */
export function describe(a: BlockAnchor, lang: "es" | "en" = "en"): string {
  const where = a.section ? `${lang === "es" ? " en" : " in"} «${a.section}»` : "";
  const text = a.excerpt.length > 90 ? `${a.excerpt.slice(0, 89)}…` : a.excerpt;
  return `${KIND_LABEL[lang][a.kind] ?? a.kind}${where}: ${text}`;
}
