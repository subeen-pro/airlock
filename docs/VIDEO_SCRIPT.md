# Demo video script (target 2:40, hard limit 3:00)

## Easiest way: record the built-in tour

1. Open `https://subeen-pro.github.io/airlock/?tour` in desktop Chrome (window about 1440×900). Make sure the chip says **Gemini Nano ready**, and do one normal run first so App Check and the model are warm.
2. Start the screen recorder, then press **Start demo tour**. The captions are burned into the screen, so you don't need a voice-over or a subtitle file. That satisfies the English requirement.
3. The tour takes about 2 to 2.5 minutes. Stop recording when the button comes back. Press Esc to cancel a tour.
4. Optional: after the tour, switch DevTools > Network to **Offline**, run the customer email again, and show the Generate stage saying "On device". Keep the total under 3:00.

## Manual version


Record in desktop Chrome at 1440×900 or larger, browser zoom 100–110%.
Before recording: Gemini Nano already downloaded (status chip says "Gemini Nano ready"), one test run done so App Check is warm.
Narrate in English, or record silently and add English subtitles using the lines below.

| Time | On screen | Narration |
|---|---|---|
| 0:00–0:15 | Airlock home screen. Slowly hover over the three zones: This device, Airlock, Cloud. | "Every day people paste customer emails and production logs into AI chatbots. Airlock lets you keep using cloud AI without handing it your secrets." |
| 0:15–0:30 | Point at the status chips. | "It's a web app built on Firebase AI Logic hybrid inference. Gemini Nano runs right here in Chrome, Gemini runs in the cloud, and Airlock decides which one is allowed to see what." |
| 0:30–1:15 | Click **Angry customer email**, keep **Draft a reply**, press **Send through Airlock**. Let the five stages light up. Hover the masked text, then the Cloud panel, then the green "Verified" box. | "This email has a customer's name, address, phone and card number. First, Gemini Nano scans it on the device and returns structured JSON. Rules catch the card and phone, and Nano catches the names and the address. Everything is replaced with placeholders. Nano rates it confidential. Drafting a reply is a heavier task, so Airlock picks prefer-in-cloud. And this is exactly what the cloud received: no name, no card. Zero of seven real values." |
| 1:15–1:35 | Scroll to **Answer**. Hover an underlined value. Toggle "Show what the model wrote" on and off. | "The cloud wrote its reply using placeholders. Airlock restores the real values locally. You get a complete, personal answer, and the cloud never saw the data." |
| 1:35–2:00 | Click **Production error log**, then **Send**. Show the SECRET badge, "Device only", and the striped "Outer door shut" panel. | "This log contains an AWS key and a database password. Nano classifies it as secret, so the policy seals it: the hybrid SDK runs in only-on-device mode, and nothing leaves the machine." |
| 2:00–2:20 | Screenshot tab, then **Team chat screenshot**, then **Send**. Point at "Screenshot, read on device" in the receipt. | "Screenshots work too. Multimodal Gemini Nano reads the image on the device. The image is never uploaded." |
| 2:20–2:35 | DevTools > Network > Offline. Run the customer email again. The Generate stage says "On device". | "Go offline and the same cloud-preferred task falls back to Gemini Nano automatically. That's hybrid inference doing its job." |
| 2:35–2:50 | Exposure receipt and session counters. Briefly show `firebase.js` with `InferenceMode.ONLY_ON_DEVICE` / `PREFER_IN_CLOUD`. | "Every run prints an exposure receipt. App Check protects the API, and Remote Config lets an organization tighten the policy without a redeploy. Airlock: cloud intelligence, local secrets." |

## Subtitle file

Upload `airlock-en.srt` (below) to YouTube under Subtitles if you record without voice.

```
1
00:00:00,000 --> 00:00:07,000
Every day people paste customer emails and production logs into AI chatbots.

2
00:00:07,000 --> 00:00:15,000
Airlock lets you keep using cloud AI without handing it your secrets.

3
00:00:15,000 --> 00:00:30,000
It's built on Firebase AI Logic hybrid inference: Gemini Nano in Chrome, Gemini in the cloud, and Airlock decides who sees what.

4
00:00:30,000 --> 00:00:45,000
Gemini Nano scans the email on the device and returns structured JSON. Rules and Nano together find every sensitive value.

5
00:00:45,000 --> 00:01:00,000
Each value becomes a placeholder. Nano rates it confidential, so a heavy task like drafting a reply is sent to the cloud, masked.

6
00:01:00,000 --> 00:01:15,000
This is exactly what the cloud received. Zero of seven real values.

7
00:01:15,000 --> 00:01:35,000
Airlock restores the real values locally. A complete answer, and the cloud never saw the data.

8
00:01:35,000 --> 00:02:00,000
This log has an AWS key and a password. It's secret, so the task runs only on the device. Nothing leaves.

9
00:02:00,000 --> 00:02:20,000
Screenshots are read by multimodal Gemini Nano on the device and never uploaded.

10
00:02:20,000 --> 00:02:35,000
Offline, cloud-preferred tasks fall back to Gemini Nano automatically.

11
00:02:35,000 --> 00:02:50,000
Exposure receipts, App Check and Remote Config policy. Airlock: cloud intelligence, local secrets.
```
