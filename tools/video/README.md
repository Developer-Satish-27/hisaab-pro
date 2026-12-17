# HisaabPro Hindi Video Pipeline (`/tools/video`)

This folder generates the **4–6 minute Hindi voiceover walkthrough** (`public/media/hisaabpro-aasaan-guide-hi.mp4`) without publishing scripts to the web bundle.

## What is already prepared

- `script.hi.json` — 7 scenes (Intro, Sales, Purchase, Receipt/Payment, Stock/Service, Bank Statement, Backup) totaling ~5m 25s.
- `subtitles.hi.vtt` & `public/media/hisaabpro-aasaan-guide-hi.vtt` — aligned Hindi WebVTT captions.
- `record-demo.mjs` — Playwright mobile (`360x780`) screen capture + manual screenshots (`public/manual/step-*.png`) + poster (`public/media/guide-poster.png`).
- `build-video.mjs` — Synthesizes Hindi voice via `edge-tts` (`hi-IN-SwaraNeural`, overridable via `HISAAB_TTS_VOICE`) and muxes H.264 720p `< 25 MB` MP4 with `ffmpeg`.

## Build the full voiced MP4 locally

1. Install Python + `edge-tts` (`pip install edge-tts`) and `ffmpeg` in PATH.
2. Start preview (`npm run preview`) and run:
   ```bash
   node tools/video/record-demo.mjs
   node tools/video/build-video.mjs
   ```
3. Alternative TTS (if `edge-tts` is blocked on your network): generate per-scene `.mp3` files from `script.hi.json` via Azure Speech Studio (`hi-IN-SwaraNeural` / `hi-IN-MadhurNeural`), Google Cloud TTS, Narakeet, or ElevenLabs using environment variables (never commit API keys), save them into `tools/video/out/<scene.id>.mp3`, and run `ffmpeg` to mux with `tools/video/out/screen-recording.webm`.
