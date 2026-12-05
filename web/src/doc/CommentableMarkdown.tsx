/**
 * Markdown the owner comments on: a document, or a video's written report. A tap or a
 * click on a block (heading, paragraph, list item, table, code, quote) selects it and opens
 * a box to comment on it; selecting text inside one block offers "Comentar selección", and
 * the comment keeps the quote, painted in the text. Threads show under their block, with the
 * same replies and deleting as on a video (CommentThread); a thread whose block is gone is
 * listed at the end. Questions for the owner (`> [!QUESTION]`) stand out, with a list of
 * them on top. Blocks and anchors: shared/blocks.ts; quotes: quotes.ts.
 */
import { AlertTriangle, CheckCircle2, HelpCircle, MessageSquareQuote } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ElementType,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { AttachButton, AttachmentPreviews, dropClass, useAttachments } from "../plan/attachments";
import { CommentThread, errorText, sendComment, textareaClass } from "../plan/CommentThread";
import { LANG, t } from "../i18n";
import { Markdown, type Components, type ElementProps, type MdNode } from "../md/Markdown";
import { isAnswered, type DocComment, type QuoteAnchor } from "../plan/comments";
import { commentsUrl } from "../plan/current";
import { Button } from "../ui/Button";
import { anchorOf, blocksOf, describe, place, remarkQuestions, type DocBlock, type Placed } from "../../../shared/blocks.ts";
import { captureQuote, findQuote, NO_QUOTE, paintQuotes } from "./quotes";

/** The block whose comment box is open, and the selection it is about, if any. */
type Selected = { start: number; quote?: QuoteAnchor };

type Ctx = {
  blockAt: Map<number, DocBlock>;
  threadsOf: (start: number) => Placed<DocComment>[];
  answered: (block: DocBlock) => boolean;
  selected: Selected | null;
  select: (s: Selected | null) => void;
  /** Sent with each new comment besides its block: a report's `videoId`. */
  post: Post;
  /**
   * Renders a paragraph some other way (a report's image gallery, a document's video), or
   * null. Its node's start is the paragraph's offset in the Markdown.
   */
  paragraph?: (children: ReactNode, node: MdNode) => ReactNode | null;
  onAdded: (c: DocComment) => void;
  onUpdated: (c: DocComment) => void;
  onDeleted: (id: string) => void;
};

/**
 * What a new comment carries besides its block. A video's report sets `videoId` (the
 * report's id): its threads carry it, and so do its questions in the published plan, so
 * isAnswered matches them by it. A document sets nothing.
 */
type Post = { videoId?: string };

const MdContext = createContext<Ctx | null>(null);
const QUESTIONS = remarkQuestions();

function QuoteLine({ quote, lost }: { quote: QuoteAnchor; lost?: boolean }) {
  return (
    <blockquote className="mb-2 border-l-2 border-yellow-400/70 pl-2 text-xs text-muted">
      <span className="line-clamp-4 whitespace-pre-wrap italic">“{quote.text}”</span>
      {lost ? <span className="mt-0.5 block not-italic text-amber-200">{t.quoteGone}</span> : null}
    </blockquote>
  );
}

function Composer({ block, quote, onDone }: { block: DocBlock; quote?: QuoteAnchor; onDone: () => void }) {
  const ctx = useContext(MdContext)!;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Images left in the box when it closes are removed (useAttachments).
  const att = useAttachments();

  const submit = async () => {
    const body = text.trim();
    if ((!body && !att.names.length) || busy || att.busy) return;
    setBusy(true);
    setError(null);
    const images = att.names.length ? { images: att.names } : {};
    const input = { ...ctx.post, block: anchorOf(block), ...(quote ? { quote } : {}), text: body, ...images };
    const failure = await sendComment<DocComment>("POST", commentsUrl(), input).then(
      (comment) => {
        if (comment) ctx.onAdded(comment);
        att.sent();
        onDone();
        return null;
      },
      errorText,
    );
    setError(att.recover(failure));
    setBusy(false);
  };

  return (
    <div className={`mt-2 flex flex-col gap-2 rounded-lg border border-accent/40 bg-surface p-3 ${dropClass(att)}`} {...att.drop}>
      {quote ? <QuoteLine quote={quote} /> : null}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onPaste={att.onPaste}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void submit();
          if (e.key === "Escape") onDone();
        }}
        autoFocus
        rows={3}
        maxLength={4000}
        placeholder={
          quote ? t.quotePlaceholder : block.question ? t.answerPlaceholder : t.blockPlaceholder
        }
        className={textareaClass}
      />
      <AttachmentPreviews att={att} />
      <div className="flex flex-wrap justify-end gap-2">
        <AttachButton att={att} />
        <Button variant="ghost" size="sm" className="ml-auto" onClick={onDone}>
          {t.cancel}
        </Button>
        <Button size="sm" onClick={() => void submit()} disabled={busy || att.busy || (!text.trim() && !att.names.length)}>
          {busy ? t.commenting : block.question && !quote ? t.answer : t.comment}
        </Button>
      </div>
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
    </div>
  );
}

