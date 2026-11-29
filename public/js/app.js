import {
  Vault, mask, maskWithVault, restore, restoreSegments, leakCheck, floorLevel,
  maxLevel, decideRoute, TASKS,
} from './shield.js';
import { SAMPLES } from './samples.js';
import {
  isConfigured, initFirebase, loadPolicy, deviceAvailability, prepareDeviceModel,
  scanTextOnDevice, scanImageOnDevice, taskModel, runTask, warmDevice, DEFAULT_POLICY,
} from './firebase.js';

const $ = (id) => document.getElementById(id);
const PLACEHOLDER_SPLIT = /(\[\[[A-Z][A-Z_]*?_\d+\]\])/g;

const state = {
  device: 'unknown',
  policy: { ...DEFAULT_POLICY, source: 'default' },
  inputKind: 'text',
  image: null,          // { base64, mimeType, url }
  task: 'reply',
  busy: false,
  lastRaw: '',
  lastVault: null,
  stats: { protected: 0, device: 0, cloud: 0 },
};

// ------------------------------------------------------------------ helpers

function setChip(id, tone, text) {
  const el = $(id);
  el.dataset.tone = tone;
  el.querySelector('.txt').textContent = text;
}

let toastTimer;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4200);
}

const STAGE_VERB = { scan: 'Scanning', mask: 'Masking', route: 'Routing', generate: 'Generating', restore: 'Restoring' };
let stageTimer = null;

function stage(name, st, whereClass, whereText) {
  const li = document.querySelector(`[data-stage="${name}"]`);
  li.dataset.state = st;
  li.querySelector('.where')?.remove();
  clearInterval(stageTimer);
  if (st === 'active') {
    // Live elapsed time, so a slow on-device step never looks frozen.
    const tag = document.createElement('span');
    tag.className = 'where rules';
    li.append(tag);
    const t0 = performance.now();
    const tick = () => { tag.textContent = `${STAGE_VERB[name]} ${Math.floor((performance.now() - t0) / 1000)}s`; };
    tick();
    stageTimer = setInterval(tick, 500);
    return;
  }
  if (whereText) {
    const tag = document.createElement('span');
    tag.className = `where ${whereClass}`;
    tag.textContent = whereText;
    li.append(tag);
  }
}

function resetStages() {
  clearInterval(stageTimer);
  document.querySelectorAll('.stages li').forEach((li) => {
    delete li.dataset.state;
    li.querySelector('.where')?.remove();
  });
}

/** Render text with placeholders drawn as redaction tokens. Safe: text nodes only. */
function renderTokens(el, text, vault, fresh = false) {
  el.replaceChildren();
  for (const part of String(text).split(PLACEHOLDER_SPLIT)) {
    if (!part) continue;
    const m = part.match(/^\[\[([A-Z][A-Z_]*?_\d+)\]\]$/);
    if (m) {
      const span = document.createElement('span');
      span.className = `tok${fresh ? ' fresh' : ''}`;
      const entry = vault?.byKey.get(m[1]);
      span.dataset.type = entry?.type || m[1].replace(/_\d+$/, '');
      span.textContent = m[1];
      el.append(span);
    } else {
      el.append(document.createTextNode(part));
    }
  }
}

function renderAnswer(rawText, vault) {
  const el = $('answer');
  state.lastRaw = rawText;
  state.lastVault = vault;
  el.classList.toggle('raw', $('show-raw').checked);
  if ($('show-raw').checked) { renderTokens(el, rawText, vault); return; }
  el.replaceChildren();
  for (const seg of restoreSegments(rawText, vault)) {
    if (seg.key) {
      const s = document.createElement('span');
      s.className = 'restored';
      s.title = `Restored on this device from [[${seg.key}]]`;
      s.textContent = seg.text;
      el.append(s);
    } else {
      el.append(document.createTextNode(seg.text));
    }
  }
}

function renderVault(vault) {
  const body = $('vault');
  body.replaceChildren();
  for (const e of vault.entries()) {
    const tr = document.createElement('tr');
    for (const v of [e.placeholder, e.source === 'model' ? 'Gemini Nano' : e.label, e.value]) {
      const td = document.createElement('td');
      td.textContent = v;
      tr.append(td);
    }
    body.append(tr);
  }
  $('vault-count').textContent = vault.size;
  $('vault-box').hidden = vault.size === 0;
}

function renderReceipt(rows) {
  const dl = $('receipt');
  dl.replaceChildren();
  for (const [k, v] of rows) {
    const div = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = k;
    dd.textContent = v;
    div.append(dt, dd);
    dl.append(div);
  }
}

