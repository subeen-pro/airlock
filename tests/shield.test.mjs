// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Vault, mask, maskWithVault, restore, restoreSegments, leakCheck,
  floorLevel, decideRoute, detectDeterministic, locateModelEntities,
} from '../public/js/shield.js';
import { SAMPLES } from '../public/js/samples.js';

test('deterministic detectors catch secrets and PII', () => {
  const t = 'key AKIAIOSFODNN7EXAMPLE mail jane.doe@acme.io card 4111 1111 1111 1111 ip 10.0.4.12 password: hunter2!! tel +1 415-555-0134';
  const types = detectDeterministic(t).map((s) => s.type);
  for (const ty of ['SECRET', 'EMAIL', 'FINANCIAL', 'NETWORK', 'PHONE']) assert.ok(types.includes(ty), ty);
});

test('card numbers must pass Luhn', () => {
  assert.equal(detectDeterministic('order 1234 5678 9012 3456').filter((s) => s.type === 'FINANCIAL').length, 0);
});

test('model entities that are not in the text are dropped', () => {
  const spans = locateModelEntities('Hello Maria Lopez', [
    { text: 'Maria Lopez', type: 'PERSON' }, { text: 'Bob Invented', type: 'PERSON' }, { text: 'customer', type: 'PERSON' },
  ]);
  assert.equal(spans.length, 1);
  assert.equal(spans[0].text, 'Maria Lopez');
});

test('mask -> restore round trip and stable placeholders', () => {
  const vault = new Vault();
  const text = 'Maria Lopez (maria@lopez.dev) wrote again. Maria Lopez is upset.';
  const { sanitized } = mask(text, { vault, modelEntities: [{ text: 'Maria Lopez', type: 'PERSON' }] });
  assert.ok(!sanitized.includes('Maria'));
  assert.equal(sanitized.match(/\[\[PERSON_1\]\]/g).length, 2);
  assert.equal(leakCheck(sanitized, vault).length, 0);
  const back = restore('Dear [[PERSON_1]], we will email [EMAIL_1] today.', vault);
  assert.equal(back.text, 'Dear Maria Lopez, we will email maria@lopez.dev today.');
  assert.deepEqual(back.restored, ['PERSON_1', 'EMAIL_1']);
});

test('restore leaves unknown placeholders and reports them', () => {
  const r = restore('Hi [[PERSON_9]]', new Vault());
  assert.equal(r.text, 'Hi [[PERSON_9]]');
  assert.deepEqual(r.unknown, ['PERSON_9']);
});

test('restoreSegments marks restored values', () => {
  const vault = new Vault();
  mask('Call Ana Ruiz', { vault, modelEntities: [{ text: 'Ana Ruiz', type: 'PERSON' }] });
  const segs = restoreSegments('Thanks [[PERSON_1]]!', vault);
  assert.deepEqual(segs.map((s) => s.text), ['Thanks ', 'Ana Ruiz', '!']);
  assert.equal(segs[1].key, 'PERSON_1');
});

test('secrets typed into the instruction are masked too', () => {
  const vault = new Vault();
  mask('Contact Ana Ruiz', { vault, modelEntities: [{ text: 'Ana Ruiz', type: 'PERSON' }] });
  const out = maskWithVault('Tell Ana Ruiz the token is ghp_abcdefghijklmnopqrstuvwxyz0123456789', vault);
  assert.ok(!out.includes('Ana Ruiz'));
  assert.ok(!out.includes('ghp_'));
});

test('floor level escalates on secrets', () => {
  assert.equal(floorLevel([{ type: 'EMAIL' }]), 'INTERNAL');
  assert.equal(floorLevel([{ type: 'FINANCIAL' }]), 'CONFIDENTIAL');
  assert.equal(floorLevel([{ type: 'EMAIL' }, { type: 'SECRET' }]), 'SECRET');
});

test('routing policy', () => {
  assert.equal(decideRoute({ level: 'SECRET', deviceReady: true }).mode, 'ONLY_ON_DEVICE');
  assert.equal(decideRoute({ level: 'SECRET', deviceReady: false }).blocked, true);
  assert.equal(decideRoute({ level: 'CONFIDENTIAL', deviceReady: true, taskKey: 'reply' }).mode, 'PREFER_IN_CLOUD');
  assert.equal(decideRoute({ level: 'INTERNAL', deviceReady: true, taskKey: 'summarize', length: 300 }).mode, 'PREFER_ON_DEVICE');
  assert.equal(decideRoute({ level: 'INTERNAL', deviceReady: true, taskKey: 'summarize', length: 5000 }).mode, 'PREFER_IN_CLOUD');
  assert.equal(decideRoute({ level: 'CONFIDENTIAL', deviceReady: true, policy: { seal_threshold: 'CONFIDENTIAL' } }).mode, 'ONLY_ON_DEVICE');
  assert.equal(decideRoute({ level: 'PUBLIC', userMode: 'sealed', deviceReady: true }).sendRaw, true);
  assert.equal(decideRoute({ level: 'PUBLIC', userMode: 'cloud', deviceReady: false }).mode, 'PREFER_IN_CLOUD');
});

test('built-in samples: deterministic shield alone already blocks key values', () => {
  for (const s of SAMPLES) {
    const vault = new Vault();
    const { sanitized } = mask(s.text, { vault });
    for (const must of s.mustMask || []) assert.ok(!sanitized.includes(must), `${s.id}: ${must}`);
    assert.equal(leakCheck(sanitized, vault).length, 0);
  }
});
