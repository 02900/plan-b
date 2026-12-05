// The router, and the checks every request passes first:
//
//   Host        must be one this server answers (config.ts › allowedHosts), so a page on
//               another site cannot reach it through DNS rebinding.
//   /api/ writes (POST, PATCH, DELETE) must come from this site's own page: an Origin of this
//               Host, and the header X-Plan-B: 1, which no other site can send without a
//               preflight this server never allows.
//   /agent/     only with the agent's token, and never from a browser (no Origin).

import { mkdir, rename } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { allowedHosts, type Config } from './config.ts';
import { INERT_CSP, fail, isJson, readJson, realInside, send, sendFile } from './http.ts';
import { KEY, Store } from './store.ts';
import { commentsApi, imagesApi } from './threads.ts';
import { ticketsApi } from './tickets.ts';
import { agentApi, ensureToken } from './agent.ts';

const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const MEDIA_TYPES = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp4', '.webm']);
const ASSET_TYPES = new Set(['.js', '.css', '.png', '.jpg', '.webp', '.svg', '.woff2']);

/** An Origin header that names this very Host. */
function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const url = new URL(origin);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.host === req.headers.host;
  } catch {
    return false;
  }
}

/** Moves a plan's folder, threads and images to the trash: nothing is removed for good. */
async function deletePlan(req: IncomingMessage, res: ServerResponse, store: Store, key: string): Promise<void> {
  if (!isJson(req)) return fail(res, 415, 'send JSON');
  const body = await readJson(req);
  if (body?.confirm !== key) return fail(res, 400, `send {"confirm": "${key}"}`);
  const moved = await store.queued(async () => {
    if (!(await store.plan(key))) return null;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dest = join(store.config.trashDir, `${stamp}-${key.replace('/', '--')}`);
    await mkdir(dest, { recursive: true });
    await rename(store.planDir(key), join(dest, 'plan'));
    await rename(store.commentsFile(key), join(dest, 'comments.json')).catch(() => undefined);
    await rename(store.imagesDir(key), join(dest, 'comment-images')).catch(() => undefined);
    return dest;
  });
  return moved ? send(res, 200, { trash: moved }) : fail(res, 404, 'unknown plan');
}

export type App = { server: Server; store: Store; token: string };

export async function createApp(config: Config): Promise<App> {
  const store = new Store(config);
  await mkdir(config.plansDir, { recursive: true });
  const token = await ensureToken(store);
  let hosts = allowedHosts(config, config.port);

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!hosts.has(String(req.headers.host ?? '').toLowerCase())) return fail(res, 403, 'unknown host');
    const url = new URL(req.url ?? '/', 'http://local');
    let path: string;
    try {
      path = decodeURIComponent(url.pathname);
    } catch {
      return fail(res, 400, 'bad path');
    }
    if (path.includes('\0')) return fail(res, 400, 'bad path');

    if (path.startsWith('/agent/')) {
      if (req.headers.origin) return fail(res, 403, 'not from a browser');
      return agentApi(req, res, store, token, path, url);
    }

    if (path.startsWith('/api/') && WRITES.has(req.method ?? '')) {
      if (!sameOrigin(req) || req.headers['x-plan-b'] !== '1') return fail(res, 403, 'cross-site request');
    }

    if (path === '/api/plans' && req.method === 'GET') return send(res, 200, await store.summaries());
    const planKey = new RegExp(`^/api/plans/(${KEY})$`).exec(path)?.[1];
    if (planKey && req.method === 'GET') {
      const data = await store.plan(planKey);
      return data ? send(res, 200, data) : fail(res, 404, 'unknown plan');
    }
    if (planKey && req.method === 'DELETE') return deletePlan(req, res, store, planKey);

    const commentsKey = new RegExp(`^/api/comments/(${KEY})$`).exec(path)?.[1];
    if (commentsKey) return commentsApi(req, res, store, commentsKey, url);
    const image = new RegExp(`^/api/comment-images/(${KEY})(?:/([^/]+))?$`).exec(path);
    if (image) return imagesApi(req, res, store, image[1], image[2]);
    if (path === '/api/tickets' || path.startsWith('/api/tickets/')) return ticketsApi(req, res, store, path.slice('/api/tickets'.length), url, true);
    if (path.startsWith('/api/')) return fail(res, 404, 'not found');

    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'method not allowed');

    const media = new RegExp(`^/media/(${KEY})/(.+)$`).exec(path);
    if (media) {
      const file = await realInside(store.mediaDir(media[1]), media[2]);
      if (!file) return fail(res, 404, 'not found');
      return sendFile(req, res, file, { cache: 'private, no-cache', types: MEDIA_TYPES, headers: { 'content-security-policy': INERT_CSP } });
    }
    if (path.startsWith('/assets/') || path === '/icon.svg') {
      const file = await realInside(config.webDir, path.slice(1));
      if (!file) return fail(res, 404, 'not found');
      const immutable = path.startsWith('/assets/');
      return sendFile(req, res, file, { cache: immutable ? 'private, max-age=31536000, immutable' : 'private, max-age=86400', types: ASSET_TYPES });
    }
    if (path === '/' || path.startsWith('/p/') || path === '/tickets' || path.startsWith('/tickets/')) {
      return sendFile(req, res, join(config.webDir, 'index.html'), { cache: 'private, no-cache', types: new Set(['.html']) });
    }
    fail(res, 404, 'not found');
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((err: unknown) => {
      console.error(err);
      if (!res.headersSent) fail(res, 500, 'internal error');
      else res.end();
    });
  });
  // With port 0 (the tests), the Host list follows the port the system gave.
  server.on('listening', () => {
    const address = server.address();
    if (address && typeof address === 'object') hosts = allowedHosts(config, address.port);
  });
  return { server, store, token };
}
