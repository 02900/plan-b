#!/usr/bin/env node
// plan-b: the command line, for the owner and for their coding agent.

import { LOCAL_USAGE, check, create, init, status } from './local.ts';
import { THREADS_USAGE, plans, threads } from './threads.ts';
import { TICKETS_USAGE, tickets } from './tickets.ts';

const USAGE = `usage:\n${[LOCAL_USAGE, THREADS_USAGE, TICKETS_USAGE].join('\n').replace(/^/gm, '  ')}

A key is <project>/<plan>, the plan's folder under <workspace>/plans/.
PLAN_B_DIR is the workspace (default ./workspace); PLAN_B_URL the server for the
agent's commands (default http://127.0.0.1:4320).`;

const [command, ...args] = process.argv.slice(2);
let ok: boolean;
switch (command) {
  case 'serve':
    await import('../server/server.ts');
    ok = true;
    break;
  case 'init':
    init();
    ok = true;
    break;
  case 'new':
    ok = create(args);
    break;
  case 'check':
    ok = await check(args);
    break;
  case 'status':
    ok = status(args);
    break;
  case 'plans':
    await plans();
    ok = true;
    break;
  case 'threads':
    ok = await threads(args);
    break;
  case 'tickets':
    ok = await tickets(args);
    break;
  default:
    ok = command === 'help' || command === '--help';
    if (ok) console.log(USAGE);
}
if (!ok) {
  console.error(USAGE);
  process.exitCode = 1;
}