function Threads({ threads }: { threads: Placed<DocComment>[] }) {
  const ctx = useContext(MdContext)!;
  if (!threads.length) return null;
  return (
    <ul className="mt-2 mb-4 flex flex-col gap-3 text-[15px]">
      {threads.map(({ comment, changed, quoteLost }) => (
        <CommentThread
          key={comment.id}
          comment={comment}
          header={comment.quote ? <QuoteLine quote={comment.quote} lost={quoteLost} /> : null}
          marker={
            changed ? (
              <span
                className="shrink-0 rounded border border-amber-500/40 px-1.5 py-0.5 text-[11px] text-amber-200"
                title={t.commentedOn(describe(comment.block, LANG))}
              >
                {t.blockChanged}
              </span>
            ) : null
          }
          onUpdated={ctx.onUpdated}
          onDeleted={ctx.onDeleted}
        />
      ))}
    </ul>
  );
}

/**
 * One commentable block: its content (a tap selects it; `data-block` is where a selection
 * is looked for), then its threads and, when selected, the box to comment. `as` is the
 * element that holds it all (`li` for a list item).
 */
function Block({ block, as: As = "div", children }: { block: DocBlock; as?: ElementType; children: ReactNode }) {
  const ctx = useContext(MdContext)!;
  const selected = ctx.selected?.start === block.start ? ctx.selected : null;
  const threads = ctx.threadsOf(block.start);

  const toggle = (e: MouseEvent) => {
    e.stopPropagation();
    // A link is followed, and selecting text offers its own button instead.
    if ((e.target as HTMLElement).closest("a")) return;
    if (window.getSelection()?.toString()) return;
    ctx.select(selected ? null : { start: block.start });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    e.stopPropagation();
    ctx.select(selected ? null : { start: block.start });
  };

  return (
    <As className="relative">
      <div
        data-block={block.start}
        onClick={toggle}
        onKeyDown={onKey}
        tabIndex={0}
        aria-expanded={selected !== null}
        title={selected ? undefined : block.question ? t.answerThis : t.commentThis}
        className={`-mx-2 cursor-pointer rounded-md px-2 transition-colors focus-visible:outline focus-visible:outline-accent ${
          selected ? "bg-accent/10 ring-1 ring-accent/50" : "hover:bg-surface-raised/60"
        } ${threads.length && !block.question ? "border-l-2 border-accent/70" : ""}`}
      >
        {children}
      </div>
      <div data-no-quote="">
        <Threads threads={threads} />
        {selected ? <Composer key={selected.quote?.text ?? ""} block={block} quote={selected.quote} onDone={() => ctx.select(null)} /> : null}
      </div>
    </As>
  );
}

/** A question for the owner: a box that says whether it waits for an answer. */
function QuestionBox({ block, children }: { block: DocBlock; children: ReactNode }) {
  const ctx = useContext(MdContext)!;
  const done = ctx.answered(block);
  // Answered in the text only: its answer is the paragraph under it, not a thread here.
  const inText = done && block.written && !ctx.threadsOf(block.start).length;
  return (
    <div
      id={`q-${block.hash}`}
      className={`my-3 scroll-mt-24 rounded-lg border-2 px-3 py-2 ${done ? "border-emerald-500/40 bg-emerald-500/5" : "border-amber-400/70 bg-amber-400/10"}`}
    >
      <p className={`mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${done ? "text-emerald-300" : "text-amber-200"}`}>
        {done ? <CheckCircle2 className="size-4" /> : <HelpCircle className="size-4" />}
        {inText ? t.answeredInText : done ? t.answered : t.needsAnswer}
      </p>
      <div className="text-foreground">{children}</div>
    </div>
  );
}

type NodeProps = Pick<ElementProps, "node" | "children">;

