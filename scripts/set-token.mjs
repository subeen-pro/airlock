#!/usr/bin/env node
// Save an App Check debug token into config.js and redeploy Hosting.
// Usage: npm run token -- 1234abcd-....
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const token = (process.argv[2] || '').trim();
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) {
  console.error('Usage: npm run token -- <App Check debug token (a UUID)>');
  process.exit(1);
}
const path = new URL('../public/js/config.js', import.meta.url);
const src = readFileSync(path, 'utf8').replace(/debugToken:\s*'[^']*'/, `debugToken: '${token}'`);
writeFileSync(path, src);
console.log('Saved the token to public/js/config.js. Deploying…');
const res = spawnSync('npx', ['--yes', 'firebase-tools', 'deploy', '--only', 'hosting'], { stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(res.status ?? 1);
