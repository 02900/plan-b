// Where things are and who may connect. Read once, from the environment:
//
//   PLAN_B_DIR            the workspace (default ./workspace): plans/, data/, trash/
//   PORT                  default 4320
//   HOST                  default 127.0.0.1. Anything but a loopback address is refused
//                         unless PLAN_B_ALLOW_REMOTE=1: the owner's side has no password.
//   PLAN_B_ALLOWED_HOSTS  more Host headers to accept (comma-separated), e.g. a reverse
//                         proxy's name. Every other Host is refused (DNS rebinding).

import { join, resolve } from 'node:path';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export type Config = {
  workspace: string;
  plansDir: string;
  dataDir: string;
  trashDir: string;
  webDir: string;
  port: number;
  host: string;
  allowRemote: boolean;
  extraHosts: string[];
};

export const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

export function configFrom(env: NodeJS.ProcessEnv = process.env, overrides: Partial<Config> = {}): Config {
  const workspace = resolve(overrides.workspace ?? env.PLAN_B_DIR ?? join(ROOT, 'workspace'));
  return {
    workspace,
    plansDir: join(workspace, 'plans'),
    dataDir: join(workspace, 'data'),
    trashDir: join(workspace, 'trash'),
    webDir: join(ROOT, 'web', 'dist'),
    port: Number(env.PORT ?? 4320),
    host: env.HOST ?? '127.0.0.1',
    allowRemote: env.PLAN_B_ALLOW_REMOTE === '1',
    extraHosts: (env.PLAN_B_ALLOWED_HOSTS ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean),
    ...overrides,
  };
}

/** The Host headers this server answers: its loopback names at its port, plus the extra ones. */
export function allowedHosts(config: Config, port: number): Set<string> {
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`, ...config.extraHosts]);
  if (!LOOPBACK.has(config.host)) hosts.add(`${config.host.includes(':') ? `[${config.host}]` : config.host}:${port}`);
  return hosts;
}