/** A Markdown element that is commentable when its start is a block's start. */
function commentable(tag: ElementType, className: string, as?: ElementType) {
  return function Element({ node, children }: NodeProps) {
    const ctx = useContext(MdContext)!;
    const Tag = tag;
    const block = ctx.blockAt.get(node?.position?.start.offset ?? -1);
    if (!block) return <Tag className={className}>{children}</Tag>;
    if (as === "li") {
      return (
        <Block block={block} as="li">
          {children}
        </Block>
      );
    }
    if (block.question) {
      return (
        <Block block={block}>
          <QuestionBox block={block}>{children}</QuestionBox>
        </Block>
      );
    }
    return (
      <Block block={block}>
        <Tag className={className}>{children}</Tag>
      </Block>
    );
  };
}

const Paragraph = commentable("p", "py-1.5 leading-relaxed");
const TableBlock = commentable("table", "w-full border-collapse text-sm");

const COMPONENTS: Components = {
  h1: commentable("h2", "mb-2 mt-6 text-2xl font-bold"),
  h2: commentable("h3", "mb-2 mt-8 border-b border-border pb-1 text-xl font-bold"),
  h3: commentable("h4", "mb-1.5 mt-6 text-lg font-semibold"),
  h4: commentable("h5", "mb-1 mt-4 font-semibold"),
  h5: commentable("h6", "mb-1 mt-4 font-semibold"),
  h6: commentable("h6", "mb-1 mt-4 font-semibold text-muted"),
  p: function P({ node, children }) {
    const ctx = useContext(MdContext)!;
    return ctx.paragraph?.(children, node) ?? <Paragraph node={node}>{children}</Paragraph>;
  },
  li: commentable("li", "", "li"),
  blockquote: commentable("blockquote", "my-2 border-l-2 border-accent/60 bg-accent/5 py-1 pl-3 text-muted"),
  pre: commentable(
    "pre",
    "my-2 overflow-x-auto rounded-lg border border-border bg-background p-3 font-mono text-[13px] leading-snug [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-[13px]",
  ),
  table: ({ node, children }) => (
    <div className="my-3 max-w-full overflow-x-auto">
      <TableBlock node={node}>{children}</TableBlock>
    </div>
  ),
  ul: ({ children }) => <ul className="my-2 list-disc space-y-0.5 pl-5 sm:pl-6">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-0.5 pl-5 sm:pl-6">{children}</ol>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2 hover:text-accent-hover">
      {children}
    </a>
  ),
  strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
  code: ({ children }) => <code className="rounded bg-background/70 px-1 py-0.5 font-mono text-[0.85em] [overflow-wrap:anywhere]">{children}</code>,
  thead: ({ children }) => <thead className="bg-background/50">{children}</thead>,
  th: ({ children }) => <th className="border border-border px-2.5 py-1.5 text-left font-semibold">{children}</th>,
  td: ({ children }) => <td className="border border-border px-2.5 py-1.5 align-top">{children}</td>,
};

const short = (text: string, n = 110) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