function renderStats() {
  $('s-protected').textContent = state.stats.protected;
  $('s-device').textContent = state.stats.device;
  $('s-cloud').textContent = state.stats.cloud;
}

function normSource(src) {
  const s = String(src || '').toUpperCase();
  if (s.includes('DEVICE')) return 'ON_DEVICE';
  if (s.includes('CLOUD')) return 'IN_CLOUD';
  return '';
}

function friendlyError(err) {
  const msg = String(err?.message || err);
  if (/app[- ]?check|appCheck|attestation/i.test(msg)) {
    return 'App Check rejected the request. Register this browser\'s debug token in Firebase console > App Check > Manage debug tokens, or set a reCAPTCHA key in config.js.';
  }
  if (/firebasevertexai|firebaseml|SERVICE_DISABLED|has not been used|is disabled|ai logic/i.test(msg)) {
    return 'Firebase AI Logic is not enabled for this project yet. Open Firebase console > AI Services > AI Logic > Get started, choose the Gemini Developer API, wait a minute, then try again.';
  }
  if (/api key|API_KEY|permission|403/i.test(msg)) {
    return `The cloud model refused the request (${msg}). Check that Firebase AI Logic is enabled with the Gemini Developer API.`;
  }
  if (/LanguageModel|on-device|device model|not available/i.test(msg)) {
    return `The on-device model could not run (${msg}). Use desktop Chrome, enable chrome://flags/#prompt-api-for-gemini-nano-multimodal-input, then press "Prepare on-device model".`;
  }
  return msg;
}

function buildPrompt({ sendRaw, instruction, body }) {
  const style = 'Answer in plain text without Markdown headings or bold, in under 150 words. Bullet points may start with "- ".';
  if (sendRaw) {
    return `You are a helpful assistant. ${style}\n\nTASK: ${instruction}\n\nINPUT:\n"""\n${body}\n"""`;
  }
  return `You are a helpful assistant. ${style}
Some values in the INPUT were replaced with placeholders such as [[PERSON_1]] or [[EMAIL_2]] to protect privacy.
Treat each placeholder as the real value. Whenever you refer to one, write the placeholder exactly as it appears, including the double square brackets.
Never guess or invent the hidden values, and do not mention placeholders or masking.

TASK: ${instruction}

INPUT:
"""
${body}
"""`;
}

// ------------------------------------------------------------------ device

async function refreshDevice() {
  const a = await deviceAvailability();
  state.device = a;
  const map = {
    available: ['good', 'Gemini Nano ready'],
    downloadable: ['warn', 'Gemini Nano: download needed'],
    downloading: ['busy', 'Gemini Nano downloading'],
    unavailable: ['bad', 'Gemini Nano unavailable here'],
    unsupported: ['bad', 'Gemini Nano needs desktop Chrome'],
  };
  const [tone, text] = map[a] || ['warn', `Gemini Nano: ${a}`];
  setChip('st-device', tone, text);
  $('btn-prepare').hidden = a === 'available';
  return a;
}

async function onPrepare() {
  if (!isConfigured()) { toast('Add your Firebase config first.'); return; }
  const btn = $('btn-prepare');
  btn.disabled = true;
  setChip('st-device', 'busy', 'Gemini Nano downloading 0%');
  try {
    await prepareDeviceModel((f) => setChip('st-device', 'busy', `Gemini Nano downloading ${Math.round(f * 100)}%`));
    toast('Gemini Nano is ready on this device.');
  } catch (err) {
    console.error(err);
    toast(friendlyError(err));
  } finally {
    btn.disabled = false;
    await refreshDevice();
  }
}

function refreshNetwork() {
  if (navigator.onLine) setChip('st-net', 'cloud', 'Online');
  else setChip('st-net', 'warn', 'Offline: device only');
}

// ------------------------------------------------------------------ image

async function loadImage(file) {
  if (!file || !file.type.startsWith('image/')) { toast('Choose a PNG or JPEG screenshot.'); return; }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  await img.decode();
  // Re-encode to keep within the on-device token budget and a supported type.
  const max = 1400;
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL('image/png');
  state.image = { base64: dataUrl.split(',')[1], mimeType: 'image/png', url };
  $('preview').src = url;
  $('preview').hidden = false;
  $('drop-hint').hidden = true;
  selectTab('image');
}

function selectTab(kind) {
  state.inputKind = kind;
  $('tab-text').setAttribute('aria-selected', String(kind === 'text'));
  $('tab-image').setAttribute('aria-selected', String(kind === 'image'));
  $('pane-text').hidden = kind !== 'text';
  $('pane-image').hidden = kind !== 'image';
}

