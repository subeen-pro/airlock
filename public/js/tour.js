// Self-running demo tour with burned-in English captions.
// Open the app with ?tour, press "Start demo tour", and screen-record.
// Every run in the tour is a real Firebase AI Logic call.

const STEPS = [
  { say: 'People paste customer emails, logs and screenshots into AI chatbots every day. Airlock lets you use cloud AI without handing it your secrets.', wait: 6500 },
  { say: 'Gemini Nano runs inside Chrome, Gemini runs in the cloud, and Firebase AI Logic hybrid inference lets Airlock decide, per request, which one may see what.', spot: '.status', wait: 7500 },
  { sample: 'escalation', say: 'An angry customer email: a name, a street address, a phone number and a card number. The task is to draft a reply.', spot: '#input', wait: 6000 },
  { run: true, say: 'Gemini Nano scans it on this device and returns structured JSON…', spot: '#stages' },
  { say: 'Rules caught the card and the phone. Gemini Nano caught the names and the address. Each value became a placeholder.', spot: '#masked', wait: 7000 },
  { say: 'Classified CONFIDENTIAL. Drafting a reply is a heavier task, so the cloud model is preferred, and it only gets the masked text.', spot: '#verdict', wait: 7000 },
  { say: 'This is exactly what cloud Gemini received. Not one real value.', spot: '.cloud', wait: 6500 },
  { say: 'Back on the device, Airlock puts the real values back. A complete answer, and the cloud never saw the data.', spot: '.answer', wait: 7500 },
  { sample: 'incident', say: 'Next, a production log with an AWS key and a database password.', spot: '#input', wait: 5000 },
  { run: true, say: 'Scanning on device…', spot: '#stages' },
  { say: 'SECRET. The policy seals it, so the task runs only on device. The outer door stays shut.', spot: '.cloud', wait: 7000 },
  { shot: true, say: 'Screenshots work too. Multimodal Gemini Nano reads the image locally, and it is never uploaded.', spot: '#drop', wait: 6000 },
  { run: true, say: 'Reading the screenshot on device…', spot: '#stages' },
  { say: 'Every run prints an exposure receipt: where each step ran, what left the device, and proof that no real value did.', spot: '.receipt', wait: 7500 },
  { say: 'App Check protects the API, and Remote Config lets an organization tighten the policy without a redeploy. Airlock: cloud intelligence, local secrets.', wait: 8000 },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function setupTour(api) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn ghost';
  btn.textContent = 'Start demo tour';
  document.querySelector('.top').append(btn);

  const bar = document.createElement('div');
  bar.className = 'caption';
  bar.setAttribute('role', 'status');
  bar.hidden = true;
  document.body.append(bar);

  let stopped = false;
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') stopped = true; });

  function spot(sel) {
    document.querySelectorAll('.spot').forEach((el) => el.classList.remove('spot'));
    if (!sel) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const el = document.querySelector(sel);
    if (!el) return;
    el.classList.add('spot');
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  btn.addEventListener('click', async () => {
    stopped = false;
    btn.hidden = true;
    document.body.classList.add('touring');
    window.scrollTo({ top: 0 });
    await sleep(800);
    for (const step of STEPS) {
      if (stopped) break;
      if (step.sample) api.loadSample(step.sample);
      if (step.shot) await api.loadSampleShot();
      bar.textContent = step.say;
      bar.hidden = false;
      spot(step.spot);
      if (step.run) {
        const ok = await api.run();
        if (!ok) { bar.textContent = 'This run did not finish. The reason is shown under Answer.'; spot('.answer'); break; }
        await sleep(800);
      } else {
        await sleep(step.wait || 5000);
      }
    }
    spot(null);
    await sleep(stopped ? 0 : 1500);
    bar.hidden = true;
    btn.hidden = false;
    document.body.classList.remove('touring');
  });
}
