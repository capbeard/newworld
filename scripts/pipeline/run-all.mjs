import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { PIPELINE_DIR, ROOT_DIR } from './lib.mjs';

const steps = [
  'sync-ios.mjs',
  'sync-docker.mjs',
  'sync-android.mjs',
  'sync-feed.mjs',
  'notify-telegram.mjs'
];

for (const script of steps) {
  console.log(`\n==> Running ${script}`);
  execFileSync('node', [path.join(PIPELINE_DIR, script)], {
    cwd: ROOT_DIR,
    stdio: 'inherit'
  });
}