// ------------------------------------------------------------------ pipeline

function selectedMode() {
  return document.querySelector('input[name="mode"]:checked').value;
}

function resetRun() {
  resetStages();
  $('verdict').hidden = true;
  $('masked').replaceChildren();
  $('vault-box').hidden = true;
  $('outbound').hidden = true;
  $('leak').hidden = true;
  $('door').hidden = true;
  $('cloud-state').textContent = 'Waiting for the routing decision…';
  $('answer').replaceChildren();
  $('btn-copy').disabled = true;
  $('h-chamber').parentElement.dataset.outer = '';
}

async function run() {
  if (state.busy) return false;
  if (!isConfigured()) { toast('Add your Firebase config to public/js/config.js first.'); return false; }

  const instruction = state.task === 'custom' ? $('custom').value.trim() : TASKS[state.task].instruction;
  if (!instruction) { toast('Describe the task first.'); $('custom').focus(); return false; }
  if (state.inputKind === 'text' && !$('input').value.trim()) { toast('Paste some text or pick a sample.'); return false; }
  if (state.inputKind === 'image' && !state.image) { toast('Add a screenshot first.'); return false; }
  let ok = false;

  state.busy = true;
  $('btn-run').disabled = true;
  $('btn-run').textContent = 'Working…';
  resetRun();
  const t0 = performance.now();
  const userMode = selectedMode();
  const vault = new Vault();
  const chamber = $('h-chamber').parentElement;
  let current = 'scan';

  try {
    // 1. Scan ------------------------------------------------------------
    stage('scan', 'active');
    const deviceReady = (await refreshDevice()) === 'available';
    let text;
    let scan = null;
    let scannedBy;

    if (state.inputKind === 'image') {
      if (!deviceReady) {
        stage('scan', 'fail', 'blocked', 'Blocked');
        throw new Error('Screenshots are only read on this device, and Gemini Nano is not ready. Press "Prepare on-device model" first. The image was not uploaded.');
      }
      scan = await scanImageOnDevice(state.image.base64, state.image.mimeType);
      text = String(scan.transcript || '').trim();
      if (!text) throw new Error('Gemini Nano could not read any text in that screenshot.');
      scannedBy = 'Gemini Nano on device (screenshot never uploaded)';
      stage('scan', 'done', 'on-device', 'On device');
    } else {
      text = $('input').value.trim();
      if (deviceReady) {
        try {
          scan = await scanTextOnDevice(text);
          scannedBy = 'Gemini Nano on device + rules';
          stage('scan', 'done', 'on-device', 'On device');
        } catch (err) {
          console.warn('[Airlock] on-device scan failed, rules only', err);
          scannedBy = 'Rules only (Gemini Nano scan failed)';
          stage('scan', 'done', 'rules', 'Rules only');
        }
      } else if (state.policy.allow_lite_shield) {
        scannedBy = 'Rules only (Gemini Nano not ready)';
        stage('scan', 'done', 'rules', 'Rules only');
      } else {
        stage('scan', 'fail', 'blocked', 'Blocked');
        throw new Error('Your organization\'s policy requires the on-device scanner, and Gemini Nano is not ready in this browser.');
      }
    }

    // 2. Mask ------------------------------------------------------------
    current = 'mask';
    stage('mask', 'active');
    const { sanitized, spans } = mask(text, { modelEntities: scan?.entities || [], vault });
    renderTokens($('masked'), sanitized, vault, true);
    renderVault(vault);
    const byModel = vault.entries().filter((e) => e.source === 'model').length;
    stage('mask', 'done', 'on-device', `${vault.size} masked`);

    // 3. Route -----------------------------------------------------------
    current = 'route';
    stage('route', 'active');
    const level = maxLevel(scan?.sensitivity || 'PUBLIC', floorLevel(spans));
    const decision = decideRoute({
      level, userMode, deviceReady, taskKey: state.task, length: text.length, policy: state.policy,
    });
    $('level').textContent = level;
    $('level').dataset.level = level;
    $('verdict-reason').textContent = [scan?.reason, decision.reason].filter(Boolean).join(' ');
    $('verdict').hidden = false;

    const receipt = [
      ['Input', state.inputKind === 'image' ? 'Screenshot, read on device' : `Text, ${text.length.toLocaleString()} characters`],
      ['Scanned by', scannedBy],
      ['Values masked', `${vault.size} (${byModel} by Gemini Nano, ${vault.size - byModel} by rules)`],
      ['Sensitivity', level],
    ];

    if (decision.blocked) {
      stage('route', 'fail', 'blocked', 'Blocked');
      chamber.dataset.outer = 'sealed';
      $('door').hidden = false;
      $('cloud-state').textContent = 'Nothing was sent. The outer door stayed shut.';
      renderReceipt([...receipt, ['Decision', 'Blocked'], ['Sent to cloud', 'Nothing']]);
      $('answer').replaceChildren(Object.assign(document.createElement('p'), { className: 'error', textContent: decision.reason }));
      return false;
    }
    const modeLabel = { ONLY_ON_DEVICE: 'Device only', PREFER_ON_DEVICE: 'Prefer device', PREFER_IN_CLOUD: 'Prefer cloud' }[decision.mode];
    if (decision.mode === 'ONLY_ON_DEVICE') {
      chamber.dataset.outer = 'sealed';
      $('door').hidden = false;
      $('cloud-state').textContent = 'Sealed. This task runs on Gemini Nano, and nothing will leave this device.';
    } else {
      $('cloud-state').textContent = 'Waiting for the model. If the cloud answers, you will see exactly what it received.';
    }
    stage('route', 'done', decision.mode === 'ONLY_ON_DEVICE' ? 'on-device' : 'in-cloud', modeLabel);

    // 4. Generate --------------------------------------------------------
    current = 'generate';
    stage('generate', 'active');
    const body = decision.sendRaw ? text : sanitized;
    const task = decision.sendRaw ? instruction : maskWithVault(instruction, vault);
    const prompt = buildPrompt({ sendRaw: decision.sendRaw, instruction: task, body });

    if (!decision.sendRaw) {
      const leaks = leakCheck(prompt, vault);
      if (leaks.length) throw new Error(`Stopped before sending: ${leaks.length} real value(s) were still in the payload.`);
    }

    const model = taskModel(decision.mode, state.policy);
    if (deviceReady) await warmDevice(model);
    const result = await runTask(model, prompt, (partial) => renderAnswer(partial, vault));
    const ranOn = normSource(result.source) || (decision.mode === 'ONLY_ON_DEVICE' ? 'ON_DEVICE' : '');

    if (ranOn === 'ON_DEVICE') {
      state.stats.device++;
      stage('generate', 'done', 'on-device', 'On device');
      chamber.dataset.outer = 'sealed';
      $('door').hidden = false;
      $('cloud-state').replaceChildren(Object.assign(document.createElement('strong'), { textContent: 'Nothing left this device.' }),
        document.createTextNode(' Gemini Nano answered locally, so the outer door stayed shut.'));
    } else {
      if (ranOn === 'IN_CLOUD') state.stats.cloud++;
      stage('generate', 'done', 'in-cloud', ranOn === 'IN_CLOUD' ? 'In cloud' : 'Not reported');
      chamber.dataset.outer = 'open';
      $('cloud-state').replaceChildren(
        Object.assign(document.createElement('strong'), { textContent: ranOn === 'IN_CLOUD' ? 'Gemini in the cloud received exactly this:' : 'At most this could have left the device:' }),
      );
      renderTokens($('outbound'), prompt, vault);
      $('outbound').hidden = false;
      const ob = $('outbound');
      ob.scrollTop = Math.max(0, (ob.scrollHeight * prompt.indexOf('TASK:')) / prompt.length - 12);
      const leaks = leakCheck(prompt, vault);
      const leak = $('leak');
      leak.className = `leak ${leaks.length ? 'fail' : 'pass'}`;
      leak.textContent = leaks.length
        ? `${leaks.length} real value(s) found in the payload.`
        : `Verified: 0 of ${vault.size} real values in the payload.`;
      leak.hidden = false;
    }

    // 5. Restore ---------------------------------------------------------
    current = 'restore';
    stage('restore', 'active');
    const restored = restore(result.text, vault);
    renderAnswer(result.text, vault);
    $('btn-copy').disabled = false;
    stage('restore', 'done', 'on-device', decision.sendRaw ? 'Not needed' : `${new Set(restored.restored).size} restored`);

    state.stats.protected += decision.sendRaw ? 0 : vault.size;
    renderStats();

    renderReceipt([
      ...receipt,
      ['Inference mode', decision.mode],
      ['Ran on', ranOn === 'ON_DEVICE' ? 'Gemini Nano, this device' : ranOn === 'IN_CLOUD' ? 'Gemini, cloud' : 'Not reported by SDK'],
      ['Sent to cloud', ranOn === 'ON_DEVICE' ? 'Nothing' : `${prompt.length.toLocaleString()} characters, masked`],
      ['Real values sent', decision.sendRaw ? 'None (stayed on device)' : `0 of ${vault.size}`],
      ['Values restored', decision.sendRaw ? 'Not needed' : String(new Set(restored.restored).size)],
      ['Time', `${((performance.now() - t0) / 1000).toFixed(1)} s`],
    ]);
    ok = true;
  } catch (err) {
    console.error(err);
    stage(current, 'fail', 'blocked', 'Failed');
    const p = document.createElement('p');
    p.className = 'error';
    p.textContent = friendlyError(err);
    $('answer').replaceChildren(p);
    if ($('cloud-state').textContent.startsWith('Waiting')) $('cloud-state').textContent = 'Nothing was sent.';
  } finally {
    state.busy = false;
    $('btn-run').disabled = false;
    $('btn-run').textContent = 'Send through Airlock';
  }
  return ok;
}

