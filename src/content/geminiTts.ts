import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';
import { normalizeForTaglishTts } from './pronunciation.js';
import { buildFallbackScript } from './scriptGenerator.js';
import {
  buildIntroNarration,
  buildOutroNarration,
  buildRegionNarration,
  buildShortCtaNarration,
  buildTopDealsNarration,
  getRegionSlug,
  groupListingsByRegion,
  pickTopDeals,
} from '../remotion/theme.js';
import {
  DEFAULT_STUDIO_SETTINGS,
  type PropertyListing,
  type StudioSettings,
} from '../scraper/types.js';

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const DATA_DIR = path.resolve(ROOT, 'data');
const CURRENT_BATCH_PATH = path.join(DATA_DIR, 'current_batch.json');
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');
const MANIFEST_PATH = path.join(DATA_DIR, 'voiceover_manifest.json');
const AUDIO_DIR = path.resolve(ROOT, 'public', 'audio');
const CACHE_DIR = path.resolve(ROOT, 'public', 'audio-cache');

const FPS = 24;
const PADDING_SECONDS = 0.55;
const DEFAULT_GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts';
const DEFAULT_GEMINI_VOICE = 'Kore';
const DEFAULT_EDGE_VOICE = 'fil-PH-BlessicaNeural';
const EDGE_TTS_RATE = '-4%';
const DEFAULT_DELAY_MS = 6500; // Safe pacing (~9 RPM) for free-tier Gemini API keys

// Dedicated v1beta client for Gemini TTS models (required on @google/genai 2.x/3.x).
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export interface VoiceoverClipEntry {
  key: string;
  kind: 'intro' | 'top-deals' | 'region' | 'property' | 'outro' | 'short-cta';
  audioPath: string;
  durationSeconds: number;
  durationInFrames: number;
  engine: 'gemini-tts' | 'edge-tts' | 'cache';
  text: string;
}

export interface VoiceoverManifest {
  generatedAt: string;
  fps: number;
  voice: string;
  model: string;
  geminiCount: number;
  edgeFallbackCount: number;
  cacheHitCount: number;
  totalPlannedClips?: number;
  complete?: boolean;
  clips: Record<string, VoiceoverClipEntry>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hashClipKey(engine: string, voice: string, text: string): string {
  return crypto
    .createHash('sha256')
    .update(`${engine}::${voice}::${text}`)
    .digest('hex')
    .slice(0, 20);
}

function isQuotaError(err: unknown): boolean {
  const msg = String((err as Error)?.message ?? err ?? '');
  return /\b429\b|RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg);
}

function isMissingKeyError(err: unknown): boolean {
  const msg = String((err as Error)?.message ?? err ?? '');
  return /API_KEY_INVALID|403|PERMISSION_DENIED|api key/i.test(msg);
}

