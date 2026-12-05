// The agent's side: /agent/*, with "Authorization: Bearer <token>". The token is made on the
// server's first start and kept in data/agent-token (readable by its owner only). The agent
// reads plans and threads, answers threads, works on tickets and reads the images of a
// thread. It deletes nothing.

import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { KEY, writeAtomic, type Store } from './store.ts';
import { fail, readJson, send } from './http.ts';
import { MAX_ANSWER, serveImage } from './threads.ts';
import { ticketsApi } from './tickets.ts';
import { awaitsAgent } from '../shared/threads.ts';

export const tokenFile = (store: Store) => join(store.config.dataDir, 'agent-token');

/** The agent's token, made (and written, mode 0600) when there is none yet. */
export async function ensureToken(store: Store): Promise<string> {
  const file = tokenFile(store);
  const have = (await readFile(file, 'utf8').catch(() => '')).split('\n')[0].trim();
  if (have) return have;
  const token = randomBytes(32).toString('base64url');
  await writeAtomic(file, `${token}\n`);
  return token;
}

function isAgent(req: IncomingMessage, token: string): boolean {
  const given = /^Bearer ([A-Za-z0-9_-]{16,200})$/.exec(req.headers.authorization ?? '')?.[1];
  if (!given) return false;
  const digest = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(digest(token), digest(given));
}

export async function agentApi(req: IncomingMessage, res: ServerResponse, store: Store, token: string, path: string, url: URL): Promise<void> {
  if (!isAgent(req, token)) return fail(res, 401, 'bad or missing token');
  if (req.method === 'DELETE') return fail(res, 403, 'the agent deletes nothing');

  if (path === '/agent/plans' && req.method === 'GET') return send(res, 200, await store.summaries());
  if (path === '/agent/tickets' || path.startsWith('/agent/tickets/')) return ticketsApi(req, res, store, path.slice('/agent/tickets'.length), url, false);

  const image = new RegExp(`^/agent/comment-images/(${KEY})/([^/]+)$`).exec(path);
  if (image && req.method === 'GET') return serveImage(req, res, store, image[1], image[2]);

  const planKey = new RegExp(`^/agent/plans/(${KEY})$`).exec(path)?.[1];
  if (planKey && req.method === 'GET') {
    const data = await store.plan(planKey);
    return data ? send(res, 200, data) : fail(res, 404, 'unknown plan');
  }

  const key = new RegExp(`^/agent/threads/(${KEY})$`).exec(path)?.[1];
  if (!key) return fail(res, 404, 'not found');
  if (!(await store.plan(key))) return fail(res, 404, 'unknown plan');

  if (req.method === 'GET') {
    const comments = await store.comments(key);
    return send(res, 200, url.searchParams.has('all') ? comments : comments.filter(awaitsAgent));
  }
  if (req.method === 'POST') {
    const body = await readJson(req);
    const id = body?.id;
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (typeof id !== 'string') return fail(res, 400, 'id required');
    if (!text || text.length > MAX_ANSWER) return fail(res, 400, `text must be 1-${MAX_ANSWER} characters`);
    const result = await store.mutate(key, (comments) => {
      const c = comments.find((x) => x.id === id);
      if (!c) return 'missing' as const;
      if (!awaitsAgent(c)) return 'not-waiting' as const;
      if (c.answer === null) c.answer = text;
      else c.replies = [...(c.replies ?? []), { id: randomUUID(), author: 'agent', text, createdAt: new Date().toISOString() }];
      return c;
    });
    if (result === 'missing') return fail(res, 404, 'no such thread');
    if (result === 'not-waiting') return fail(res, 409, 'this thread is not waiting for an answer');
    return send(res, 201, result);
  }
  fail(res, 405, 'method not allowed');
}
