import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { slugify } from '../remotion/theme.js';
import {
  DEFAULT_STUDIO_SETTINGS,
  type PropertyListing,
  type StudioSettings,
} from '../scraper/types.js';
import type { VoiceoverManifest } from './geminiTts.js';

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const DATA_DIR = path.resolve(ROOT, 'data');
const CURRENT_BATCH_PATH = path.join(DATA_DIR, 'current_batch.json');
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');
const MANIFEST_PATH = path.join(DATA_DIR, 'voiceover_manifest.json');
const OUT_DIR = path.resolve(ROOT, 'out');
const SHORTS_DIR = path.join(OUT_DIR, 'shorts');
const SHORTS_ZIP_PATH = path.join(OUT_DIR, 'foreclosed-shorts-pack.zip');
const REMOTION_ENTRY = path.resolve(ROOT, 'src', 'remotion', 'index.ts');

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

  // Dynamically import Remotion bundler/renderer installed during CI render runs.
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

  // Package all 30 Shorts into one convenient ZIP archive for single-click download.
  try {
    await fs.rm(SHORTS_ZIP_PATH, { force: true });
    await execFileAsync('zip', ['-j', SHORTS_ZIP_PATH, ...renderedFiles]);
    console.log(`[Shorts] Packaged ${renderedFiles.length} Shorts -> ${SHORTS_ZIP_PATH}`);
  } catch (err) {
    console.warn(`[Shorts] Could not create zip archive (${(err as Error).message}); individual MP4s are ready in out/shorts/.`);
  }

  console.log(`[Shorts] Completed all ${renderedFiles.length} vertical 9:16 Shorts!`);
}

renderAllShorts().catch((err) => {
  console.error('[Shorts] Fatal error:', err);
  process.exit(1);
});
