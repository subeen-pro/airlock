// Firebase wiring: App Check, Remote Config policy, and Firebase AI Logic
// hybrid inference (Gemini Nano 4 in Chrome <-> Gemini in the cloud).
import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, Schema } from 'firebase/ai';
import { getRemoteConfig, fetchAndActivate, getValue } from 'firebase/remote-config';
import { FIREBASE_CONFIG, APP_CHECK } from './config.js';
import { ENTITY_TYPES, LEVELS } from './shield.js';

let app;
let ai;        // App Check protected: every model that may reach the cloud
let aiDevice;  // device-only models: never send a network request

const LANG = ['en'];
const TEXT_IO = {
  expectedInputs: [{ type: 'text', languages: LANG }],
  expectedOutputs: [{ type: 'text', languages: LANG }],
};

export const DEFAULT_POLICY = {
  policy_name: 'Default policy',
  seal_threshold: 'SECRET',
  heavy_chars: 1200,
  cloud_model: '',
  allow_lite_shield: true,
};

export function isConfigured() {
  return Boolean(FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey && !FIREBASE_CONFIG.apiKey.startsWith('YOUR_'));
}

export function initFirebase() {
  app = initializeApp(FIREBASE_CONFIG);

  // App Check is required by Firebase AI Logic. A registered debug token is
  // accepted for hackathon judging; reCAPTCHA is used when a key is set.
  const onLocalhost = ['localhost', '127.0.0.1'].includes(location.hostname);
  const noRecaptcha = !APP_CHECK.recaptchaEnterpriseKey && !APP_CHECK.recaptchaV3Key;
  if (APP_CHECK.debugToken) {
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = APP_CHECK.debugToken;
  } else if (onLocalhost && noRecaptcha) {
    captureDebugToken();
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  }
  const provider = APP_CHECK.recaptchaEnterpriseKey
    ? new ReCaptchaEnterpriseProvider(APP_CHECK.recaptchaEnterpriseKey)
    : new ReCaptchaV3Provider(APP_CHECK.recaptchaV3Key || 'debug-token-mode');
  initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true });

  ai = getAI(app, { backend: new GoogleAIBackend() });

  // ONLY_ON_DEVICE calls never reach Google's servers, so they run on a second
  // app instance without App Check. That keeps the scanner and sealed tasks
  // working offline, or while an App Check token is being refreshed.
  const deviceApp = initializeApp(FIREBASE_CONFIG, 'airlock-device-only');
  aiDevice = getAI(deviceApp, { backend: new GoogleAIBackend() });
  return app;
}

