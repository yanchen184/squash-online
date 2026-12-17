// Starts `wrangler dev` for the e2e suite with stdin closed and output written to .wrangler/e2e-dev.log.
import { spawn } from 'node:child_process';
import { mkdirSync, openSync } from 'node:fs';

const [port, lobbyOrigin, speed = "8"] = process.argv.slice(2);
if (!/^\d+$/.test(port ?? '') || !/^http:\/\/localhost:\d+$/.test(lobbyOrigin ?? '')) {
  throw new Error('usage: node e2e/dev-worker.mjs <port> http://localhost:<lobbyPort> [speed]');
}
mkdirSync('.wrangler', { recursive: true });
const log = openSync('.wrangler/e2e-dev.log', 'w');
const child = spawn(`npx wrangler dev --port ${port} --var LOBBY_ORIGIN:${lobbyOrigin} --var SPEED:${speed}`, {
  stdio: ['ignore', log, log],
  shell: true,
});
const stop = () => child.kill();
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.on('exit', (code) => process.exit(code ?? 0));