async function synthesizeWithGeminiTts(
  text: string,
  outputPath: string,
  model: string,
  voice: string,
): Promise<void> {
  const spokenText = normalizeForTaglishTts(text);
  const maxRetries = 2;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const interaction = await audioAi.interactions.create({
        model,
        input: [
          {
            type: 'text',
            text: spokenText,
            annotations: [
              {
                type: 'speech_metadata',
                style:
                  'Warm, confident, trustworthy Philippine real estate host speaking natural conversational Taglish at a steady broadcast pace',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        throw new Error('Gemini TTS returned no audio data.');
      }

      const wavBuffer = Buffer.from(audio.data, 'base64');
      await fs.writeFile(outputPath, wavBuffer);
      return;
    } catch (err) {
      if (attempt < maxRetries && isQuotaError(err)) {
        const waitMs = 15000 * (attempt + 1);
        console.warn(
          `[Voiceover] Free-tier rate limit hit; waiting ${(waitMs / 1000).toFixed(0)}s before retry...`,
        );
        await sleep(waitMs);
        continue;
      }
      throw err;
    }
  }
}

async function synthesizeWithEdgeTts(
  text: string,
  outputPath: string,
  voice: string,
): Promise<void> {
  const spokenText = normalizeForTaglishTts(text);
  const tempMp3 = `${outputPath}.tmp.mp3`;
  await execFileAsync('edge-tts', [
    '--voice',
    voice,
    `--rate=${EDGE_TTS_RATE}`,
    '--text',
    spokenText,
    '--write-media',
    tempMp3,
  ]);
  // Normalize to clean 24kHz mono WAV matching Gemini TTS clips so Remotion playback is seamless.
  await execFileAsync('ffmpeg', [
    '-y',
    '-i',
    tempMp3,
    '-ar',
    '24000',
    '-ac',
    '1',
    '-c:a',
    'pcm_s16le',
    outputPath,
  ]);
  await fs.rm(tempMp3, { force: true });
}

export async function measureAudioDurationSeconds(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ]);
    const parsed = Number.parseFloat(stdout.trim());
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  } catch {
    // Fallback below if ffprobe is unavailable in minimal sandbox.
  }

  // Fallback: estimate duration from WAV PCM byte length (24kHz, mono, 16-bit = 48000 bytes/sec).
  try {
    const stat = await fs.stat(filePath);
    if (filePath.endsWith('.wav') && stat.size > 44) {
      return Math.max(1, (stat.size - 44) / 48000);
    }
  } catch {
    // Ignore
  }
  return 16.0;
}

