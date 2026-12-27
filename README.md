# Automated Philippine Foreclosed Property Video Generator (100% Free Stack)

A zero-cost automated TypeScript pipeline and studio dashboard that scrapes newly listed foreclosed residential properties from **Pag-IBIG Fund (Acquired Assets)**, **BDO Unibank**, **BPI Buena Mano**, and **Security Bank**, deduplicates them against `data/seen_ids.json`, generates warm **Taglish** narration with **free `edge-tts` (`fil-PH-BlessicaNeural`)**, synthesizes **100% original copyright-free ambient music**, renders an 8–10 minute **1280x720 / 24fps** Remotion video with an **offline animated Philippines zoom map**, publishes a free downloadable MP4 link via **GitHub Releases**, and sends an alert to **Discord** so you can manually upload and monetize on **YouTube** and **Facebook**.

## Zero-Cost Stack

| Component | Tool | Cost |
| --- | --- | --- |
| Web Scraping | Playwright + `pdf-parse` | Free |
| Narration Scripts | Built-in Taglish template (optional free-tier `GEMINI_API_KEY`) | Free |
| Voiceover Audio | Microsoft `edge-tts` (`fil-PH-BlessicaNeural` / `fil-PH-AngeloNeural`, `-4%` natural pacing + pronunciation normalizer) | Free |
| Background Music | Procedural FFmpeg sine-pad synth (`src/content/ambientGenerator.ts`) | Free & 100% Original |
| Visual Slides | Offline animated Philippines zoom map & original graphic cards (`visualMode: "safe-cards"`) | Free & Copyright-Safe |
| Video Rendering | Remotion 720p / 24fps on GitHub Actions (`ubuntu-latest`) | Free |
| Video Hosting & Link | GitHub Releases (or optional free 15GB Google Drive) | Free |
| Alerts | Discord Webhook | Free |

## 2-Stage Human-Voice Workflow (Recommended — CapCut + Whisper)

1. **Stage 1 — Weekly Scrape & Script (`auto-generate-video.yml`)**: Runs every **Monday at 08:00 AM PHT** (or manually). Scrapes up to 30 fresh properties, writes **`data/capcut_script.srt`** (auto-split into **<500-char cues** for CapCut **Import file**) plus backup `data/capcut_script.txt`, and notifies **Discord**.
2. **Your Step**: Download **`data/capcut_script.srt`** (or click **Download .srt (CapCut)** in **Video Studio**), click **Import file** in **CapCut** so every `<500` char chunk auto-splits on the timeline, generate your voice, export **1 single MP3**, and drop it into **`audio-inbox/`** on GitHub.
3. **Stage 2 — Auto-Sync & Render (`render-capcut-video.yml`)**: Triggers automatically when your MP3 lands in `audio-inbox/`. Runs free **`faster-whisper`** (with FFmpeg `silencedetect` and word-count fallbacks) to align every zooming Philippines map slide to your exact voice timing, synthesizes original ambient music, renders **720p / 24fps**, publishes a free **GitHub Release** MP4, and sends the download link to **Discord**.

## Copyright & Monetization Safety (YouTube & Facebook)

1. **Zero Content ID Music Claims**: Background audio is mathematically synthesized from sine waves inside `src/content/ambientGenerator.ts` during each run—no third-party tracks, loops, or stock samples.
2. **Zero Third-Party Photo Copyright Risks**: By default, `visualMode` is set to **`safe-cards`**, rendering original dark-slate architectural infographic cards with minimum bid vs. market estimate charts, price/sqm breakdowns, and occupancy badges instead of scraping copyrighted bank/Pag-IBIG photos. Only switch to `downloaded-photos` if you hold explicit permission to republish listing photography.
3. **Avoiding "Reused Content" Flags**: Before uploading manually to YouTube or Facebook, copy the ready-made timestamped chapters and description from the **Video Studio → YouTube & Facebook Upload Kit** and consider adding a short original voice intro or market commentary note.

## Required GitHub Repository Secrets

Go to **Settings → Secrets and variables → Actions** and add:

- `DISCORD_WEBHOOK_URL` *(required for Discord alerts)*: Create a webhook in your Discord server under **Channel Settings → Integrations → Webhooks → New Webhook**.
- `GEMINI_API_KEY` *(optional, free tier)*: Upgrades narration scripts from the deterministic template to AI-written investor pitches.
- `GDRIVE_FOLDER_ID` & `GOOGLE_SERVICE_ACCOUNT_JSON` *(optional)*: Only needed if you switch `upload_target` from `github-release` to `gdrive`.

Note: GitHub Actions automatically provides `GITHUB_TOKEN` to publish the MP4 to a free **GitHub Release** and send its direct download URL to Discord. The MP4 is never committed to Git history.

## Local CLI Commands

```bash
# Start the dashboard & live video preview studio
npm run dev

# Optional: install headless scraping & rendering packages for local CLI runs
npm install --no-save playwright pdf-parse remotion @remotion/cli @remotion/renderer music-metadata googleapis
npx playwright install chromium

# Execute the 100% free pipeline locally
npm run scrape
npm run generate-scripts
npm run generate-audio
npm run generate-ambient
npm run render-video
npm run upload
npm run notify-discord
```
