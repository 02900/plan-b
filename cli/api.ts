// The agent's calls to the server's /agent API.
//
//   PLAN_B_URL    the server (default http://127.0.0.1:<PORT or 4320>)
//   PLAN_B_TOKEN  the token; else the first line of <workspace>/data/agent-token, which the
//                 server writes on its first start
//
// Never print the token.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { configFrom } from '../server/config.ts';

export const BASE = (process.env.PLAN_B_URL ?? `http://127.0.0.1:${process.env.PORT ?? 4320}`).replace(/\/$/, '');

function token(): string {
  const file = join(configFrom().dataDir, 'agent-token');
  const value = process.env.PLAN_B_TOKEN ?? (existsSync(file) ? readFileSync(file, 'utf8').split('\n')[0].trim() : '');
  if (!value) {
    console.error(`no token: start the server once (it writes ${file}), or set PLAN_B_TOKEN`);
    process.exit(1);
  }
  return value;
}

/** A call to /agent/…: a body makes it a POST unless `method` says otherwise. Exits on an error answer. */
export async function call<T>(path: string, body?: unknown, method?: string): Promise<T> {
  const hasBody = body !== undefined;
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: method ?? (hasBody ? 'POST' : 'GET'),
      headers: { authorization: `Bearer ${token()}`, ...(hasBody ? { 'content-type': 'application/json' } : {}) },
      body: hasBody ? JSON.stringify(body) : undefined,
    });
  } catch {
    console.error(`${BASE}: no answer. Is the server running (pnpm serve)?`);
    process.exit(1);
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || json === null) {
    console.error(`${BASE}${path}: ${json?.error ?? `HTTP ${res.status}`}`);
    process.exit(1);
  }
  return json;
}

/** A file from /agent/… as bytes; null when the server has no such file. */
export async function download(path: string): Promise<Buffer | null> {
  const res = await fetch(`${BASE}${path}`, { headers: { authorization: `Bearer ${token()}` } });
  if (res.status === 404) return null;
  if (!res.ok) {
    console.error(`${BASE}${path}: HTTP ${res.status}`);
    process.exit(1);
  }
  return Buffer.from(await res.arrayBuffer());
}

/** The text of a file, or of standard input for `-`. Exits when it is empty. */
export function textOf(file: string): string {
  const text = readFileSync(file === '-' ? 0 : file, 'utf8').trim();
  if (!text) {
    console.error(`${file === '-' ? 'standard input' : file} is empty`);
    process.exit(1);
  }
  return text;
}
