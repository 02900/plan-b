// Small HTTP helpers: JSON answers, bodies with a size cap, files, and the headers every
// answer carries.

import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';

export const MAX_BODY = 128 * 1024;

/** The page's policy: its own scripts only, no plugins, no framing, nothing sent elsewhere. */
export const PAGE_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/** Set on every answer. */
export const BASE_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'x-frame-options': 'DENY',
  'content-security-policy': PAGE_CSP,
};

/** A file a browser opens on its own (an image in a thread, a plan's media) runs nothing. */
export const INERT_CSP = "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox";

export function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { ...BASE_HEADERS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

export const fail = (res: ServerResponse, status: number, error: string) => send(res, status, { error });

export function noContent(res: ServerResponse): void {
  res.writeHead(204, BASE_HEADERS).end();
}

/** A JSON object body of at most `max` bytes, or null (too big, not JSON, not an object). */
export async function readJson(req: IncomingMessage, max = MAX_BODY): Promise<Record<string, unknown> | null> {
  const length = Number(req.headers['content-length']);
  if (Number.isFinite(length) && length > max) return null;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > max) return null;
    chunks.push(chunk as Buffer);
  }
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const isJson = (req: IncomingMessage) => String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() === 'application/json';

/** `base/rel` if it stays inside `base` once normalized, else null. */
export function inside(base: string, rel: string): string | null {
  const full = normalize(join(base, rel));
  return full === base || full.startsWith(base + sep) ? full : null;
}

/** Like `inside`, and the real file (symlinks followed) is inside `base`'s real path too. */
export async function realInside(base: string, rel: string): Promise<string | null> {
  const full = inside(base, rel);
  if (!full) return null;
  try {
    const [realBase, realFull] = await Promise.all([realpath(base), realpath(full)]);
    return realFull.startsWith(realBase + sep) ? realFull : null;
  } catch {
    return null;
  }
}

export const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
};

/**
 * Sends a file, with byte ranges (a video player seeks with them). `types` limits what may
 * be sent: anything else is a 404.
 */
export async function sendFile(
  req: IncomingMessage,
  res: ServerResponse,
  file: string,
  opts: { cache: string; types?: Set<string>; headers?: Record<string, string> },
): Promise<void> {
  const ext = extname(file).toLowerCase();
  if (opts.types && !opts.types.has(ext)) return fail(res, 404, 'not found');
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return fail(res, 404, 'not found');

  const etag = `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
  const headers: Record<string, string | number> = {
    ...BASE_HEADERS,
    'content-type': TYPES[ext] ?? 'application/octet-stream',
    'cache-control': opts.cache,
    'accept-ranges': 'bytes',
    etag,
    ...opts.headers,
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers).end();
    return;
  }
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), info.size - 1) : info.size - 1;
    if (start > end || start >= info.size) {
      res.writeHead(416, { ...BASE_HEADERS, 'content-range': `bytes */${info.size}` }).end();
      return;
    }
    res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${info.size}`, 'content-length': end - start + 1 });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...headers, 'content-length': info.size });
  if (req.method === 'HEAD') res.end();
  else createReadStream(file).pipe(res);
}
