// Tickets: work on a project that no plan holds. data/tickets.json keeps them and the next
// number to give (a deleted ticket's number is never given again). The owner opens, edits,
// moves and deletes them; the agent opens them, answers, and moves the status and the
// source, and cannot edit the text or delete one.

import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { writeAtomic, type Store } from './store.ts';
import { fail, isJson, noContent, readJson, send } from './http.ts';
import { MAX_ANSWER, MAX_TEXT } from './threads.ts';
import { TICKET_STATUSES, ticketAwaitsAgent, type Reply, type Ticket, type TicketStatus } from '../shared/threads.ts';
import { KEY_PART } from '../shared/validate.ts';

const MAX_TITLE = 200;
const MAX_SOURCE = 500;
type TicketsFile = { next: number; tickets: Ticket[] };

/** The tickets. Throws on a file of another shape: it is never overwritten blindly. */
export async function loadTickets(store: Store): Promise<TicketsFile> {
  let text: string;
  try {
    text = await readFile(store.ticketsFile(), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { next: 1, tickets: [] };
    throw err;
  }
  const value = JSON.parse(text) as Partial<TicketsFile> | null;
  if (!value || !Array.isArray(value.tickets) || !Number.isInteger(value.next)) throw new Error(`${store.ticketsFile()} is not {next, tickets}`);
  return value as TicketsFile;
}

function mutateTickets<T>(store: Store, fn: (file: TicketsFile) => T): Promise<T> {
  return store.queued(async () => {
    const file = await loadTickets(store);
    const result = fn(file);
    await writeAtomic(store.ticketsFile(), `${JSON.stringify(file, null, 2)}\n`);
    return result;
  });
}

const isStatus = (v: unknown): v is TicketStatus => TICKET_STATUSES.includes(v as TicketStatus);

function ticketFrom(body: Record<string, unknown> | null, author: Ticket['author'], number: number): Ticket | string {
  const project = typeof body?.project === 'string' ? body.project.trim() : '';
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const text = typeof body?.body === 'string' ? body.body.trim() : '';
  const source = typeof body?.source === 'string' ? body.source.trim() : '';
  const status = body?.status ?? 'open';
  if (!KEY_PART.test(project)) return 'project must be lowercase letters, digits and dashes';
  if (!title || title.length > MAX_TITLE) return `title must be 1-${MAX_TITLE} characters`;
  if (text.length > MAX_ANSWER) return `body must be at most ${MAX_ANSWER} characters`;
  if (source.length > MAX_SOURCE) return `source must be at most ${MAX_SOURCE} characters`;
  if (!isStatus(status)) return 'bad status';
  const now = new Date().toISOString();
  return { number, project, title, body: text, status, author, source: source || null, createdAt: now, updatedAt: now };
}

function ticketChanges(body: Record<string, unknown> | null, owner: boolean): Partial<Ticket> | string {
  if (!body) return 'send JSON';
  const changes: Partial<Ticket> = {};
  if (body.status !== undefined) {
    if (!isStatus(body.status)) return 'bad status';
    changes.status = body.status;
  }
  if (owner && body.title !== undefined) {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > MAX_TITLE) return `title must be 1-${MAX_TITLE} characters`;
    changes.title = title;
  }
  if (owner && body.body !== undefined) {
    if (typeof body.body !== 'string' || body.body.length > MAX_ANSWER) return `body must be at most ${MAX_ANSWER} characters`;
    changes.body = body.body.trim();
  }
  if (body.source !== undefined) {
    if (body.source !== null && (typeof body.source !== 'string' || body.source.length > MAX_SOURCE)) return `source must be at most ${MAX_SOURCE} characters`;
    changes.source = typeof body.source === 'string' && body.source.trim() ? body.source.trim() : null;
  }
  return Object.keys(changes).length ? changes : 'nothing to change';
}

/** /api/tickets (owner) and /agent/tickets (agent); `rest` is '', '/<n>' or '/<n>/replies'. */
export async function ticketsApi(req: IncomingMessage, res: ServerResponse, store: Store, rest: string, url: URL, owner: boolean): Promise<void> {
  if (rest === '' && req.method === 'GET') {
    const { tickets } = await loadTickets(store);
    return send(res, 200, owner || url.searchParams.has('all') ? tickets : tickets.filter(ticketAwaitsAgent));
  }
  if (req.method !== 'GET' && req.method !== 'DELETE' && !isJson(req)) return fail(res, 415, 'send JSON');

  if (rest === '' && req.method === 'POST') {
    const body = await readJson(req);
    const created = await mutateTickets(store, (file) => {
      const ticket = ticketFrom(body, owner ? 'user' : 'agent', file.next);
      if (typeof ticket !== 'string') {
        file.tickets.push(ticket);
        file.next += 1;
      }
      return ticket;
    });
    return typeof created === 'string' ? fail(res, 400, created) : send(res, 201, created);
  }

  const m = /^\/(\d{1,6})(\/replies)?$/.exec(rest);
  if (!m) return fail(res, 404, 'not found');
  const number = Number(m[1]);

  if (m[2]) {
    if (req.method === 'POST') {
      const body = await readJson(req);
      const text = typeof body?.text === 'string' ? body.text.trim() : '';
      const max = owner ? MAX_TEXT : MAX_ANSWER;
      if (!text || text.length > max) return fail(res, 400, `text must be 1-${max} characters`);
      const reply: Reply = { id: randomUUID(), author: owner ? 'user' : 'agent', text, createdAt: new Date().toISOString() };
      const updated = await mutateTickets(store, ({ tickets }) => {
        const t = tickets.find((x) => x.number === number);
        if (t) {
          t.replies = [...(t.replies ?? []), reply];
          t.updatedAt = reply.createdAt;
        }
        return t ?? null;
      });
      return updated ? send(res, 201, updated) : fail(res, 404, 'no such ticket');
    }
    if (owner && req.method === 'DELETE') {
      const id = url.searchParams.get('id');
      if (!id) return fail(res, 400, 'id required');
      const updated = await mutateTickets(store, ({ tickets }) => {
        const t = tickets.find((x) => x.number === number);
        const i = t?.replies?.findIndex((r) => r.id === id && r.author === 'user') ?? -1;
        if (!t || i < 0) return null;
        t.replies?.splice(i, 1);
        return t;
      });
      return updated ? send(res, 200, updated) : fail(res, 404, 'not found');
    }
    return fail(res, 405, 'method not allowed');
  }

  if (req.method === 'GET') {
    const t = (await loadTickets(store)).tickets.find((x) => x.number === number);
    return t ? send(res, 200, t) : fail(res, 404, 'no such ticket');
  }
  if (req.method === 'PATCH') {
    const changes = ticketChanges(await readJson(req), owner);
    if (typeof changes === 'string') return fail(res, 400, changes);
    const updated = await mutateTickets(store, ({ tickets }) => {
      const t = tickets.find((x) => x.number === number);
      if (t) Object.assign(t, changes, { updatedAt: new Date().toISOString() });
      return t ?? null;
    });
    return updated ? send(res, 200, updated) : fail(res, 404, 'no such ticket');
  }
  if (owner && req.method === 'DELETE') {
    const removed = await mutateTickets(store, ({ tickets }) => {
      const i = tickets.findIndex((x) => x.number === number);
      if (i >= 0) tickets.splice(i, 1);
      return i >= 0;
    });
    return removed ? noContent(res) : fail(res, 404, 'no such ticket');
  }
  fail(res, 405, 'method not allowed');
}