/** Surface the auto-generated App Check debug token in the UI, not just the console. */
function captureDebugToken() {
  for (const level of ['log', 'info', 'warn', 'debug']) {
    const original = console[level].bind(console);
    console[level] = (...args) => {
      const m = args.map(String).join(' ').match(/debug token:?\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
      if (m) window.dispatchEvent(new CustomEvent('airlock:debugtoken', { detail: m[1] }));
      original(...args);
    };
  }
}

/** Org policy delivered by Remote Config, with safe in-code defaults. */
export async function loadPolicy() {
  try {
    const rc = getRemoteConfig(app);
    rc.settings.minimumFetchIntervalMillis = 60_000;
    rc.defaultConfig = Object.fromEntries(Object.entries(DEFAULT_POLICY).map(([k, v]) => [k, String(v)]));
    await fetchAndActivate(rc);
    const level = getValue(rc, 'seal_threshold').asString().toUpperCase();
    return {
      policy_name: getValue(rc, 'policy_name').asString() || DEFAULT_POLICY.policy_name,
      seal_threshold: LEVELS.includes(level) ? level : DEFAULT_POLICY.seal_threshold,
      heavy_chars: getValue(rc, 'heavy_chars').asNumber() || DEFAULT_POLICY.heavy_chars,
      cloud_model: getValue(rc, 'cloud_model').asString().trim(),
      allow_lite_shield: getValue(rc, 'allow_lite_shield').asBoolean(),
      source: getValue(rc, 'seal_threshold').getSource(),
    };
  } catch (err) {
    console.warn('[Airlock] Remote Config unavailable, using defaults', err);
    return { ...DEFAULT_POLICY, source: 'default' };
  }
}

/** Chrome Prompt API availability for Gemini Nano. */
export async function deviceAvailability() {
  if (!('LanguageModel' in self)) return 'unsupported';
  try {
    return await self.LanguageModel.availability(TEXT_IO);
  } catch {
    return 'unavailable';
  }
}

/**
 * Download / warm up Gemini Nano. Must be called from a user gesture.
 * Uses Firebase AI Logic's initializeDeviceModel when present.
 */
export async function prepareDeviceModel(onProgress = () => {}) {
  const model = getGenerativeModel(aiDevice, { mode: InferenceMode.ONLY_ON_DEVICE, onDeviceParams: { createOptions: TEXT_IO } });
  if (typeof model.initializeDeviceModel === 'function') {
    await model.initializeDeviceModel((fraction) => onProgress(Number(fraction) || 0));
  } else if ('LanguageModel' in self) {
    const session = await self.LanguageModel.create({
      ...TEXT_IO,
      monitor(m) { m.addEventListener('downloadprogress', (e) => onProgress(e.loaded)); },
    });
    session.destroy?.();
  }
  onProgress(1);
}

/**
 * Since JS SDK 12.14, each model instance initializes its on-device session
 * explicitly. Once Gemini Nano is downloaded this is quick and needs no gesture.
 */
export async function warmDevice(model) {
  if (typeof model.initializeDeviceModel !== 'function') return;
  try {
    await model.initializeDeviceModel(() => {});
  } catch (err) {
    console.warn('[Airlock] initializeDeviceModel failed', err);
  }
}

// ---------------------------------------------------------------- scanning

const ENTITY_SCHEMA = Schema.object({
  properties: {
    text: Schema.string(),
    type: Schema.enumString({ enum: ENTITY_TYPES }),
  },
});

const SCAN_SCHEMA = Schema.object({
  properties: {
    sensitivity: Schema.enumString({ enum: LEVELS }),
    reason: Schema.string(),
    entities: Schema.array({ items: ENTITY_SCHEMA }),
  },
});

const IMAGE_SCHEMA = Schema.object({
  properties: {
    transcript: Schema.string(),
    sensitivity: Schema.enumString({ enum: LEVELS }),
    reason: Schema.string(),
    entities: Schema.array({ items: ENTITY_SCHEMA }),
  },
});

const SCAN_RULES = `You are a data-loss-prevention scanner that runs locally on the user's computer.
List every sensitive value that must not be sent to a third-party AI service:
people's names, email addresses, phone numbers, street addresses, confidential customer or company names,
account / order / employee / ticket IDs, card or bank numbers, passwords, API keys, tokens, connection strings,
internal hostnames and IP addresses, health information, and dates of birth.
Copy each value exactly as it appears, character for character. Short identifiers only, never whole sentences.
Do not list generic words such as "customer" or "team".
Then rate the overall sensitivity:
PUBLIC: nothing sensitive.
INTERNAL: names or ordinary work details.
CONFIDENTIAL: personal data of customers or employees, financial data, HR or performance matters.
SECRET: credentials, keys, passwords, tokens, or anything that grants system access.
Give a one-sentence reason.`;

function parseJSON(raw) {
  const s = String(raw || '').replace(/```(?:json)?/gi, '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('The on-device scanner returned no JSON.');
  return JSON.parse(s.slice(a, b + 1));
}

function chunk(text, size = 3000) {
  if (text.length <= size) return [text];
  const parts = [];
  let i = 0;
  while (i < text.length) {
    let end = Math.min(i + size, text.length);
    const nl = text.lastIndexOf('\n', end);
    if (end < text.length && nl > i + size / 2) end = nl;
    parts.push(text.slice(i, end));
    i = end;
  }
  return parts;
}

/**
 * Scan text with Gemini Nano. ONLY_ON_DEVICE on purpose: the scanner sees raw
 * data, so it must never fall back to the cloud.
 */
export async function scanTextOnDevice(text) {
  const model = getGenerativeModel(aiDevice, {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: { createOptions: TEXT_IO, promptOptions: { responseConstraint: SCAN_SCHEMA } },
  });
  await warmDevice(model);
  const merged = { sensitivity: 'PUBLIC', reasons: [], entities: [], source: 'ON_DEVICE' };
  for (const part of chunk(text)) {
    const result = await model.generateContent(`${SCAN_RULES}\n\nTEXT:\n"""\n${part}\n"""`);
    const data = parseJSON(result.response.text());
    if (LEVELS.indexOf(data.sensitivity) > LEVELS.indexOf(merged.sensitivity)) merged.sensitivity = data.sensitivity;
    if (data.reason) merged.reasons.push(data.reason);
    merged.entities.push(...(data.entities || []));
    merged.source = result.response.inferenceSource || merged.source;
  }
  return { ...merged, reason: merged.reasons[0] || '' };
}

/** Read a screenshot with Gemini Nano (multimodal). The image never leaves. */
export async function scanImageOnDevice(base64, mimeType) {
  const model = getGenerativeModel(aiDevice, {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: {
      createOptions: {
        expectedInputs: [{ type: 'text', languages: LANG }, { type: 'image' }],
        expectedOutputs: [{ type: 'text', languages: LANG }],
      },
      promptOptions: { responseConstraint: IMAGE_SCHEMA },
    },
  });
  await warmDevice(model);
  const prompt = `${SCAN_RULES}\n\nFirst transcribe all readable text in the screenshot into "transcript", keeping line breaks. Then scan the transcript.`;
  const result = await model.generateContent([prompt, { inlineData: { mimeType, data: base64 } }]);
  const data = parseJSON(result.response.text());
  return { ...data, source: result.response.inferenceSource || 'ON_DEVICE' };
}

// ---------------------------------------------------------------- task

/** Build the task model for the routed inference mode. */
export function taskModel(modeName, policy = DEFAULT_POLICY) {
  const params = {
    mode: InferenceMode[modeName],
    onDeviceParams: { createOptions: TEXT_IO },
  };
  // inCloudParams replaces the SDK's default cloud model, so only send it when
  // the policy names a model; otherwise Firebase AI Logic picks its default.
  if (modeName !== 'ONLY_ON_DEVICE' && policy.cloud_model) {
    params.inCloudParams = {
      model: policy.cloud_model,
      generationConfig: { temperature: 0.4, maxOutputTokens: 1200 },
    };
  }
  return getGenerativeModel(modeName === 'ONLY_ON_DEVICE' ? aiDevice : ai, params);
}

/** Stream a task; falls back to a single call if streaming is unavailable. */
export async function runTask(model, prompt, onText = () => {}) {
  let text = '';
  let source;
  try {
    const res = await model.generateContentStream(prompt);
    for await (const chunkRes of res.stream) {
      text += chunkRes.text();
      source = chunkRes.inferenceSource || source;
      onText(text);
    }
    const final = await res.response;
    return { text: final.text() || text, source: final.inferenceSource || source };
  } catch (err) {
    if (text) throw err;
    console.warn('[Airlock] streaming failed, retrying without streaming', err);
    const res = await model.generateContent(prompt);
    text = res.response.text();
    onText(text);
    return { text, source: res.response.inferenceSource };
  }
}
