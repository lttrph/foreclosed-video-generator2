import fs from 'node:fs/promises';
import path from 'node:path';
import { buildCapCutScriptPackage } from './capcutScript.js';
import { sendDiscordScriptReadyAlert } from '../utils/discordNotifier.js';
import {
  DEFAULT_STUDIO_SETTINGS,
  type PropertyListing,
  type StudioSettings,
} from '../scraper/types.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const CURRENT_BATCH_PATH = path.join(DATA_DIR, 'current_batch.json');
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');
const CAPCUT_SCRIPT_PATH = path.join(DATA_DIR, 'capcut_script.txt');
const CAPCUT_SRT_PATH = path.join(DATA_DIR, 'capcut_script.srt');
const CAPCUT_SEGMENTS_PATH = path.join(DATA_DIR, 'capcut_segments.json');

async function run(): Promise<void> {
  const listingsRaw = await fs.readFile(CURRENT_BATCH_PATH, 'utf-8');
  const listings = JSON.parse(listingsRaw) as PropertyListing[];

  let settings: StudioSettings = { ...DEFAULT_STUDIO_SETTINGS };
  try {
    const settingsRaw = await fs.readFile(SETTINGS_PATH, 'utf-8');
    settings = {
      ...DEFAULT_STUDIO_SETTINGS,
      ...(JSON.parse(settingsRaw) as Partial<StudioSettings>),
    };
  } catch {
    // use defaults
  }

  const pkg = buildCapCutScriptPackage(listings, settings);

  // Save both chunked .txt and CapCut-importable .srt (every cue strictly <=480 chars).
  await fs.writeFile(CAPCUT_SCRIPT_PATH, `${pkg.chunkedPlainText}\n`, 'utf-8');
  await fs.writeFile(CAPCUT_SRT_PATH, `${pkg.srtText}\n`, 'utf-8');
  await fs.writeFile(
    CAPCUT_SEGMENTS_PATH,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        totalWords: pkg.totalWords,
        estimatedMinutes: pkg.estimatedMinutes,
        maxChunkChars: pkg.maxChunkChars,
        chunkCount: pkg.chunks.length,
        segments: pkg.segments,
      },
      null,
      2,
    ),
    'utf-8',
  );

  const longest = Math.max(...pkg.chunks.map((c) => c.charCount), 0);
  console.log(
    `[CapCutScript] Wrote ${pkg.chunks.length} CapCut-safe cues (max ${longest}/500 chars) to data/capcut_script.srt and data/capcut_script.txt (${pkg.totalWords} words, ~${pkg.estimatedMinutes} mins).`,
  );

  const discordWebhook = process.env.DISCORD_WEBHOOK_URL?.trim();
  if (discordWebhook) {
    const repo = process.env.GITHUB_REPOSITORY || process.env.GH_REPO || '';
    const branch = process.env.GH_REF || 'main';
    await sendDiscordScriptReadyAlert({
      webhookUrl: discordWebhook,
      listings,
      totalWords: pkg.totalWords,
      estimatedMinutes: pkg.estimatedMinutes,
      chunkCount: pkg.chunks.length,
      srtUrl: repo
        ? `https://github.com/${repo}/blob/${branch}/data/capcut_script.srt`
        : undefined,
      scriptUrl: repo
        ? `https://github.com/${repo}/blob/${branch}/data/capcut_script.txt`
        : undefined,
      uploadInboxUrl: repo
        ? `https://github.com/${repo}/upload/${branch}/audio-inbox`
        : undefined,
      settings,
    });
    console.log('[CapCutScript] Sent Discord Stage 1 script-ready alert.');
  } else {
    console.log('[CapCutScript] DISCORD_WEBHOOK_URL not set; skipping Discord alert.');
  }
}

run().catch((err) => {
  console.error('[CapCutScript] Fatal error:', err);
  process.exit(1);
});
