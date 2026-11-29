# Airlock

**Use cloud AI without handing it your secrets.**

Airlock sits between you and a cloud LLM. Gemini Nano, running inside Chrome, finds the sensitive values in whatever you paste (names, emails, card numbers, API keys, connection strings, internal IPs). It swaps them for placeholders and decides, based on how sensitive the content is, whether the task may run in the cloud at all. When the answer comes back, Airlock puts the real values back on your device. The cloud model does the heavy lifting but never sees the real data.

Built for **#BuildHybridAI 2026**, Web/Chrome platform, with Firebase AI Logic hybrid inference.

## Why

People paste customer emails, production logs and HR notes into chatbots every day. Blocking AI doesn't work, and most "AI DLP" tools send your text to *another* cloud to check it. Airlock does the checking where the data already is: on the user's own machine, with an on-device model.

## How it uses Firebase AI Logic hybrid inference

Airlock uses the hybrid SDK as a **privacy router**, not only as a fallback:

| Stage | Inference mode | Why |
|---|---|---|
| Scan text / screenshot | `ONLY_ON_DEVICE` + structured output (`responseConstraint`) | The scanner sees raw data, so it must never fall back to the cloud. Screenshots are read by multimodal Gemini Nano and never uploaded. |
| Task, content classified `SECRET` (policy threshold) | `ONLY_ON_DEVICE` | Credentials and keys never leave. Gemini Nano gets the real text. |
| Light task (summarize, rewrite) | `PREFER_ON_DEVICE` | Free, private and fast on device; masked text goes to the cloud only if Nano is unavailable. |
| Heavy task (reply drafting, debugging, long input) | `PREFER_IN_CLOUD` | Better quality from cloud Gemini, which only receives masked text. Offline, the SDK falls back to Gemini Nano. |

Every run reads `response.inferenceSource` (`ON_DEVICE` / `IN_CLOUD`) and prints an **exposure receipt**: where each stage ran, the exact payload that left the device, and a check that 0 of N real values were in it.

Firebase products used:

- **Firebase AI Logic** (`firebase/ai`): `getGenerativeModel` with all three hybrid modes, `initializeDeviceModel` with download progress, `Schema` structured output on device and in cloud, multimodal on-device input, streaming.
- **App Check**: required by AI Logic. Supports reCAPTCHA Enterprise, reCAPTCHA v3 or a registered debug token.
- **Remote Config**: an organization policy without redeploying. `seal_threshold` (which sensitivity must stay on device), `heavy_chars`, `cloud_model`, `allow_lite_shield`, `policy_name`.

## Defense in depth

1. **Deterministic rules** (`public/js/shield.js`) catch structured secrets: AWS/Google/GitHub/Slack/Stripe/LLM keys, JWTs, private keys, connection strings, `password=` assignments, emails, phones, Luhn-valid cards, IBANs, SSNs, Korean resident numbers and IPs.
2. **Gemini Nano** catches what rules can't: people's names, street addresses, customer IDs, organization names.
3. **Model entities are verified**: anything Nano reports that doesn't literally appear in the input is discarded, so a hallucination can't inject text into the payload.
4. **Leak check before sending**: if any real value survives masking (including in the instruction you typed), the request is stopped.
5. **Device-only calls skip the network entirely.** `ONLY_ON_DEVICE` models run on a second Firebase app instance without App Check, because they never reach Google's servers. Every model that can reach the cloud uses the App Check protected instance (reCAPTCHA Enterprise).
6. **The vault lives only in memory** and is cleared when the tab reloads. Nothing is written to storage or a database.
7. **Graceful reach**: in browsers without Gemini Nano, text runs with the rule-based shield and masked cloud inference (an admin can turn this off with `allow_lite_shield=false`). Screenshots and `SECRET` content are refused rather than uploaded.

## Live demo

- GitHub Pages (deployed by `.github/workflows/pages.yml` on every push): https://subeen-pro.github.io/airlock/
- Guided tour with captions: add `?tour` to the URL.

The Firebase project `airlock-hybrid-84817` is already configured in `public/js/config.js`, with App Check enforced through reCAPTCHA Enterprise. No secrets are committed: the web config and reCAPTCHA site key are public identifiers.

## Run it

Requirements: Node 18+, desktop Chrome 139+.

```bash
npm run setup     # sign in, create or pick a Firebase project, register the web app,
                  # write public/js/config.js, deploy Remote Config + Hosting
```

The script pauses once so you can click **AI Logic > Get started > Gemini Developer API** in the Firebase console (there is no CLI for that step yet).

Then App Check, once:

```bash
npm run serve                     # http://localhost:5050
```

Airlock shows its App Check debug token at the top of the page. Register it under **App Check > Apps > Manage debug tokens**, then:

```bash
npm run token -- <debug-token>    # lets the hosted site use it too, and redeploys
```

For production, put a reCAPTCHA Enterprise or v3 site key in `config.js` instead of a debug token.

Gemini Nano: enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, restart Chrome, and press **Prepare on-device model** once (the download can take several minutes).

<details><summary>Manual setup instead of the script</summary>

1. Create a Firebase project, then **AI Services > AI Logic > Get started > Gemini Developer API**.
2. Register a Web app and paste its config into `public/js/config.js`. Put the project ID in `.firebaserc`.
3. `npx firebase-tools deploy --only hosting,remoteconfig`
</details>

Tests for masking, restoring and routing: `npm test`.

### Demo tour

Open the app with `?tour` (for example `https://subeen-pro.github.io/airlock/?tour`) and press **Start demo tour**. Airlock runs the three demos with real Firebase AI Logic calls and shows English captions on screen. Screen-record it to get the submission video.

## Try it

- **Angry customer email → Draft a reply**: classified CONFIDENTIAL, so the task is routed `PREFER_IN_CLOUD`. The cloud receives `[[PERSON_1]]`, `[[FINANCIAL_1]]`, …; the reply comes back with Maria's real name, order and card restored on your device.
- **Production error log → Explain & fix**: the AWS key and DSN make it SECRET, so it runs `ONLY_ON_DEVICE`. The outer door stays shut.
- **Team chat screenshot**: read by multimodal Gemini Nano. The image is never uploaded.
- Turn on DevTools > Network > **Offline** and run the customer email again. `PREFER_IN_CLOUD` falls back to Gemini Nano.

## Project layout

```
public/
  index.html        UI and import map (Firebase JS SDK 13.4.0 from gstatic)
  styles.css
  js/app.js         pipeline: scan → mask → route → generate → restore, receipts
  js/firebase.js    App Check, Remote Config, Firebase AI Logic hybrid models
  js/shield.js      detectors, vault, masking, restoring, leak check, routing policy
  js/tour.js        self-running demo with on-screen captions (?tour)
  js/samples.js     fictional demo inputs
  samples/          fictional demo screenshot
tests/              node:test unit tests
scripts/            setup.mjs (one-command setup), set-token.mjs
remoteconfig.template.json   default organization policy
```

All demo data is fictional. The AWS key is the documented `AKIAIOSFODNN7EXAMPLE`.

## License

Apache License 2.0. See [LICENSE](LICENSE).
