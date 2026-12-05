// How the page talks to its server. The shapes live in shared/, the server's and the CLI's too.

export type { PlanData, PlanSummary, PhaseProgress, PhasePr, PhaseCommit, PhaseStatus } from "../../shared/api.ts";
export type { Comment, Reply, BlockAnchor, QuoteAnchor, BeatAnchor, Question, Ticket, TicketStatus } from "../../shared/threads.ts";
export { awaitsAgent, isAnswered, openQuestions, ticketAwaitsAgent, ticketIsLive, TICKET_STATUSES } from "../../shared/threads.ts";

import { LANG } from "./i18n";

/** Every write carries this header: a page on another site cannot send it without a preflight the server never allows. */
const WRITE_HEADERS = { "x-plan-b": "1" };

export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

/** A JSON write to the server; its error text on failure. Null for a 204. */
export async function sendJson<T>(method: "POST" | "PATCH" | "DELETE", url: string, body?: unknown): Promise<T | null> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? WRITE_HEADERS : { ...WRITE_HEADERS, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return null;
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !json) throw new Error(json?.error ?? `HTTP ${res.status}`);
  return json;
}

/** Uploads an image for a comment; its name on the server. */
export async function uploadImage(key: string, blob: Blob): Promise<string> {
  const res = await fetch(`/api/comment-images/${key}`, { method: "POST", headers: { ...WRITE_HEADERS, "content-type": blob.type }, body: blob });
  const json = (await res.json().catch(() => null)) as { name?: string; error?: string } | null;
  if (!res.ok || !json?.name) throw new Error(json?.error ?? `HTTP ${res.status}`);
  return json.name;
}

/** Moves a plan to the workspace's trash (the owner only). `confirm` repeats the key, as the server asks. */
export const deletePlan = (key: string) => sendJson<{ key: string; trash: string }>("DELETE", `/api/plans/${key}`, { confirm: key });

/** Megabytes with one decimal; under 0.1 MB, kilobytes. */
export const mb = (bytes: number): string =>
  bytes < 100_000
    ? `${Math.max(bytes ? 1 : 0, Math.round(bytes / 1e3))} KB`
    : `${(bytes / 1e6).toLocaleString(LANG, { maximumFractionDigits: 1, minimumFractionDigits: 1 })} MB`;

/** The URL of a file under a plan's media/. */
export const mediaUrl = (key: string, src: string) => `/media/${key}/${src.split("/").map(encodeURIComponent).join("/")}`;
