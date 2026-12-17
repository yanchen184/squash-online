import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
if (!/^[0-9a-f]{40}$/.test(sha)) {
  throw new Error(`git rev-parse HEAD returned an unexpected value: ${sha}`);
}
writeFileSync('dist/version.txt', `${sha}\n`);
process.stdout.write(`dist/version.txt = ${sha}\n`);