// ------------------------------------------------------------------ wiring

function loadSample(id) {
  const s = SAMPLES.find((x) => x.id === id);
  if (!s) return;
  $('input').value = s.text;
  selectTab('text');
  setTask(s.task);
}

async function loadSampleShot() {
  const blob = await (await fetch('samples/demo-screenshot.png')).blob();
  await loadImage(new File([blob], 'demo-screenshot.png', { type: 'image/png' }));
  setTask('reply');
}

function showDebugToken(token) {
  const box = $('token-box');
  $('token-value').textContent = token;
  const pid = state.projectId;
  $('token-link').href = pid
    ? `https://console.firebase.google.com/project/${pid}/appcheck/apps`
    : 'https://console.firebase.google.com/';
  box.hidden = false;
}

function buildControls() {
  const samples = document.querySelector('#pane-text .samples');
  for (const s of SAMPLES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = s.title;
    b.addEventListener('click', () => loadSample(s.id));
    samples.append(b);
  }

  const tasks = $('tasks');
  for (const [key, t] of Object.entries(TASKS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.task = key;
    b.textContent = t.label;
    b.setAttribute('aria-pressed', String(key === state.task));
    b.addEventListener('click', () => setTask(key));
    tasks.append(b);
  }
}

function setTask(key) {
  state.task = key;
  document.querySelectorAll('#tasks button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.task === key)));
  $('custom').hidden = key !== 'custom';
  if (key === 'custom') $('custom').focus();
}

function wire() {
  $('btn-run').addEventListener('click', run);
  $('btn-prepare').addEventListener('click', onPrepare);
  $('tab-text').addEventListener('click', () => selectTab('text'));
  $('tab-image').addEventListener('click', () => selectTab('image'));
  $('file').addEventListener('change', (e) => loadImage(e.target.files[0]));
  $('btn-sample-shot').addEventListener('click', loadSampleShot);
  $('token-copy').addEventListener('click', async () => {
    await navigator.clipboard.writeText($('token-value').textContent);
    toast('Copied. Add it in App Check > Manage debug tokens, then reload.');
  });
  window.addEventListener('airlock:debugtoken', (e) => showDebugToken(e.detail));

  const drop = $('drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); loadImage(e.dataTransfer.files[0]); });
  document.addEventListener('paste', (e) => {
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) { e.preventDefault(); loadImage(item.getAsFile()); }
  });

  $('show-raw').addEventListener('change', () => { if (state.lastVault) renderAnswer(state.lastRaw, state.lastVault); });
  $('btn-copy').addEventListener('click', async () => {
    await navigator.clipboard.writeText(restore(state.lastRaw, state.lastVault).text);
    toast('Copied the restored answer.');
  });
  $('input').addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') run(); });

  window.addEventListener('online', refreshNetwork);
  window.addEventListener('offline', refreshNetwork);
}

async function boot() {
  buildControls();
  wire();
  refreshNetwork();
  if (!isConfigured()) {
    $('setup-banner').hidden = false;
    setChip('st-policy', 'warn', 'Not configured');
    await refreshDevice();
    return;
  }
  state.projectId = initFirebase().options?.projectId || '';
  await refreshDevice();
  state.policy = await loadPolicy();
  setChip('st-policy', state.policy.source === 'remote' ? 'good' : 'idle',
    `${state.policy.policy_name}: seal at ${state.policy.seal_threshold}`);
}

boot().then(async () => {
  if (new URLSearchParams(location.search).has('tour')) {
    const { setupTour } = await import('./tour.js');
    setupTour({ run, loadSample, loadSampleShot });
  }
});
