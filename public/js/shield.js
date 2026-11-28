// Airlock Shield — deterministic detectors, the placeholder vault, masking,
// restoring and leak verification. Pure functions: no network, no Firebase.
// Everything in here runs locally in the browser (and in Node for tests).

export const ENTITY_TYPES = [
  'PERSON', 'EMAIL', 'PHONE', 'ADDRESS', 'ORG', 'ID', 'FINANCIAL',
  'SECRET', 'NETWORK', 'HEALTH', 'DATE_OF_BIRTH', 'OTHER',
];

export const LEVELS = ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'SECRET'];

export function levelIndex(level) {
  const i = LEVELS.indexOf(String(level || '').toUpperCase());
  return i < 0 ? 0 : i;
}

export function maxLevel(a, b) {
  return LEVELS[Math.max(levelIndex(a), levelIndex(b))];
}

function luhn(raw) {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (dbl) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

// Order matters only for labels; overlaps are resolved by span length later.
export const DETECTORS = [
  { type: 'SECRET', label: 'Private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { type: 'SECRET', label: 'AWS access key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { type: 'SECRET', label: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { type: 'SECRET', label: 'LLM API key', re: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/g },
  { type: 'SECRET', label: 'GitHub token', re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g },
  { type: 'SECRET', label: 'Slack token', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  { type: 'SECRET', label: 'Stripe key', re: /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g },
  { type: 'SECRET', label: 'JWT', re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
  { type: 'SECRET', label: 'Connection string', re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s'"<>]+/gi },
  { type: 'SECRET', label: 'Credential', re: /(?<=\b(?:password|passwd|pwd|secret|api[_-]?key|token|access[_-]?key|client[_-]?secret)["']?\s*[:=]\s*["']?)[^\s"',;]{4,}/gi },
  { type: 'EMAIL', label: 'Email', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { type: 'ID', label: 'US SSN', re: /\b\d{3}-\d{2}-\d{4}\b/g },
  { type: 'ID', label: 'KR resident no.', re: /\b\d{6}-[1-4]\d{6}\b/g },
  { type: 'FINANCIAL', label: 'Card number', re: /\b\d(?:[ -]?\d){12,18}\b/g, validate: luhn },
  { type: 'FINANCIAL', label: 'IBAN', re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g },
  { type: 'PHONE', label: 'Phone', re: /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\b\d{2,4}[\s.-])\d{3,4}[\s.-]\d{4}\b/g },
  { type: 'NETWORK', label: 'IP address', re: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g },
];

// Words a small model sometimes flags that are never worth masking.
const STOPWORDS = new Set([
  'i', 'me', 'you', 'we', 'he', 'she', 'they', 'it', 'the', 'a', 'an', 'customer',
  'user', 'team', 'manager', 'hi', 'hello', 'thanks', 'regards', 'dear', 'sir', 'madam',
  'today', 'tomorrow', 'yesterday', 'monday', 'tuesday', 'wednesday', 'thursday',
  'friday', 'saturday', 'sunday', 'support', 'admin', 'n/a', 'none', 'null',
]);

/** Run the deterministic detectors. Returns spans {start,end,text,type,source,label}. */
export function detectDeterministic(text) {
  const spans = [];
  for (const d of DETECTORS) {
    d.re.lastIndex = 0;
    let m;
    while ((m = d.re.exec(text)) !== null) {
      if (m[0].length === 0) { d.re.lastIndex++; continue; }
      if (d.validate && !d.validate(m[0])) continue;
      spans.push({ start: m.index, end: m.index + m[0].length, text: m[0], type: d.type, source: 'rule', label: d.label });
    }
  }
  return spans;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Turn model-reported entities ({text,type}) into spans. Anything the model
 * reports that does not literally occur in the input is discarded, so a
 * hallucinated entity can never inject text into the payload.
 */
export function locateModelEntities(text, entities = []) {
  const spans = [];
  for (const e of entities || []) {
    if (!e || typeof e.text !== 'string') continue;
    const value = e.text.trim();
    if (value.length < 2 || STOPWORDS.has(value.toLowerCase())) continue;
    if (/^\[\[[A-Z_]+_\d+\]\]$/.test(value)) continue;
    const type = ENTITY_TYPES.includes(String(e.type).toUpperCase()) ? String(e.type).toUpperCase() : 'OTHER';
    const re = new RegExp(escapeRegExp(value), 'gi');
    let m;
    while ((m = re.exec(text)) !== null) {
      spans.push({ start: m.index, end: m.index + m[0].length, text: m[0], type, source: 'model', label: 'Gemini Nano' });
    }
  }
  return spans;
}

/** Keep the longest non-overlapping spans; on ties prefer deterministic rules. */
export function resolveOverlaps(spans) {
  const sorted = [...spans].sort((a, b) =>
    (b.end - b.start) - (a.end - a.start) ||
    (a.source === 'rule' ? -1 : 1) - (b.source === 'rule' ? -1 : 1) ||
    a.start - b.start);
  const kept = [];
  for (const s of sorted) {
    if (kept.some((k) => s.start < k.end && k.start < s.end)) continue;
    kept.push(s);
  }
  return kept.sort((a, b) => a.start - b.start);
}

/** The vault maps real values to stable placeholders. It lives in memory only. */
export class Vault {
  constructor() {
    this.byValue = new Map();   // normalized value -> placeholder
    this.byKey = new Map();     // placeholder key (PERSON_1) -> {value,type,label,source}
    this.counters = {};
  }

  static norm(v) { return v.trim().toLowerCase(); }

  placeholderFor(value, type, meta = {}) {
    const n = Vault.norm(value);
    if (this.byValue.has(n)) return this.byValue.get(n);
    this.counters[type] = (this.counters[type] || 0) + 1;
    const key = `${type}_${this.counters[type]}`;
    const ph = `[[${key}]]`;
    this.byValue.set(n, ph);
    this.byKey.set(key, { value, type, ...meta });
    return ph;
  }

  get size() { return this.byKey.size; }

  entries() {
    return [...this.byKey.entries()].map(([key, v]) => ({ key, placeholder: `[[${key}]]`, ...v }));
  }

  values() { return [...this.byKey.values()].map((v) => v.value); }
}

/**
 * Mask text. Returns { sanitized, spans } where spans carry their placeholder.
 */
export function mask(text, { modelEntities = [], vault = new Vault() } = {}) {
  const spans = resolveOverlaps([
    ...detectDeterministic(text),
    ...locateModelEntities(text, modelEntities),
  ]);
  let out = '';
  let cursor = 0;
  const applied = [];
  for (const s of spans) {
    const placeholder = vault.placeholderFor(s.text, s.type, { label: s.label, source: s.source });
    out += text.slice(cursor, s.start) + placeholder;
    cursor = s.end;
    applied.push({ ...s, placeholder });
  }
  out += text.slice(cursor);
  return { sanitized: out, spans: applied, vault };
}

/**
 * Mask any free text (e.g. the user's own instruction) with values already in
 * the vault plus the deterministic rules, so secrets typed in the task box are
 * caught too.
 */
export function maskWithVault(text, vault) {
  if (!text) return '';
  let out = text;
  const known = vault.entries().sort((a, b) => b.value.length - a.value.length);
  for (const e of known) {
    out = out.replace(new RegExp(escapeRegExp(e.value), 'gi'), e.placeholder);
  }
  return mask(out, { vault }).sanitized;
}

const PLACEHOLDER_RE = /\[\[\s*([A-Z][A-Z_]*?_\d+)\s*\]\]|\[([A-Z][A-Z_]*?_\d+)\]/g;

/** Put real values back. Returns { text, restored:[keys], unknown:[keys] }. */
export function restore(text, vault) {
  const restored = [];
  const unknown = [];
  const out = String(text || '').replace(PLACEHOLDER_RE, (match, k1, k2) => {
    const key = k1 || k2;
    const entry = vault.byKey.get(key);
    if (!entry) { unknown.push(key); return match; }
    restored.push(key);
    return entry.value;
  });
  return { text: out, restored, unknown };
}

/** Split restored output into segments so the UI can highlight restored values. */
export function restoreSegments(text, vault) {
  const segs = [];
  let last = 0;
  String(text || '').replace(PLACEHOLDER_RE, (match, k1, k2, offset) => {
    const key = k1 || k2;
    const entry = vault.byKey.get(key);
    if (offset > last) segs.push({ text: text.slice(last, offset) });
    if (entry) segs.push({ text: entry.value, key, type: entry.type });
    else segs.push({ text: match });
    last = offset + match.length;
    return match;
  });
  if (last < String(text || '').length) segs.push({ text: text.slice(last) });
  return segs;
}

/** Which vault values (if any) appear in an outbound payload. Must be empty. */
export function leakCheck(payload, vault) {
  const p = String(payload || '').toLowerCase();
  return vault.entries().filter((e) => e.value.trim().length >= 2 && p.includes(e.value.trim().toLowerCase()));
}

/** Minimum sensitivity implied by what was found, whatever the model says. */
export function floorLevel(spans) {
  let level = 'PUBLIC';
  for (const s of spans) {
    if (s.type === 'SECRET') level = maxLevel(level, 'SECRET');
    else if (['ID', 'FINANCIAL', 'HEALTH'].includes(s.type)) level = maxLevel(level, 'CONFIDENTIAL');
    else level = maxLevel(level, 'INTERNAL');
  }
  return level;
}

export const TASKS = {
  reply: { label: 'Draft a reply', weight: 'heavy', instruction: 'Draft a concise, warm and professional reply to this message. Address the sender by name.' },
  summarize: { label: 'Summarize', weight: 'light', instruction: 'Summarize the key points and the action items as short bullet points.' },
  explain: { label: 'Explain & fix', weight: 'heavy', instruction: 'Explain what is going wrong and list concrete steps to fix it.' },
  rewrite: { label: 'Rewrite', weight: 'light', instruction: 'Rewrite this so it is clear, polite and professional. Keep the meaning.' },
  custom: { label: 'Custom', weight: 'auto', instruction: '' },
};

/**
 * Decide where the task may run. The AI's own sensitivity verdict (plus the
 * deterministic floor) picks the Firebase AI Logic inference mode.
 *
 * Returns { mode, sendRaw, reason, blocked }
 *   mode: 'ONLY_ON_DEVICE' | 'PREFER_ON_DEVICE' | 'PREFER_IN_CLOUD' | null
 */
export function decideRoute({ level, userMode = 'auto', deviceReady, taskKey = 'custom', length = 0, policy = {} }) {
  const sealAt = policy.seal_threshold || 'SECRET';
  const heavyChars = Number(policy.heavy_chars) || 1200;
  const mustSeal = userMode === 'sealed' || levelIndex(level) >= levelIndex(sealAt);

  if (mustSeal) {
    if (!deviceReady) {
      return {
        mode: null, sendRaw: false, blocked: true,
        reason: userMode === 'sealed'
          ? 'Sealed mode needs the on-device model, and it is not ready on this browser.'
          : `${level} content must stay on this device, but the on-device model is not ready. Nothing was sent.`,
      };
    }
    return {
      mode: 'ONLY_ON_DEVICE', sendRaw: true, blocked: false,
      reason: userMode === 'sealed'
        ? 'You chose Sealed: the task runs on Gemini Nano with the real text. Nothing leaves.'
        : `Classified ${level} (policy seals at ${sealAt}). Running on Gemini Nano only. Nothing leaves.`,
    };
  }

  if (userMode === 'cloud') {
    return { mode: 'PREFER_IN_CLOUD', sendRaw: false, blocked: false, reason: 'You allowed the cloud. Only the masked text is sent; Gemini Nano takes over if the cloud is unreachable.' };
  }

  const task = TASKS[taskKey] || TASKS.custom;
  const heavy = task.weight === 'heavy' || length > heavyChars;
  if (heavy) {
    return {
      mode: 'PREFER_IN_CLOUD', sendRaw: false, blocked: false,
      reason: `Classified ${level}. This is a heavier task, so the cloud model is preferred, and it only ever sees the masked text. Offline, Gemini Nano takes over.`,
    };
  }
  return {
    mode: 'PREFER_ON_DEVICE', sendRaw: false, blocked: false,
    reason: `Classified ${level}. Light task: Gemini Nano is preferred. If it is unavailable, the cloud gets the masked text only.`,
  };
}
