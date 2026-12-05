// The agent's side of the tickets. The agent cannot edit a ticket's text or delete one.

import { call, textOf } from './api.ts';
import { TICKET_STATUSES, ticketIsLive, type Ticket, type TicketStatus } from '../shared/threads.ts';

export const TICKETS_USAGE = `plan-b tickets [pending]                live tickets whose last word is the owner's, in full
plan-b tickets list [<project>] [--all] one line per live ticket (or every ticket)
plan-b tickets show <n>                 one ticket with its conversation
plan-b tickets new <project> <title> <file|-> [--source <path|url>] [--status <status>]
plan-b tickets reply <n> <file|->       append the text as the agent's message
plan-b tickets status <n> <open|in-progress|done|dropped>
plan-b tickets source <n> <path|url|->  where the work is written down too ("-" clears it)`;

const who = (a: 'user' | 'agent') => (a === 'user' ? 'owner' : 'agent');
const line = (t: Ticket) => `#${String(t.number).padEnd(4)} ${t.status.padEnd(11)} ${t.project.padEnd(26)} ${t.title}`;

function full(t: Ticket): void {
  console.log(`=== #${t.number} ${t.title}`);
  console.log(`${t.project} · ${t.status} · opened ${t.createdAt.slice(0, 10)} by the ${who(t.author)}${t.source ? ` · also in ${t.source}` : ''}`);
  if (t.body) console.log(`\n${t.body}`);
  for (const r of t.replies ?? []) console.log(`\n--- ${who(r.author)}, ${r.createdAt.slice(0, 16).replace('T', ' ')}\n${r.text}`);
  console.log('');
}

function option(args: string[], name: string): string | undefined | false {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const value = args[i + 1];
  if (value === undefined) return false;
  args.splice(i, 2);
  return value;
}

const numberOf = (value: string | undefined): number | null =>
  value && /^#?\d{1,6}$/.test(value) ? Number(value.replace(/^#/, '')) : null;

export async function tickets(args: string[]): Promise<boolean> {
  const command = args.shift() ?? 'pending';
  if (command === 'pending') {
    const waiting = await call<Ticket[]>('/agent/tickets');
    for (const t of waiting) full(t);
    console.log(`${waiting.length} ticket(s) waiting for an answer`);
    return true;
  }
  if (command === 'list') {
    const all = args.includes('--all');
    const project = args.find((a) => !a.startsWith('--'));
    const list = (await call<Ticket[]>('/agent/tickets?all')).filter((t) => (all || ticketIsLive(t)) && (!project || t.project === project));
    for (const t of list.sort((a, b) => a.number - b.number)) console.log(line(t));
    if (!list.length) console.log(all ? 'no tickets' : 'no live tickets (--all for every one)');
    return true;
  }
  if (command === 'show') {
    const n = numberOf(args[0]);
    if (n === null) return false;
    full(await call<Ticket>(`/agent/tickets/${n}`));
    return true;
  }
  if (command === 'new') {
    const source = option(args, '--source');
    const status = option(args, '--status');
    const [project, title, file] = args;
    if (source === false || status === false || !project || !title || !file) return false;
    if (status && !TICKET_STATUSES.includes(status as TicketStatus)) return false;
    const t = await call<Ticket>('/agent/tickets', { project, title, body: textOf(file), ...(source ? { source } : {}), ...(status ? { status } : {}) });
    console.log(`opened ${line(t)}`);
    return true;
  }
  const n = numberOf(args[0]);
  if (n === null || !args[1]) return false;
  if (command === 'reply') {
    const t = await call<Ticket>(`/agent/tickets/${n}/replies`, { text: textOf(args[1]) });
    console.log(`answered #${t.number} (${t.replies?.length ?? 0} message(s))`);
    return true;
  }
  if (command === 'status') {
    if (!TICKET_STATUSES.includes(args[1] as TicketStatus)) return false;
    console.log(line(await call<Ticket>(`/agent/tickets/${n}`, { status: args[1] }, 'PATCH')));
    return true;
  }
  if (command === 'source') {
    const t = await call<Ticket>(`/agent/tickets/${n}`, { source: args[1] === '-' ? null : args[1] }, 'PATCH');
    console.log(`#${t.number}: ${t.source ?? 'no source'}`);
    return true;
  }
  return false;
}
