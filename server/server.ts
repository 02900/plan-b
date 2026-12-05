// Plan B's server: the page, the plans of the workspace, their threads and the tickets.
// One process, no framework, no database. See config.ts for the environment it reads.
//
//   pnpm serve

import { configFrom, LOOPBACK } from './config.ts';
import { createApp } from './app.ts';
import { tokenFile } from './agent.ts';

const config = configFrom();
if (!LOOPBACK.has(config.host) && !config.allowRemote) {
  console.error(
    `HOST=${config.host} would let other machines reach this server, and its owner's side has no password.\n` +
      'Keep the default (127.0.0.1), or put it behind a reverse proxy with authentication and set PLAN_B_ALLOW_REMOTE=1.',
  );
  process.exit(1);
}
if (!LOOPBACK.has(config.host)) console.warn(`warning: listening on ${config.host}: anyone who reaches it acts as the owner.`);

const { server, store } = await createApp(config);
server.listen(config.port, config.host, () => {
  console.log(`Plan B: http://${config.host.includes(':') ? `[${config.host}]` : config.host}:${config.port}`);
  console.log(`  workspace: ${config.workspace}`);
  console.log(`  agent token: ${tokenFile(store)}`);
});
