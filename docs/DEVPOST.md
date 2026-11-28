# Devpost submission text

**Project name:** Airlock

**Tagline (≤ 200 chars):** Use cloud AI without handing it your secrets. Gemini Nano masks sensitive data on your device, decides where each task may run, and restores the real values locally.

**Platform:** Web / Chrome

**Built with:** firebase-ai-logic, gemini-nano, gemini, chrome-prompt-api, firebase-app-check, firebase-remote-config, firebase-hosting, javascript, html, css

---

## Inspiration

Every week someone pastes a customer complaint, a production log or a performance review into a chatbot to "just get a quick draft". Banning AI at work doesn't stop it. It moves it to personal accounts. Most AI data-loss tools make it worse by sending your text to yet another cloud service to be checked.

I work in information security, and the question I kept asking was: what if the check happened where the data already lives, on the user's own machine, before anything leaves? With Gemini Nano in Chrome and Firebase AI Logic hybrid inference, that's finally possible in a plain web page.

## What it does

Airlock is a privacy airlock between you and cloud AI. Paste text or drop a screenshot, pick a task (draft a reply, summarize, explain & fix, rewrite, or your own), and press **Send through Airlock**.

1. **Scan**: Gemini Nano reads the input on device and returns structured JSON: every sensitive value and an overall sensitivity (PUBLIC, INTERNAL, CONFIDENTIAL or SECRET). Deterministic rules run alongside it for keys, tokens, cards and connection strings.
2. **Mask**: real values become stable placeholders such as `[[PERSON_1]]` or `[[SECRET_2]]`. They are held in an in-memory vault that never leaves the tab.
3. **Route**: the AI decides where the AI runs. SECRET content is sealed to the device. Light tasks prefer Gemini Nano, and heavier ones prefer cloud Gemini, which only ever receives the masked text.
4. **Generate**: Firebase AI Logic runs the task with the chosen hybrid mode and reports whether it actually ran `ON_DEVICE` or `IN_CLOUD`.
5. **Restore**: placeholders in the answer are swapped back for the real values on the device. You get a complete, personal answer, and the cloud never saw the data.

Every run prints an **exposure receipt**: what was scanned and by whom, how many values were masked, which inference mode was chosen and where it actually ran, the exact payload that left the device, and a verification that 0 of N real values were in it.

Screenshots are read by multimodal Gemini Nano and never uploaded. Offline, cloud-preferred tasks fall back to the device automatically. Organizations can tighten the policy (for example, seal everything CONFIDENTIAL and above) through Remote Config without shipping a new build.

## How I built it

- **Firebase AI Logic hybrid inference** (`firebase/ai`, JS SDK 13.4.0), used deliberately in three modes:
  - `ONLY_ON_DEVICE` for the scanner, with `onDeviceParams.promptOptions.responseConstraint` and a `Schema` for structured JSON. The scanner sees raw data, so it must never fall back to the cloud. A separate multimodal configuration (`expectedInputs` with `image`) reads screenshots.
  - `PREFER_ON_DEVICE` for light tasks and `PREFER_IN_CLOUD` for heavy ones, with `inCloudParams` for the cloud model and generation config.
  - `ONLY_ON_DEVICE` again for SECRET content, where Nano gets the real text because nothing leaves.
  - `initializeDeviceModel()` with a progress callback for the one-time Gemini Nano download, `generateContentStream` for streaming, and `response.inferenceSource` to report honestly where each answer came from.
- **App Check** protects the Gemini API, with reCAPTCHA or a registered debug token.
- **Remote Config** carries the organization's policy: `seal_threshold`, `heavy_chars`, `cloud_model`, `allow_lite_shield`, `policy_name`.
- **Firebase Hosting** serves a dependency-free static app: ES modules and an import map, no build step.
- A pure, unit-tested shield module (`shield.js`) handles detectors, the vault, masking, restoring, leak checks and the routing policy.

## Challenges

- **Trusting a small model with security work.** Nano can miss things or invent them. Airlock layers deterministic rules under it, discards any reported entity that doesn't literally occur in the input, and runs a leak check on the final payload, including the instruction the user typed, before anything is sent.
- **Keeping placeholders intact through the cloud model.** The prompt asks the model to treat placeholders as real values. The restorer also accepts single-bracket variants and leaves unknown keys visible instead of guessing.
- **Deciding what "hybrid" should mean for privacy.** The default hybrid story is availability. Here the most important design choice was where *not* to fall back: the scanner and SECRET tasks never go to the cloud, even when that means refusing.

## Accomplishments

- A cloud-quality answer with the customer's real name, order and card in it, produced by a cloud model that never saw any of them.
- An exposure receipt that makes an invisible data flow visible to non-technical users.
- Screenshots handled without uploading a single pixel.

## What I learned

On-device models are most valuable when they act as a judge before the cloud call, not only as a cheaper replacement for it. Structured output on device makes a small model reliable enough to drive real routing decisions.

## What's next

- A Chrome extension that sits in front of any chatbot's text box.
- Admin-defined custom detectors (project codenames, customer lists) delivered by Remote Config.
- Android with Gemini Nano and iOS with Apple Foundation Models through Firebase AI Logic, so the same policy follows people across devices.

## Notes for judges

- Live demo: `https://subeen-pro.github.io/airlock/` (desktop Chrome: press **Prepare on-device model** once to download Gemini Nano; other browsers still work with the rule-based shield and masked cloud inference).
- Guided tour with captions: open `https://subeen-pro.github.io/airlock/?tour` and press **Start demo tour**.
- Manual tour: click **Angry customer email**, then **Send through Airlock** (routed to the cloud, masked, restored). Then try **Production error log** (sealed on device) and the **Team chat screenshot** (read on device). DevTools > Network > Offline shows the cloud-to-device fallback.
- All demo data is fictional. This project was built from scratch during the submission period.
