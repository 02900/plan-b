/**
 * Markdown to React, from the remark syntax tree (the parser shared/blocks.ts uses, so a
 * block's `start` here is the same offset). Safe by construction: raw HTML is shown as
 * text, never parsed; a link keeps only an http(s), mailto or relative address; an image
 * shows only when `image` gives it an address (the page allows the plan's media only).
 *
 * `components` overrides how a tag is drawn, as react-markdown's did: each gets the node
 * (with its position) and its children.
 */
import { Fragment, createElement, type ReactNode } from "react";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

export type MdNode = {
  type: string;
  value?: string;
  depth?: number;
  ordered?: boolean;
  start?: number | null;
  checked?: boolean | null;
  url?: string;
  alt?: string | null;
  title?: string | null;
  identifier?: string;
  align?: (string | null)[] | null;
  lang?: string | null;
  children?: MdNode[];
  position?: { start: { offset?: number } };
  data?: { hProperties?: Record<string, unknown> };
};

export type ElementProps = { node: MdNode; children?: ReactNode; href?: string; src?: string; alt?: string; title?: string };
export type Components = Partial<Record<string, (props: ElementProps) => ReactNode>>;

export const parseMarkdown = (markdown: string) => unified().use(remarkParse).use(remarkGfm).parse(markdown) as MdNode;

/** An address a link may keep: http(s), mailto, or one on this site (relative, #, /). */
export function safeHref(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (/^(https?:|mailto:)/i.test(trimmed)) return trimmed;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith("//")) return undefined;
  return trimmed;
}

type Options = { components: Components; image?: (url: string) => string | null; definitions: Map<string, MdNode> };

function definitionsOf(tree: MdNode): Map<string, MdNode> {
  const map = new Map<string, MdNode>();
  const walk = (n: MdNode) => {
    if (n.type === "definition" && n.identifier) map.set(n.identifier.toLowerCase(), n);
    n.children?.forEach(walk);
  };
  walk(tree);
  return map;
}

function el(o: Options, tag: string, node: MdNode, key: number, children?: ReactNode, attrs: Record<string, unknown> = {}): ReactNode {
  const custom = o.components[tag];
  if (custom) return <Fragment key={key}>{custom({ node, children, ...attrs })}</Fragment>;
  return createElement(tag, { key, ...attrs }, children);
}

function kids(o: Options, node: MdNode): ReactNode {
  return node.children?.map((c, i) => render(o, c, i));
}

function render(o: Options, node: MdNode, key: number): ReactNode {
  switch (node.type) {
    case "root":
      return <Fragment key={key}>{kids(o, node)}</Fragment>;
    case "paragraph":
      return el(o, "p", node, key, kids(o, node));
    case "heading":
      return el(o, `h${node.depth ?? 1}`, node, key, kids(o, node));
    case "thematicBreak":
      return el(o, "hr", node, key);
    case "blockquote":
      return el(o, "blockquote", node, key, kids(o, node), node.data?.hProperties?.dataQuestion !== undefined ? { "data-question": "" } : {});
    case "list":
      return el(o, node.ordered ? "ol" : "ul", node, key, kids(o, node), node.ordered && node.start && node.start !== 1 ? { start: node.start } : {});
    case "listItem": {
      // A tight list item's paragraphs are shown inline, as in GitHub.
      const tight = (node.children ?? []).length === 1 && node.children?.[0].type === "paragraph";
      const inner = tight ? kids(o, node.children![0]) : kids(o, node);
      const box = typeof node.checked === "boolean" ? <input type="checkbox" checked={node.checked} disabled className="mr-1.5 align-middle" /> : null;
      return el(o, "li", node, key, <>{box}{inner}</>);
    }
    case "code":
      return el(o, "pre", node, key, el(o, "code", node, 0, node.value ?? ""));
    case "inlineCode":
      return el(o, "code", node, key, node.value ?? "");
    case "html":
      // Never parsed: shown as the text it is.
      return <Fragment key={key}>{node.value}</Fragment>;
    case "text":
      return <Fragment key={key}>{node.value}</Fragment>;
    case "emphasis":
      return el(o, "em", node, key, kids(o, node));
    case "strong":
      return el(o, "strong", node, key, kids(o, node));
    case "delete":
      return el(o, "del", node, key, kids(o, node));
    case "break":
      return <br key={key} />;
    case "link":
    case "linkReference": {
      const url = node.type === "link" ? node.url : o.definitions.get(node.identifier?.toLowerCase() ?? "")?.url;
      const href = safeHref(url);
      return href ? el(o, "a", node, key, kids(o, node), { href, ...(node.title ? { title: node.title } : {}) }) : <Fragment key={key}>{kids(o, node)}</Fragment>;
    }
    case "image":
    case "imageReference": {
      const url = node.type === "image" ? node.url : o.definitions.get(node.identifier?.toLowerCase() ?? "")?.url;
      const src = url && o.image ? o.image(url) : null;
      const alt = node.alt ?? "";
      return src ? el(o, "img", node, key, undefined, { src, alt, ...(node.title ? { title: node.title } : {}) }) : <Fragment key={key}>{alt ? `[${alt}]` : null}</Fragment>;
    }
    case "table": {
      const [head, ...body] = node.children ?? [];
      const row = (r: MdNode, i: number, cell: "th" | "td") =>
        el(o, "tr", r, i, r.children?.map((c, j) => el(o, cell, c, j, kids(o, c), node.align?.[j] ? { style: { textAlign: node.align[j] } } : {})));
      return el(o, "table", node, key, [
        el(o, "thead", node, 0, head ? row(head, 0, "th") : null),
        body.length ? el(o, "tbody", node, 1, body.map((r, i) => row(r, i, "td"))) : null,
      ]);
    }
    case "footnoteReference":
      return <sup key={key}>[{node.identifier}]</sup>;
    case "footnoteDefinition":
      return (
        <div key={key} className="text-sm text-muted">
          [{node.identifier}] {kids(o, node)}
        </div>
      );
    case "definition":
      return null;
    default:
      return <Fragment key={key}>{kids(o, node)}</Fragment>;
  }
}

export function Markdown({
  markdown,
  components = {},
  image,
  transform,
}: {
  markdown: string;
  components?: Components;
  /** The address to show an image at, or null to show its alt text instead. */
  image?: (url: string) => string | null;
  /** Changes the tree before it is drawn (shared/blocks.ts › remarkQuestions). */
  transform?: (tree: MdNode) => void;
}) {
  const tree = parseMarkdown(markdown);
  transform?.(tree);
  return <>{render({ components, image, definitions: definitionsOf(tree) }, tree, 0)}</>;
}
