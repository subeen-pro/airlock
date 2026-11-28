#!/usr/bin/env node
// One-command setup: Firebase login, project, web app, config.js, Remote Config and Hosting.
// Usage: npm run setup            (create a new project or pick an existing one)
//        npm run setup -- my-id   (use an existing project ID)
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { randomBytes } from 'node:crypto';

const root = new URL('..', import.meta.url);
const file = (p) => new URL(p, root);
const isWin = process.platform === 'win32';
const rl = createInterface({ input: process.stdin, output: process.stdout });

function fb(args, { json = false } = {}) {
  const full = ['--yes', 'firebase-tools', ...args, ...(json ? ['--json'] : [])];
  const res = spawnSync('npx', full, { shell: isWin, stdio: json ? ['inherit', 'pipe', 'inherit'] : 'inherit', encoding: 'utf8' });
  if (!json) {
    if (res.status !== 0) throw new Error(`firebase ${args.join(' ')} failed`);
    return null;
  }
  const out = res.stdout || '';
  const start = out.indexOf('{');
  const data = start >= 0 ? JSON.parse(out.slice(start)) : {};
  if (res.status !== 0 || data.status === 'error') throw new Error(`firebase ${args.join(' ')} failed: ${data.error || out}`);
  return data.result;
}

function step(n, text) { console.log(`\n\x1b[1m[${n}/6] ${text}\x1b[0m`); }

try {
  step(1, 'Signing in to Firebase (a browser window may open)');
  fb(['login']);

  step(2, 'Choosing a project');
  let projectId = process.argv[2];
  if (!projectId) {
    const answer = (await rl.question('Existing Firebase project ID (press Enter to create a new one): ')).trim();
    if (answer) projectId = answer;
    else {
      projectId = `airlock-${randomBytes(3).toString('hex')}`;
      console.log(`Creating project ${projectId} …`);
      fb(['projects:create', projectId, '--display-name', 'Airlock']);
    }
  }

  step(3, 'Registering the web app');
  const apps = fb(['apps:list', 'WEB', '--project', projectId], { json: true }) || [];
  let app = apps.find((a) => a.displayName === 'Airlock web') || apps[0];
  if (!app) app = fb(['apps:create', 'WEB', 'Airlock web', '--project', projectId], { json: true });
  const sdk = fb(['apps:sdkconfig', 'WEB', app.appId, '--project', projectId], { json: true });
  let config = sdk?.sdkConfig;
  if (!config && sdk?.fileContents) {
    const m = sdk.fileContents.match(/\{[\s\S]*\}/);
    config = m ? JSON.parse(m[0]) : null;
  }
  if (!config?.apiKey) throw new Error('Could not read the web app config.');

  const cfgPath = file('public/js/config.js');
  const cfg = readFileSync(cfgPath, 'utf8').replace(
    /export const FIREBASE_CONFIG = \{[\s\S]*?\};/,
    `export const FIREBASE_CONFIG = ${JSON.stringify({
      apiKey: config.apiKey, authDomain: config.authDomain, projectId: config.projectId,
      storageBucket: config.storageBucket, messagingSenderId: config.messagingSenderId, appId: config.appId,
    }, null, 2)};`,
  );
  writeFileSync(cfgPath, cfg);
  writeFileSync(file('.firebaserc'), `${JSON.stringify({ projects: { default: projectId } }, null, 2)}\n`);
  console.log('Wrote public/js/config.js and .firebaserc');

  step(4, 'Turn on Firebase AI Logic (one click in the console)');
  console.log(`Open: https://console.firebase.google.com/project/${projectId}/ailogic`);
  console.log('Click "Get started", choose "Gemini Developer API", and finish the steps.');
  await rl.question('Press Enter when that is done… ');

  step(5, 'Deploying Remote Config policy and Hosting');
  fb(['deploy', '--only', 'hosting,remoteconfig', '--project', projectId]);

  step(6, 'Done');
  console.log(`
Live URL: https://${projectId}.web.app

Last step, App Check:
  1. npm run serve   and open http://localhost:5050 in Chrome
  2. Airlock shows an App Check debug token at the top. Copy it.
  3. Register it: https://console.firebase.google.com/project/${projectId}/appcheck/apps
     (menu next to "Airlock web" > Manage debug tokens > Add)
  4. npm run token -- <the-token>    (lets the live URL use it too, and redeploys)
`);
} catch (err) {
  console.error(`\n\x1b[31m${err.message}\x1b[0m`);
  process.exitCode = 1;
} finally {
  rl.close();
}
