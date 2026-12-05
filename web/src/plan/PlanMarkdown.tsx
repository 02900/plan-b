/**
 * Compact Markdown (GFM: bold, lists, tables, code, links) for the messages in the threads
 * and the tickets. Images are not shown here: a message's images are its attachments.
 */
import { Markdown, type Components } from "../md/Markdown";

const COMPONENTS: Components = {
  p: ({ children }) => <p className="my-1.5 leading-relaxed first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="my-1.5 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="my-1.5 list-decimal space-y-1 pl-5">{children}</ol>,
  strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
  code: ({ children, node }) =>
    node.type === "code" ? (
      <code className="block overflow-x-auto whitespace-pre rounded bg-background/70 p-2 font-mono text-[0.85em]">{children}</code>
    ) : (
      <code className="break-words rounded bg-background/70 px-1 py-0.5 font-mono text-[0.85em]">{children}</code>
    ),
  pre: ({ children }) => <pre className="my-2">{children}</pre>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="break-words text-accent underline underline-offset-2">
      {children}
    </a>
  ),
  table: ({ children }) => (
    <div className="my-2 max-w-full overflow-x-auto">
      <table className="w-full border-collapse text-[13px]">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border border-border bg-background/50 px-2 py-1 text-left font-semibold">{children}</th>,
  td: ({ children }) => <td className="border border-border px-2 py-1 align-top">{children}</td>,
  h1: ({ children }) => <p className="mb-1 mt-2 font-semibold">{children}</p>,
  h2: ({ children }) => <p className="mb-1 mt-2 font-semibold">{children}</p>,
  h3: ({ children }) => <p className="mb-1 mt-2 font-semibold">{children}</p>,
  h4: ({ children }) => <p className="mb-1 mt-2 font-semibold">{children}</p>,
  blockquote: ({ children }) => <blockquote className="my-1.5 border-l-2 border-border pl-3 text-muted">{children}</blockquote>,
};

export function PlanMarkdown({ text }: { text: string }) {
  return <Markdown markdown={text} components={COMPONENTS} />;
}
