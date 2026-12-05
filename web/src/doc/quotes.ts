/**
 * Comments on a selection: what a selection inside a block is (QuoteAnchor), finding that
 * text in the block again, and painting it. All of it reads the block's text with its
 * whitespace taken out, so a quote over a line break or across table cells still matches.
 *
 * Painting uses the CSS Custom Highlight API (`::highlight(planb-quote)` in styles.css): it
 * marks ranges without changing the DOM React owns. A browser without it shows no marks; the
 * threads still show their quote.
 */
import type { QuoteAnchor } from "../api";
import { squeeze } from "../../../shared/blocks.ts";

const MAX_QUOTE = 1000;
const SIDE = 32;
/** Text inside these is not part of a block's text: its threads, its comment box. */
export const NO_QUOTE = "[data-no-quote]";

type Index = { chars: string; at: [Text, number][] };

/** The block's visible characters, whitespace left out, each with where it is in the DOM. */
function indexOf(el: Element): Index {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(NO_QUOTE) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  let chars = "";
  const at: [Text, number][] = [];
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    for (let i = 0; i < n.data.length; i++) {
      if (/\s/.test(n.data[i])) continue;
      chars += n.data[i];
      at.push([n, i]);
    }
  }
  return { chars, at };
}

/** The anchor of a selection inside `el`, or null when it is empty, too long or not in it. */
export function captureQuote(el: Element, range: Range): QuoteAnchor | null {
  const text = range.toString().replace(/\s+/g, " ").trim();
  if (!text || text.length > MAX_QUOTE) return null;
  const { chars, at } = indexOf(el);
  let first = -1;
  let last = -1;
  at.forEach(([node, offset], i) => {
    if (range.comparePoint(node, offset) !== 0) return;
    if (first < 0) first = i;
    last = i;
  });
  if (first < 0) return null;
  return { text, prefix: chars.slice(Math.max(0, first - SIDE), first), suffix: chars.slice(last + 1, last + 1 + SIDE), offset: first };
}

/** Where `quote` is in `el` now: the occurrence whose sides match best, else the nearest. */
export function findQuote(el: Element, quote: QuoteAnchor): Range | null {
  const { chars, at } = indexOf(el);
  const q = squeeze(quote.text);
  if (!q) return null;
  let best = -1;
  let bestScore = -Infinity;
  for (let i = chars.indexOf(q); i >= 0; i = chars.indexOf(q, i + 1)) {
    const score =
      (quote.prefix && chars.slice(0, i).endsWith(quote.prefix) ? 2 : 0) +
      (quote.suffix && chars.slice(i + q.length).startsWith(quote.suffix) ? 2 : 0) -
      Math.abs(i - quote.offset) / 100_000;
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  }
  if (best < 0) return null;
  const range = document.createRange();
  const [startNode, startOffset] = at[best];
  const [endNode, endOffset] = at[best + q.length - 1];
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset + 1);
  return range;
}

// Every view that shows quotes adds its ranges here; the highlight is their union.
const painted = new Map<symbol, Range[]>();

export function paintQuotes(owner: symbol, ranges: Range[]): void {
  if (ranges.length) painted.set(owner, ranges);
  else painted.delete(owner);
  if (typeof CSS === "undefined" || !("highlights" in CSS) || typeof Highlight === "undefined") return;
  CSS.highlights.set("planb-quote", new Highlight(...[...painted.values()].flat()));
}