export async function generateAllVoiceoverClips(options?: {
  onlyListingId?: string;
  forceEdgeFallback?: boolean;
}): Promise<VoiceoverManifest> {
  await fs.mkdir(AUDIO_DIR, { recursive: true });
  await fs.mkdir(CACHE_DIR, { recursive: true });

  const batchRaw = await fs.readFile(CURRENT_BATCH_PATH, 'utf-8');
  const listings = JSON.parse(batchRaw) as PropertyListing[];

  let settings: StudioSettings = { ...DEFAULT_STUDIO_SETTINGS };
  try {
    const sRaw = await fs.readFile(SETTINGS_PATH, 'utf-8');
    settings = { ...DEFAULT_STUDIO_SETTINGS, ...(JSON.parse(sRaw) as Partial<StudioSettings>) };
  } catch {
    // default
  }

  let existingManifest: VoiceoverManifest | null = null;
  try {
    const mRaw = await fs.readFile(MANIFEST_PATH, 'utf-8');
    existingManifest = JSON.parse(mRaw) as VoiceoverManifest;
  } catch {
    existingManifest = null;
  }

  const model = process.env.GEMINI_TTS_MODEL || DEFAULT_GEMINI_TTS_MODEL;
  const geminiVoice = process.env.GEMINI_TTS_VOICE || DEFAULT_GEMINI_VOICE;
  const edgeVoice = process.env.EDGE_TTS_VOICE || settings.edgeVoice || DEFAULT_EDGE_VOICE;
  const delayMs = Number.parseInt(
    process.env.GEMINI_TTS_DELAY_MS || String(DEFAULT_DELAY_MS),
    10,
  );
  const preferEdge =
    options?.forceEdgeFallback === true || process.env.TTS_ENGINE === 'edge-tts';
  const allowEdgeFallback =
    preferEdge || process.env.GEMINI_TTS_ALLOW_EDGE_FALLBACK === 'true';

  if (!process.env.GEMINI_API_KEY && !allowEdgeFallback) {
    throw new Error(
      'GEMINI_API_KEY is required for pure Gemini TTS voiceover. Robotic edge-tts fallback is disabled by default.',
    );
  }

  const groups = groupListingsByRegion(listings);
  const topDeals = pickTopDeals(listings, 3);

  interface PlannedClip {
    key: string;
    kind: VoiceoverClipEntry['kind'];
    text: string;
    extraPadSeconds: number;
    listing?: PropertyListing;
  }

  const planned: PlannedClip[] = [
    {
      key: 'intro',
      kind: 'intro',
      text: buildIntroNarration(listings, settings.brokerageName),
      extraPadSeconds: 0.9,
    },
    {
      key: 'top-deals',
      kind: 'top-deals',
      text: buildTopDealsNarration(topDeals),
      extraPadSeconds: 0.7,
    },
  ];

  for (const group of groups) {
    planned.push({
      key: getRegionSlug(group.region),
      kind: 'region',
      text: buildRegionNarration(group.region, group.items.length),
      extraPadSeconds: 0.45,
    });
    for (const { listing } of group.items) {
      const narration = listing.narrationScript?.trim() || buildFallbackScript(listing);
      listing.narrationScript = narration;
      planned.push({
        key: listing.id.replace(/[^a-zA-Z0-9_-]/g, ''),
        kind: 'property',
        text: narration,
        extraPadSeconds: PADDING_SECONDS,
        listing,
      });
    }
  }

  planned.push(
    {
      key: 'outro',
      kind: 'outro',
      text: buildOutroNarration(listings.length, settings.agentName, settings.brokerageName),
      extraPadSeconds: 1.0,
    },
    {
      key: 'short-cta',
      kind: 'short-cta',
      text: buildShortCtaNarration(settings.brokerageName),
      extraPadSeconds: 0.45,
    },
  );

  const filteredPlan = options?.onlyListingId
    ? planned.filter(
        (p) => p.listing?.id === options.onlyListingId || p.key === 'short-cta',
      )
    : planned;

  const clips: Record<string, VoiceoverClipEntry> = {
    ...(existingManifest?.clips ?? {}),
  };

  let geminiAvailable = Boolean(process.env.GEMINI_API_KEY) && !preferEdge;
  let geminiCount = 0;
  let edgeFallbackCount = 0;
  let cacheHitCount = 0;
  let completedInRun = 0;
  let lastGeminiCallAt = 0;

  const buildManifest = (): VoiceoverManifest => {
    const usedEdgeOnly =
      allowEdgeFallback && geminiCount === 0 && edgeFallbackCount > 0;
    const isComplete =
      !options?.onlyListingId &&
      planned.every((p) => !p.text.trim() || Boolean(clips[p.key]));
    return {
      generatedAt: new Date().toISOString(),
      fps: FPS,
      voice: usedEdgeOnly ? edgeVoice : geminiVoice,
      model: usedEdgeOnly ? 'edge-tts' : model,
      geminiCount,
      edgeFallbackCount,
      cacheHitCount,
      totalPlannedClips: planned.length,
      complete: isComplete,
      clips,
    };
  };

  const writeCheckpoint = async () => {
    await fs.writeFile(MANIFEST_PATH, JSON.stringify(buildManifest(), null, 2), 'utf-8');
    await fs.writeFile(CURRENT_BATCH_PATH, JSON.stringify(listings, null, 2), 'utf-8');
  };

  for (let i = 0; i < filteredPlan.length; i += 1) {
    const item = filteredPlan[i];
    if (!item.text.trim()) continue;

    const outputPath = path.resolve(AUDIO_DIR, `${item.key}.wav`);
    const geminiHash = hashClipKey(model, geminiVoice, item.text);
    const geminiCachePath = path.join(CACHE_DIR, `gm-${geminiHash}.wav`);

    const edgeHash = hashClipKey('edge-tts', edgeVoice, item.text);
    const edgeCachePath = path.join(CACHE_DIR, `ed-${edgeHash}.wav`);

    let engineUsed: VoiceoverClipEntry['engine'] = 'cache';

    // 1. Check cached Gemini WAV first (zero quota used!)
    let cachedFound = false;
    try {
      await fs.access(geminiCachePath);
      await fs.copyFile(geminiCachePath, outputPath);
      cacheHitCount += 1;
      cachedFound = true;
    } catch {
      cachedFound = false;
    }

    // 2. Otherwise synthesize via Gemini TTS (with polite free-tier pacing)
    if (!cachedFound && geminiAvailable) {
      const elapsed = Date.now() - lastGeminiCallAt;
      if (lastGeminiCallAt > 0 && elapsed < delayMs) {
        await sleep(delayMs - elapsed);
      }

      console.log(
        `[Voiceover] (${i + 1}/${filteredPlan.length}) Generating ${item.key}.wav via pure Gemini (${model}, voice=${geminiVoice})`,
      );
      try {
        await synthesizeWithGeminiTts(item.text, geminiCachePath, model, geminiVoice);
        await fs.copyFile(geminiCachePath, outputPath);
        lastGeminiCallAt = Date.now();
        geminiCount += 1;
        engineUsed = 'gemini-tts';
        cachedFound = true;
      } catch (err) {
        const message = (err as Error).message || String(err);
        console.warn(
          `[Voiceover] Gemini TTS failed for ${item.key} (${message}).`,
        );

        if (!allowEdgeFallback) {
          await writeCheckpoint();
          if (isQuotaError(err)) {
            throw new Error(
              `Pure Gemini TTS paused at ${completedInRun}/${filteredPlan.length} clips due to free-tier quota — all ${completedInRun} ready clips are safely cached. Re-run later to finish the remaining clips with 0 duplicate calls.`,
            );
          }
          if (isMissingKeyError(err)) {
            throw new Error(
              `Pure Gemini TTS stopped at ${completedInRun}/${filteredPlan.length} clips due to an invalid or missing GEMINI_API_KEY. Cached clips were preserved.`,
            );
          }
          throw new Error(
            `Pure Gemini TTS stopped at ${completedInRun}/${filteredPlan.length} clips (${item.key}: ${message}). All completed clips are safely cached.`,
          );
        }

        if (isQuotaError(err) || isMissingKeyError(err)) {
          console.warn(
            '[Voiceover] Explicit opt-in GEMINI_TTS_ALLOW_EDGE_FALLBACK=true detected; switching remaining clips to edge-tts.',
          );
          geminiAvailable = false;
        }
      }
    }

    // 3. Optional edge-tts fallback (ONLY when explicitly opted in)
    if (!cachedFound && allowEdgeFallback) {
      try {
        await fs.access(edgeCachePath);
        await fs.copyFile(edgeCachePath, outputPath);
        cacheHitCount += 1;
        engineUsed = 'cache';
      } catch {
        console.log(
          `[Voiceover] (${i + 1}/${filteredPlan.length}) Generating ${item.key}.wav via opted-in edge-tts (${edgeVoice})`,
        );
        await synthesizeWithEdgeTts(item.text, edgeCachePath, edgeVoice);
        await fs.copyFile(edgeCachePath, outputPath);
        edgeFallbackCount += 1;
        engineUsed = 'edge-tts';
      }
    } else if (!cachedFound) {
      await writeCheckpoint();
      throw new Error(
        `Pure Gemini TTS could not generate ${item.key} (${completedInRun}/${filteredPlan.length} clips cached). Robotic edge-tts fallback is disabled.`,
      );
    }

    const seconds = await measureAudioDurationSeconds(outputPath);
    const durationInFrames = Math.max(
      48,
      Math.ceil((seconds + item.extraPadSeconds) * FPS),
    );
    const relPath = `audio/${item.key}.wav`;

    clips[item.key] = {
      key: item.key,
      kind: item.kind,
      audioPath: relPath,
      durationSeconds: Number(seconds.toFixed(2)),
      durationInFrames,
      engine: engineUsed,
      text: item.text,
    };

    if (item.listing) {
      item.listing.audioPath = relPath;
      item.listing.audioDurationSeconds = Number(seconds.toFixed(2));
      item.listing.durationInFrames = durationInFrames;
    }

    completedInRun += 1;
    // Checkpoint immediately after every clip so partial runs never lose generated audio.
    await writeCheckpoint();
  }

  const manifest = buildManifest();
  console.log(
    `[Voiceover] Done! Pure Gemini=${geminiCount}, CacheHits=${cacheHitCount}` +
      (edgeFallbackCount > 0 ? `, EdgeFallback=${edgeFallbackCount}` : '') +
      `. Exact durations locked in voiceover_manifest.json.`,
  );
  return manifest;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  generateAllVoiceoverClips().catch((err) => {
    console.error('[Voiceover] Fatal error:', err);
    process.exit(1);
  });
}
