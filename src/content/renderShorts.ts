import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { slugify } from '../remotion/theme.js';
import {
  DEFAULT_STUDIO_SETTINGS,
  type PropertyListing,
  type ReelPlan,
  type StudioSettings,
} from '../scraper/types.js';
import type { VoiceoverManifest } from './geminiTts.js';

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const DATA_DIR = path.resolve(ROOT, 'data');
const CURRENT_BATCH_PATH = path.join(DATA_DIR, 'current_batch.json');
const WEEKLY_REELS_PATH = path.join(DATA_DIR, 'weekly_reels.json');
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');
const MANIFEST_PATH = path.join(DATA_DIR, 'voiceover_manifest.json');
const OUT_DIR = path.resolve(ROOT, 'out');
const SHORTS_DIR = path.join(OUT_DIR, 'shorts');
const REELS_DIR = path.join(OUT_DIR, 'reels');
const SHORTS_ZIP_PATH = path.join(OUT_DIR, 'foreclosed-shorts-pack.zip');
const REELS_ZIP_PATH = path.join(OUT_DIR, 'bili-o-pass-weekly-reels.zip');
const REMOTION_ENTRY = path.resolve(ROOT, 'src', 'remotion', 'index.ts');

async function loadRemotionHelpers() {
  const bundlerSpec = '@remotion/bundler';
  const rendererSpec = '@remotion/renderer';
  const { bundle } = (await import(bundlerSpec)) as {
    bundle: (opts: { entryPoint: string }) => Promise<string>;
  };
  const { renderMedia, selectComposition } = (await import(rendererSpec)) as {
    selectComposition: (opts: {
      serveUrl: string;
      id: string;
      inputProps: Record<string, unknown>;
    }) => Promise<unknown>;
    renderMedia: (opts: {
      composition: unknown;
      serveUrl: string;
      codec: string;
      outputLocation: string;
      inputProps: Record<string, unknown>;
      concurrency: number;
    }) => Promise<void>;
  };
  return { bundle, renderMedia, selectComposition };
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function renderWeeklyReels(): Promise<void> {
  await fs.mkdir(REELS_DIR, { recursive: true });

  const [batchRaw, reelsRaw] = await Promise.all([
    fs.readFile(CURRENT_BATCH_PATH, 'utf-8'),
    fs.readFile(WEEKLY_REELS_PATH, 'utf-8'),
  ]);
  const listings = JSON.parse(batchRaw) as PropertyListing[];
  const reels = JSON.parse(reelsRaw) as ReelPlan[];

  if (reels.length === 0) {
    console.log('[Reels] 0 real-photo Reels queued. Skipping render cleanly (Excel master list is still ready).');
    return;
  }

  let settings: StudioSettings = { ...DEFAULT_STUDIO_SETTINGS };
  try {
    const sRaw = await fs.readFile(SETTINGS_PATH, 'utf-8');
    settings = { ...DEFAULT_STUDIO_SETTINGS, ...(JSON.parse(sRaw) as Partial<StudioSettings>) };
  } catch {
    // default
  }

  let manifest: VoiceoverManifest | null = null;
  try {
    const mRaw = await fs.readFile(MANIFEST_PATH, 'utf-8');
    manifest = JSON.parse(mRaw) as VoiceoverManifest;
  } catch {
    manifest = null;
  }

  const includeAmbient = await fileExists(path.resolve(ROOT, 'public', 'audio', 'ambient-tension.mp3'));
  const includeSfx = await fileExists(path.resolve(ROOT, 'public', 'audio', 'sfx-slam.wav'));

  const { bundle, renderMedia, selectComposition } = await loadRemotionHelpers();
  console.log(`[Reels] Bundling Remotion project once for ${reels.length} evergreen REAL-PHOTO Reels (720x1280 @ 24fps)...`);
  const bundleLocation = await bundle({ entryPoint: REMOTION_ENTRY });

  const concurrency = Number.parseInt(process.env.REMOTION_CONCURRENCY || '2', 10);
  const renderedFiles: string[] = [];

  for (let i = 0; i < reels.length; i += 1) {
    const reel = reels[i];
    const citySlug = slugify(reel.listing.location.city);
    const outName = `case-${String(i + 1).padStart(2, '0')}-${citySlug}.mp4`;
    const outPath = path.join(REELS_DIR, outName);

    const matchedClip = manifest?.clips?.[reel.id];
    const resolvedReel: ReelPlan = {
      ...reel,
      audioPath: matchedClip?.audioPath ?? reel.audioPath,
      durationInFrames: matchedClip?.durationInFrames ?? reel.durationInFrames ?? 1680,
    };

    const inputProps: Record<string, unknown> = {
      reel: resolvedReel,
      allListings: listings,
      settings,
      audioPath: resolvedReel.audioPath ?? null,
      includeAmbient,
      includeSfx,
    };

    console.log(`[Reels] (${i + 1}/${reels.length}) Rendering ${outName}`);
    const composition = await selectComposition({
      serveUrl: bundleLocation,
      id: 'CaseFileReel',
      inputProps,
    });

    await renderMedia({
      composition,
      serveUrl: bundleLocation,
      codec: 'h264',
      outputLocation: outPath,
      inputProps,
      concurrency,
    });

    renderedFiles.push(outPath);
  }

  try {
    await fs.rm(REELS_ZIP_PATH, { force: true });
    await execFileAsync('zip', ['-j', REELS_ZIP_PATH, ...renderedFiles]);
    console.log(`[Reels] Packaged ${renderedFiles.length} daily Reels -> ${REELS_ZIP_PATH}`);
  } catch (err) {
    console.warn(`[Reels] Could not create zip archive (${(err as Error).message}); MP4s are ready in out/reels/.`);
  }

  console.log(`[Reels] Completed all ${renderedFiles.length} weekly BILI O PASS Reels!`);
}

async function renderAllShorts(): Promise<void> {
  await fs.mkdir(SHORTS_DIR, { recursive: true });

  const batchRaw = await fs.readFile(CURRENT_BATCH_PATH, 'utf-8');
  const listings = JSON.parse(batchRaw) as PropertyListing[];

  let settings: StudioSettings = { ...DEFAULT_STUDIO_SETTINGS };
  try {
    const sRaw = await fs.readFile(SETTINGS_PATH, 'utf-8');
    settings = { ...DEFAULT_STUDIO_SETTINGS, ...(JSON.parse(sRaw) as Partial<StudioSettings>) };
  } catch {
    // default
  }

  let manifest: VoiceoverManifest | null = null;
  try {
    const mRaw = await fs.readFile(MANIFEST_PATH, 'utf-8');
    manifest = JSON.parse(mRaw) as VoiceoverManifest;
  } catch {
    manifest = null;
  }

  const limitEnv = Number.parseInt(process.env.SHORTS_LIMIT || '0', 10);
  const targets = limitEnv > 0 ? listings.slice(0, limitEnv) : listings;

  const shortCtaClip = manifest?.clips?.['short-cta'];
  const shortCtaAudioPath = shortCtaClip?.audioPath ?? null;
  const shortCtaFrames = shortCtaClip?.durationInFrames ?? 78;

  const { bundle, renderMedia, selectComposition } = await loadRemotionHelpers();

  console.log(`[Shorts] Bundling Remotion project once for ${targets.length} vertical 9:16 Shorts...`);
  const bundleLocation = await bundle({
    entryPoint: REMOTION_ENTRY,
  });

  const concurrency = Number.parseInt(process.env.REMOTION_CONCURRENCY || '2', 10);
  const renderedFiles: string[] = [];

  for (let i = 0; i < targets.length; i += 1) {
    const listing = targets[i];
    const safeSlug = `${String(i + 1).padStart(2, '0')}-${slugify(listing.location.city)}-${slugify(listing.location.province)}`;
    const outPath = path.join(SHORTS_DIR, `${safeSlug}.mp4`);

    const clipKey = listing.id.replace(/[^a-zA-Z0-9_-]/g, '');
    const matchedClip = manifest?.clips?.[clipKey];
    const resolvedListing: PropertyListing = {
      ...listing,
      audioPath: matchedClip?.audioPath ?? listing.audioPath,
      durationInFrames: matchedClip?.durationInFrames ?? listing.durationInFrames,
    };

    const inputProps = {
      listing: resolvedListing,
      allListings: listings,
      index: i,
      total: listings.length,
      settings,
      shortCtaAudioPath,
      shortCtaFrames,
    };

    console.log(`[Shorts] (${i + 1}/${targets.length}) Rendering ${safeSlug}.mp4 (720x1280 @ 24fps)`);
    const composition = await selectComposition({
      serveUrl: bundleLocation,
      id: 'ShortVideo',
      inputProps,
    });

    await renderMedia({
      composition,
      serveUrl: bundleLocation,
      codec: 'h264',
      outputLocation: outPath,
      inputProps,
      concurrency,
    });

    renderedFiles.push(outPath);
  }

  try {
    await fs.rm(SHORTS_ZIP_PATH, { force: true });
    await execFileAsync('zip', ['-j', SHORTS_ZIP_PATH, ...renderedFiles]);
    console.log(`[Shorts] Packaged ${renderedFiles.length} Shorts -> ${SHORTS_ZIP_PATH}`);
  } catch (err) {
    console.warn(`[Shorts] Could not create zip archive (${(err as Error).message}); individual MP4s are ready in out/shorts/.`);
  }

  console.log(`[Shorts] Completed all ${renderedFiles.length} vertical 9:16 Shorts!`);
}

const isReelsMode =
  process.argv.includes('--reels') || process.env.RENDER_TARGET === 'reels';
(isReelsMode ? renderWeeklyReels() : renderAllShorts()).catch((err) => {
  console.error('[Render] Fatal error:', err);
  process.exit(1);
});