/** The questions of the text, each linked to its box; a tap there opens its answer box. */
function QuestionIndex({ questions }: { questions: DocBlock[] }) {
  const ctx = useContext(MdContext)!;
  const open = questions.filter((q) => !ctx.answered(q)).length;
  return (
    <nav className="mb-4 rounded-xl border border-amber-400/50 bg-amber-400/5 p-3 text-sm sm:p-4">
      <p className="flex flex-wrap items-center gap-x-2 font-semibold text-amber-200">
        <HelpCircle className="size-4 shrink-0" />
        {t.questionsForYou(questions.length)}
        <span className="font-normal text-muted">· {open ? t.waiting(open) : t.allAnswered}</span>
      </p>
      <ol className="mt-2 list-decimal space-y-1.5 pl-6">
        {questions.map((q) => (
          <li key={q.start}>
            <a
              href={`#q-${q.hash}`}
              onClick={(e) => {
                e.preventDefault();
                document.getElementById(`q-${q.hash}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
                if (!ctx.answered(q)) ctx.select({ start: q.start });
              }}
              className={`underline-offset-2 hover:underline ${ctx.answered(q) ? "text-muted" : "text-foreground"}`}
            >
              {short(q.excerpt)}
            </a>
            {ctx.answered(q) ? <CheckCircle2 className="ml-1.5 inline size-3.5 text-emerald-300" aria-label={t.answered} /> : null}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function CommentableMarkdown({
  markdown,
  comments,
  post = {},
  paragraph,
  components,
  image,
  className,
  onAdded,
  onUpdated,
  onDeleted,
}: {
  markdown: string;
  /** The threads on this text only; a report's carry its `videoId`, as `post` does. */
  comments: DocComment[];
  post?: Post;
  paragraph?: (children: ReactNode, node: MdNode) => ReactNode | null;
  components?: Components;
  /** The address an image is shown at (the plan's media), or null to show its alt text. */
  image?: (url: string) => string | null;
  className: string;
  onAdded: (c: DocComment) => void;
  onUpdated: (c: DocComment) => void;
  onDeleted: (id: string) => void;
}) {
  const [selected, setSelected] = useState<Selected | null>(null);
  const [pending, setPending] = useState<Selected | null>(null);
  const root = useRef<HTMLElement>(null);
  const owner = useRef(Symbol("quotes"));
  const blocks = useMemo(() => blocksOf(markdown), [markdown]);
  const blockAt = useMemo(() => new Map(blocks.map((b) => [b.start, b])), [blocks]);
  const { byBlock, lost } = useMemo(() => place(blocks, comments), [blocks, comments]);
  const questions = blocks.filter((b) => b.question);

  // A selection inside one block (mouse or touch) offers to comment on the selection. Tapping the
  // button can clear the selection first, so the last one is kept a moment.
  useEffect(() => {
    let timer = 0;
    const elementOf = (n: Node) => (n instanceof Element ? n : n.parentElement);
    const onChange = () => {
      const sel = document.getSelection();
      const range = sel && sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null;
      let found: Selected | null = null;
      if (range && root.current?.contains(range.commonAncestorContainer)) {
        const [a, b] = [elementOf(range.startContainer), elementOf(range.endContainer)];
        const [ba, bb] = [a?.closest("[data-block]"), b?.closest("[data-block]")];
        const target = ba && bb && !a?.closest(NO_QUOTE) && !b?.closest(NO_QUOTE) ? (ba.contains(bb) ? ba : bb.contains(ba) ? bb : null) : null;
        const quote = target ? captureQuote(target, range) : null;
        if (target && quote) found = { start: Number(target.getAttribute("data-block")), quote };
      }
      window.clearTimeout(timer);
      if (found) setPending(found);
      else timer = window.setTimeout(() => setPending(null), 400);
    };
    document.addEventListener("selectionchange", onChange);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", onChange);
    };
  }, []);

  // Paint the quotes that are still in their block. After every render: React may have
  // replaced the text nodes the ranges pointed at.
  useEffect(() => {
    const ranges: Range[] = [];
    for (const [start, placed] of byBlock) {
      const el = root.current?.querySelector(`[data-block="${start}"]`);
      for (const { comment, quoteLost } of placed) {
        const range = el && comment.quote && !quoteLost ? findQuote(el, comment.quote) : null;
        if (range) ranges.push(range);
      }
    }
    paintQuotes(owner.current, ranges);
  });
  useEffect(() => {
    const me = owner.current;
    return () => paintQuotes(me, []);
  }, []);

  const ctx: Ctx = {
    blockAt,
    threadsOf: (start) => [...(byBlock.get(start) ?? [])].sort((a, b) => a.comment.createdAt.localeCompare(b.comment.createdAt)),
    answered: (block) => isAnswered({ hash: block.hash, ...(block.written ? { written: true as const } : {}), videoId: post.videoId }, comments),
    selected,
    select: setSelected,
    post,
    paragraph,
    onAdded,
    onUpdated,
    onDeleted,
  };

  return (
    <MdContext.Provider value={ctx}>
      {questions.length ? <QuestionIndex questions={questions} /> : null}
      <article ref={root} className={className}>
        <Markdown markdown={markdown} components={{ ...COMPONENTS, ...components }} image={image} transform={QUESTIONS} />
      </article>

      {pending ? (
        <button
          type="button"
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setSelected(pending);
            setPending(null);
            document.getSelection()?.removeAllRanges();
          }}
          className="fixed bottom-[calc(env(safe-area-inset-bottom)+1rem)] left-1/2 z-40 flex -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-black/50 hover:bg-accent-hover"
        >
          <MessageSquareQuote className="size-4" />
          {t.commentSelection}
        </button>
      ) : null}

      {lost.length ? (
        <section className="mt-6 rounded-xl border border-amber-500/40 bg-surface p-4">
          <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-amber-200">
            <AlertTriangle className="size-4" />
            {t.lostTitle(lost.length)}
          </h2>
          <p className="mb-3 text-sm text-muted">{t.lostLead}</p>
          <div className="flex flex-col gap-3">
            {lost.map((c) => (
              <div key={c.id}>
                <p className="mb-1 break-words text-xs text-muted">{describe(c.block, LANG)}</p>
                <ul>
                  <CommentThread
                    comment={c}
                    header={c.quote ? <QuoteLine quote={c.quote} /> : null}
                    onUpdated={onUpdated}
                    onDeleted={onDeleted}
                  />
                </ul>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </MdContext.Provider>
  );
}
