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
  type ReelPlan,
  type StudioSettings,
} from '../scraper/types.js';

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const DATA_DIR = path.resolve(ROOT, 'data');
const CURRENT_BATCH_PATH = path.join(DATA_DIR, 'current_batch.json');
const WEEKLY_REELS_PATH = path.join(DATA_DIR, 'weekly_reels.json');
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');
const MANIFEST_PATH = path.join(DATA_DIR, 'voiceover_manifest.json');
const AUDIO_DIR = path.resolve(ROOT, 'public', 'audio');
const CACHE_DIR = path.resolve(ROOT, 'public', 'audio-cache');

const FPS = 24;
const PADDING_SECONDS = 0.55;
const DEFAULT_GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts';
const DEFAULT_GEMINI_VOICE = 'Achernar';
const DEFAULT_EDGE_VOICE = 'fil-PH-BlessicaNeural';
const EDGE_TTS_RATE = '-4%';
const DEFAULT_DELAY_MS = 6500; // Safe pacing (~9 RPM) for free-tier Gemini API keys
const ALIGNER_SCRIPT_PATH = path.resolve(ROOT, 'scripts', 'align_reels_audio.py');
const BOUNDARIES_PATH = path.join(DATA_DIR, 'reels_boundaries.json');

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
  mode?: 'single-call' | 'per-clip';
  apiCallsUsed?: number;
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
  opts?: { style?: string; preNormalized?: boolean },
): Promise<void> {
  const spokenText = opts?.preNormalized ? text : normalizeForTaglishTts(text);
  const style =
    opts?.style ??
    'Calm, trustworthy, and empathetic Filipino real estate advisor speaking clear Philippine Tagalog and English seamlessly. Natural neutral Filipino speaker accent, crisp pronunciation, patient steady pacing, warm respectful tone — no American slang, no hype, and no rushed delivery.';
  const explicitLanguage = process.env.GEMINI_TTS_LANGUAGE?.trim();
  const speakerConfig: { voice: string; language?: string } = explicitLanguage
    ? { voice, language: explicitLanguage }
    : { voice };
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
                style,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [speakerConfig],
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

interface SilenceInterval {
  start: number;
  end: number;
  mid: number;
  dur: number;
}

function estimateSpokenWeight(spokenText: string): number {
  const commaCount = (spokenText.match(/[,;:]/g) ?? []).length;
  const periodCount = (spokenText.match(/[.!?]/g) ?? []).length;
  return Math.max(12, spokenText.length + commaCount * 8 + periodCount * 18);
}

async function detectSilences(
  filePath: string,
  totalDuration: number,
): Promise<SilenceInterval[]> {
  try {
    // ffmpeg writes silencedetect output to stderr.
    const { stderr } = await execFileAsync(
      'ffmpeg',
      ['-i', filePath, '-af', 'silencedetect=noise=-36dB:d=0.35', '-f', 'null', '-'],
      { maxBuffer: 10 * 1024 * 1024 },
    );

    const intervals: SilenceInterval[] = [];
    let currentStart: number | null = null;

    for (const line of stderr.split(/\r?\n/)) {
      const startMatch = line.match(/silence_start:\s*([0-9.]+)/);
      if (startMatch) {
        currentStart = Number.parseFloat(startMatch[1]);
        continue;
      }
      const endMatch = line.match(/silence_end:\s*([0-9.]+)/);
      if (endMatch && currentStart !== null) {
        const end = Number.parseFloat(endMatch[1]);
        const dur = end - currentStart;
        if (dur >= 0.3 && Number.isFinite(currentStart) && Number.isFinite(end)) {
          intervals.push({
            start: currentStart,
            end,
            mid: (currentStart + end) / 2,
            dur,
          });
        }
        currentStart = null;
      }
    }

    if (currentStart !== null && totalDuration - currentStart >= 0.3) {
      intervals.push({
        start: currentStart,
        end: totalDuration,
        mid: (currentStart + totalDuration) / 2,
        dur: totalDuration - currentStart,
      });
    }

    return intervals;
  } catch (err) {
    console.warn(`[Voiceover] silencedetect unavailable (${(err as Error).message}); falling back to proportional cuts.`);
    return [];
  }
}

/**
 * Picks N-1 strictly increasing silence boundaries using 1D Dynamic Programming,
 * strongly preferring longer paragraph pauses while keeping each slide duration
 * closely anchored to its expected spoken length.
 */
function computeOptimalBoundaries(
  silences: SilenceInterval[],
  weights: number[],
  totalDuration: number,
): Array<{ start: number; end: number }> {
  const n = weights.length;
  if (n <= 1) return [];

  const innerSilences = silences.filter(
    (s) => s.mid > 0.8 && s.mid < totalDuration - 0.8,
  );
  const speechStart =
    silences.length > 0 && silences[0].start <= 0.15
      ? Math.min(silences[0].end, 1.5)
      : 0;
  const lastSil = silences[silences.length - 1];
  const speechEnd =
    lastSil && lastSil.end >= totalDuration - 0.15
      ? Math.max(speechStart + n, lastSil.start)
      : totalDuration;
  const speechTotal = Math.max(n, speechEnd - speechStart);

  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const expectedDur = weights.map((w) => speechTotal * (w / totalWeight));
  const expectedEnd: number[] = [];
  let acc = speechStart;
  for (let i = 0; i < n; i += 1) {
    acc += expectedDur[i];
    expectedEnd.push(acc);
  }

  const numCuts = n - 1;
  if (innerSilences.length < numCuts) {
    return Array.from({ length: numCuts }, (_, k) => ({
      start: expectedEnd[k],
      end: expectedEnd[k],
    }));
  }

  const m = innerSilences.length;
  const NEG_INF = -1e15;
  const dp: number[][] = Array.from({ length: numCuts }, () =>
    new Array<number>(m).fill(NEG_INF),
  );
  const parent: number[][] = Array.from({ length: numCuts }, () =>
    new Array<number>(m).fill(-1),
  );

  const segScore = (k: number, prevTime: number, currTime: number): number => {
    const segDur = currTime - prevTime;
    const exp = Math.max(1.2, expectedDur[k]);
    if (segDur < 0.7) return NEG_INF;
    const ratio = segDur / exp;
    const durPenalty = 14.0 * (ratio - 1) * (ratio - 1);
    const driftRatio = (currTime - expectedEnd[k]) / Math.max(6, Math.min(24, exp * 0.28));
    const driftPenalty = 8.5 * driftRatio * driftRatio;
    return -(durPenalty + driftPenalty);
  };

  const pauseBonus = (s: SilenceInterval): number => {
    const clamped = Math.min(s.dur, 2.2);
    return clamped >= 0.85 ? 1.8 + (clamped - 0.85) * 0.9 : clamped * 1.1;
  };

  // First cut (k = 0)
  for (let j = 0; j < m; j += 1) {
    const s = innerSilences[j];
    const score = segScore(0, speechStart, s.mid);
    if (score > NEG_INF / 2) {
      dp[0][j] = score + pauseBonus(s);
    }
  }

  // Subsequent cuts (k = 1..numCuts-1)
  for (let k = 1; k < numCuts; k += 1) {
    const windowSlack = Math.max(45, expectedDur[k] * 4);
    for (let j = k; j < m; j += 1) {
      const sj = innerSilences[j];
      if (Math.abs(sj.mid - expectedEnd[k]) > windowSlack && m > numCuts * 2) {
        continue;
      }
      const bonus = pauseBonus(sj);
      let best = NEG_INF;
      let bestPrev = -1;
      for (let i = k - 1; i < j; i += 1) {
        if (dp[k - 1][i] <= NEG_INF / 2) continue;
        const sc = dp[k - 1][i] + segScore(k, innerSilences[i].mid, sj.mid) + bonus;
        if (sc > best) {
          best = sc;
          bestPrev = i;
        }
      }
      dp[k][j] = best;
      parent[k][j] = bestPrev;
    }
  }

  // Pick best final boundary considering the trailing segment duration.
  let bestFinal = NEG_INF;
  let bestIdx = -1;
  for (let j = numCuts - 1; j < m; j += 1) {
    if (dp[numCuts - 1][j] <= NEG_INF / 2) continue;
    const totalScore =
      dp[numCuts - 1][j] + segScore(n - 1, innerSilences[j].mid, speechEnd);
    if (totalScore > bestFinal) {
      bestFinal = totalScore;
      bestIdx = j;
    }
  }

  if (bestIdx === -1) {
    // Fallback: pick closest unique silence to each expectedEnd[k].
    const chosen: Array<{ start: number; end: number }> = [];
    let lastPos = -1;
    for (let k = 0; k < numCuts; k += 1) {
      let pick = lastPos + 1;
      let bestDiff = Infinity;
      for (let j = lastPos + 1; j <= m - (numCuts - k); j += 1) {
        const diff = Math.abs(innerSilences[j].mid - expectedEnd[k]);
        if (diff < bestDiff) {
          bestDiff = diff;
          pick = j;
        }
      }
      lastPos = pick;
      chosen.push({ start: innerSilences[pick].start, end: innerSilences[pick].end });
    }
    return chosen;
  }

  const indices = new Array<number>(numCuts);
  let cur = bestIdx;
  for (let k = numCuts - 1; k >= 0; k -= 1) {
    indices[k] = cur;
    cur = parent[k][cur];
  }

  return indices.map((idx) => ({
    start: innerSilences[idx].start,
    end: innerSilences[idx].end,
  }));
}

async function concatWavFiles(inputPaths: string[], outputPath: string): Promise<void> {
  if (inputPaths.length === 1) {
    await fs.copyFile(inputPaths[0], outputPath);
    return;
  }
  const listPath = `${outputPath}.concat.txt`;
  const lines = inputPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`);
  await fs.writeFile(listPath, `${lines.join('\n')}\n`, 'utf-8');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    listPath,
    '-ar',
    '24000',
    '-ac',
    '1',
    '-c:a',
    'pcm_s16le',
    outputPath,
  ]);
  await fs.rm(listPath, { force: true });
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

  const ttsMode: 'single-call' | 'per-clip' =
    options?.onlyListingId || process.env.GEMINI_TTS_MODE === 'per-clip'
      ? 'per-clip'
      : 'single-call';

  const clips: Record<string, VoiceoverClipEntry> = {
    ...(existingManifest?.clips ?? {}),
  };

  let geminiAvailable = Boolean(process.env.GEMINI_API_KEY) && !preferEdge;
  let geminiCount = 0;
  let edgeFallbackCount = 0;
  let cacheHitCount = 0;
  let apiCallsUsed = 0;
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
      mode: ttsMode,
      apiCallsUsed,
      clips,
    };
  };

  const writeCheckpoint = async () => {
    await fs.writeFile(MANIFEST_PATH, JSON.stringify(buildManifest(), null, 2), 'utf-8');
    await fs.writeFile(CURRENT_BATCH_PATH, JSON.stringify(listings, null, 2), 'utf-8');
  };

  // === SINGLE-CALL FULL-VIDEO MODE (DEFAULT: STRICTLY 1 Gemini API call per video) ===
  if (ttsMode === 'single-call' && geminiAvailable) {
    const activeItems = filteredPlan.filter((p) => p.text.trim().length > 0);
    // Achernar reads clear Philippine English/Tagalog at a calm pace (~150–160 wpm),
    // so ~1,400–1,580 words lands comfortably inside Gemini's ~10.9-min ceiling.
    const MAX_SINGLE_CALL_WORDS = 1580;

    let spokenSegments = activeItems.map((p) => normalizeForTaglishTts(p.text));
    const countWords = (segs: string[]) =>
      segs.reduce((sum, s) => sum + s.split(/\s+/).filter(Boolean).length, 0);

    let totalSpokenWords = countWords(spokenSegments);

    // Only compact if a batch is genuinely long (>1,580 words); keep price/sqm,
    // occupancy note, deadline & natural Taglish pacing so videos stay 8–10 minutes.
    if (totalSpokenWords > MAX_SINGLE_CALL_WORDS) {
      spokenSegments = activeItems.map((item, idx) => {
        if (item.kind !== 'property' || !item.listing) return spokenSegments[idx];
        const l = item.listing;
        const src = l.source === 'Pag-IBIG' ? 'Pag-ibig' : l.source;
        const area =
          l.floorAreaSqm && l.floorAreaSqm > 0
            ? l.floorAreaSqm
            : l.lotAreaSqm && l.lotAreaSqm > 0
              ? l.lotAreaSqm
              : null;
        const psm = area
          ? `, nasa ${Math.round(l.minimumBidPrice / area).toLocaleString('en-PH')} pesos per square meter`
          : '';
        const occ =
          l.occupancyStatus === 'Unoccupied'
            ? 'Unoccupied na ito, kaya mas madali ang turnover.'
            : l.occupancyStatus === 'Occupied'
              ? 'Paalala lang, occupied pa kaya mag-verify muna bago mag-bid.'
              : 'I-verify ang occupancy sa ocular inspection.';
        const deadline = l.biddingDeadline ? ` Submit bid bago ang ${l.biddingDeadline}.` : '';
        return normalizeForTaglishTts(
          `Mula sa ${src}, ${l.propertyType} sa ${l.location.city}, ${l.location.province}. Minimum bid ${Math.round(l.minimumBidPrice).toLocaleString('en-PH')} pesos${psm}. ${occ}${deadline}`,
        );
      });
      totalSpokenWords = countWords(spokenSegments);
      console.log(
        `[Voiceover] Gently compacted phrasing to ${totalSpokenWords} spoken words so the full 8–10 min video fits inside 1 single Gemini TTS call.`,
      );
    }

    const weights = spokenSegments.map((s) => estimateSpokenWeight(s));
    const estimatedSpeechMin = totalSpokenWords / 168;
    // Account for ~0.75s pause between segments so we stay safely inside the 8–10 min target.
    const estimatedWithPausesMin =
      estimatedSpeechMin + ((activeItems.length - 1) * 0.75) / 60;

    console.log(
      `[Voiceover] Single-call mode: ${activeItems.length} segments, ${totalSpokenWords} spoken words (~${estimatedWithPausesMin.toFixed(1)} min incl. pauses).`,
    );

    const chunkStyle =
      'Warm, confident, trustworthy Philippine real estate host speaking natural conversational Taglish at a steady broadcast pace. Pause silently for about 0.8 seconds at every blank-line paragraph break.';

    // Strictly 1 single Gemini API call for the entire video.
    const chunkGroups: Array<typeof spokenSegments> = [spokenSegments];

    console.log(
      `[Voiceover] Synthesizing full broadcast in 1 single call via pure Gemini (${model}, voice=${geminiVoice})...`,
    );

    const fullHash = hashClipKey(
      `full-v2::${model}`,
      geminiVoice,
      spokenSegments.join('\n\n\n'),
    );
    const fullCachePath = path.join(CACHE_DIR, `gm-full-${fullHash}.wav`);
    const fullOutputPath = path.resolve(AUDIO_DIR, 'full-broadcast.wav');

    let haveFullWav = false;
    try {
      await fs.access(fullCachePath);
      await fs.copyFile(fullCachePath, fullOutputPath);
      cacheHitCount = activeItems.length;
      haveFullWav = true;
      console.log(`[Voiceover] Reusing cached full-broadcast WAV (${fullCachePath}) — 0 API calls used.`);
    } catch {
      haveFullWav = false;
    }

    if (!haveFullWav) {
      const partPaths: string[] = [];
      for (let g = 0; g < chunkGroups.length; g += 1) {
        const groupText = chunkGroups[g].join('\n\n\n');
        const partHash = hashClipKey(`part-v1::${model}`, geminiVoice, groupText);
        const partCachePath = path.join(CACHE_DIR, `gm-part-${partHash}.wav`);

        try {
          await fs.access(partCachePath);
          console.log(`[Voiceover] Part ${g + 1}/${chunkGroups.length} loaded from cache.`);
        } catch {
          if (apiCallsUsed > 0) await sleep(delayMs);
          await synthesizeWithGeminiTts(groupText, partCachePath, model, geminiVoice, {
            style: chunkStyle,
            preNormalized: true,
          });
          apiCallsUsed += 1;
        }
        partPaths.push(partCachePath);
      }

      await concatWavFiles(partPaths, fullCachePath);
      await fs.copyFile(fullCachePath, fullOutputPath);
      geminiCount = activeItems.length;
    }

    const totalDuration = await measureAudioDurationSeconds(fullOutputPath);
    console.log(
      `[Voiceover] Full audio ready: ${(totalDuration / 60).toFixed(2)} min (${totalDuration.toFixed(1)}s). Splitting into ${activeItems.length} exact slide clips...`,
    );

    const silences = await detectSilences(fullOutputPath, totalDuration);
    const boundaries = computeOptimalBoundaries(silences, weights, totalDuration);
    console.log(
      `[Voiceover] Detected ${silences.length} silence gaps; aligned ${boundaries.length} slide boundaries.`,
    );

    const speechTotal = totalDuration;
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    let maxDriftPct = 0;

    for (let i = 0; i < activeItems.length; i += 1) {
      const item = activeItems[i];
      const rawStart = i === 0 ? 0 : boundaries[i - 1].end;
      const rawEnd = i === activeItems.length - 1 ? totalDuration : boundaries[i].start;
      const start = Math.max(0, rawStart - 0.08);
      const end = Math.min(totalDuration, Math.max(start + 0.6, rawEnd + 0.08));

      const outPath = path.resolve(AUDIO_DIR, `${item.key}.wav`);
      await execFileAsync('ffmpeg', [
        '-y',
        '-i',
        fullOutputPath,
        '-ss',
        start.toFixed(3),
        '-to',
        end.toFixed(3),
        '-ar',
        '24000',
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        outPath,
      ]);

      const seconds = await measureAudioDurationSeconds(outPath);
      const expectedSec = speechTotal * (weights[i] / totalWeight);
      const driftPct = Math.abs(seconds - expectedSec) / Math.max(1, expectedSec);
      if (driftPct > maxDriftPct) maxDriftPct = driftPct;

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
        engine: haveFullWav ? 'cache' : 'gemini-tts',
        text: item.text,
      };

      if (item.listing) {
        item.listing.audioPath = relPath;
        item.listing.audioDurationSeconds = Number(seconds.toFixed(2));
        item.listing.durationInFrames = durationInFrames;
      }
    }

    await writeCheckpoint();
    const manifest = buildManifest();
    console.log(
      `[Voiceover] Done! Single-call pure Gemini complete (${apiCallsUsed} API call(s) used, ${activeItems.length} synced clips, ${(totalDuration / 60).toFixed(2)} min, max segment variance ${(maxDriftPct * 100).toFixed(0)}%).`,
    );
    return manifest;
  }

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

interface AlignedBoundary {
  id: string;
  start: number;
  end: number;
  confidence?: number;
  guardTriggered?: boolean;
  beforeCut?: string;
  afterCut?: string;
}

async function recordAlignerFallback(reason: string): Promise<void> {
  console.warn(`::warning title=Whisper Aligner Fallback::${reason}`);
  console.warn(`[Reels TTS] Whisper aligner fallback reason: ${reason}`);
  try {
    await fs.writeFile(
      BOUNDARIES_PATH,
      JSON.stringify(
        {
          ok: false,
          method: 'silence-dp-fallback',
          reason,
          timestamp: new Date().toISOString(),
        },
        null,
        2,
      ),
      'utf-8',
    );
  } catch {
    // Ignore secondary write errors.
  }
}

async function runLocalExactAligner(
  masterWavPath: string,
  reels: ReelPlan[],
  weights: number[],
  totalDuration: number,
): Promise<AlignedBoundary[] | null> {
  try {
    await fs.access(ALIGNER_SCRIPT_PATH);
    console.log(
      '[Reels TTS] Running free local faster-whisper word-timestamp aligner (0 API calls)...',
    );
    const { stdout, stderr } = await execFileAsync(
      'python3',
      [ALIGNER_SCRIPT_PATH, masterWavPath, WEEKLY_REELS_PATH, BOUNDARIES_PATH],
      { timeout: 12 * 60 * 1000, maxBuffer: 10 * 1024 * 1024 },
    );
    if (stdout.trim()) console.log(stdout.trim());
    if (stderr.trim()) console.warn(stderr.trim());

    const raw = await fs.readFile(BOUNDARIES_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as {
      ok?: boolean;
      error?: string;
      boundaries?: AlignedBoundary[];
    };
    if (
      !parsed.ok ||
      !Array.isArray(parsed.boundaries) ||
      parsed.boundaries.length !== reels.length
    ) {
      await recordAlignerFallback(
        `aligner returned invalid payload (${parsed.error || `count=${parsed.boundaries?.length ?? 0} vs ${reels.length}`})`,
      );
      return null;
    }

    // Clamp minor boundary overlaps instead of discarding all 7 exact Whisper cuts.
    const sanitized: AlignedBoundary[] = [];
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < parsed.boundaries.length; i += 1) {
      const b = parsed.boundaries[i];
      if (!Number.isFinite(b.start) || !Number.isFinite(b.end)) {
        await recordAlignerFallback(`non-finite timestamp for ${b.id}`);
        return null;
      }
      const prevEnd = i > 0 ? sanitized[i - 1].end : 0;
      const start = Math.max(prevEnd, Math.max(0, b.start));
      const end = Math.min(totalDuration, b.end);
      if (end <= start + 1.0) {
        await recordAlignerFallback(
          `invalid clamped duration for ${b.id} (${start.toFixed(2)}s -> ${end.toFixed(2)}s)`,
        );
        return null;
      }
      const expected = totalDuration * (weights[i] / totalWeight);
      const dur = end - start;
      if (dur < expected * 0.30 || dur > expected * 2.15) {
        await recordAlignerFallback(
          `sanity check flagged ${b.id} (${dur.toFixed(1)}s vs exp ${expected.toFixed(1)}s)`,
        );
        return null;
      }
      sanitized.push({ ...b, start, end });
    }
    return sanitized;
  } catch (err) {
    const execErr = err as Error & { stdout?: string; stderr?: string };
    const tail = [execErr.stderr?.trim(), execErr.stdout?.trim()]
      .filter(Boolean)
      .join(' | ')
      .slice(-600);
    await recordAlignerFallback(
      `${execErr.message}${tail ? ` — output: ${tail}` : ''}`,
    );
    return null;
  }
}

/**
 * Synthesizes all evergreen Case-File Reels (up to 7) in STRICTLY 1 SINGLE
 * pure Gemini TTS call using Achernar (calm, trustworthy Filipino property
 * advisor, neutral Filipino accent, zero slang), then slices the master WAV
 * cleanly on exact word boundaries via local faster-whisper (with tightened
 * silence-boundary DP fallback).
 */
export async function generateWeeklyReelsVoiceover(): Promise<VoiceoverManifest> {
  await fs.mkdir(AUDIO_DIR, { recursive: true });
  await fs.mkdir(CACHE_DIR, { recursive: true });

  const reelsRaw = await fs.readFile(WEEKLY_REELS_PATH, 'utf-8');
  const reels = JSON.parse(reelsRaw) as ReelPlan[];
  if (reels.length === 0) {
    throw new Error('data/weekly_reels.json is empty. Run `npm run build-reels` first.');
  }

  const model = process.env.GEMINI_TTS_MODEL || DEFAULT_GEMINI_TTS_MODEL;
  const geminiVoice = process.env.GEMINI_TTS_VOICE || DEFAULT_GEMINI_VOICE;
  const delayMs = Number.parseInt(
    process.env.GEMINI_TTS_DELAY_MS || '18000',
    10,
  );
  const reelsMode: 'single-call' | 'per-reel' =
    process.env.GEMINI_TTS_REELS_MODE === 'per-reel' ? 'per-reel' : 'single-call';

  if (!process.env.GEMINI_API_KEY) {
    throw new Error(
      'GEMINI_API_KEY is required for pure Gemini TTS voiceover. Robotic edge-tts fallback is disabled.',
    );
  }

  const reelStyle =
    'Calm, trustworthy, and empathetic Filipino real estate advisor speaking clear Philippine Tagalog and English seamlessly. Natural neutral Filipino speaker accent, crisp and clear pronunciation, patient steady pacing, warm respectful tone — no American slang, no hype, and no rushed delivery.';

  const clips: Record<string, VoiceoverClipEntry> = {};
  let apiCallsUsed = 0;
  let cacheHitCount = 0;
  let geminiCount = 0;

  if (reelsMode === 'per-reel') {
    console.log(
      `[Reels TTS] Per-Reel mode: ${reels.length} Reels via pure Gemini (${model}, voice=${geminiVoice}).`,
    );

    let lastCallAt = 0;
    let totalDuration = 0;

    for (let i = 0; i < reels.length; i += 1) {
      const reel = reels[i];
      const spokenText = normalizeForTaglishTts(reel.narrationScript);
      const cacheHash = hashClipKey(`reel-achernar-v3::${model}`, geminiVoice, spokenText);
      const reelCachePath = path.join(CACHE_DIR, `gm-reel-${cacheHash}.wav`);
      const outPath = path.resolve(AUDIO_DIR, `${reel.id}.wav`);

      let usedCache = false;
      try {
        await fs.access(reelCachePath);
        await fs.copyFile(reelCachePath, outPath);
        cacheHitCount += 1;
        usedCache = true;
      } catch {
        const elapsed = Date.now() - lastCallAt;
        if (lastCallAt > 0 && elapsed < delayMs) {
          await sleep(delayMs - elapsed);
        }
        await synthesizeWithGeminiTts(spokenText, reelCachePath, model, geminiVoice, {
          style: reelStyle,
          preNormalized: true,
        });
        await fs.copyFile(reelCachePath, outPath);
        lastCallAt = Date.now();
        apiCallsUsed += 1;
        geminiCount += 1;
      }

      const seconds = await measureAudioDurationSeconds(outPath);
      const durationInFrames = Math.max(120, Math.ceil((seconds + 0.85) * FPS));
      const relPath = `audio/${reel.id}.wav`;
      totalDuration += seconds;

      reel.audioPath = relPath;
      reel.audioDurationSeconds = Number(seconds.toFixed(2));
      reel.durationInFrames = durationInFrames;

      clips[reel.id] = {
        key: reel.id,
        kind: 'property',
        audioPath: relPath,
        durationSeconds: Number(seconds.toFixed(2)),
        durationInFrames,
        engine: usedCache ? 'cache' : 'gemini-tts',
        text: reel.narrationScript,
      };
    }

    const manifest: VoiceoverManifest = {
      generatedAt: new Date().toISOString(),
      fps: FPS,
      voice: geminiVoice,
      model,
      geminiCount,
      edgeFallbackCount: 0,
      cacheHitCount,
      totalPlannedClips: reels.length,
      complete: true,
      mode: 'per-clip',
      apiCallsUsed,
      clips,
    };

    await fs.writeFile(WEEKLY_REELS_PATH, JSON.stringify(reels, null, 2), 'utf-8');
    await fs.writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf-8');

    console.log(
      `[Reels TTS] Done! ${reels.length} Reels ready (${apiCallsUsed} API call(s), ${cacheHitCount} cache hit(s), ${(totalDuration / 60).toFixed(2)} min total).`,
    );
    return manifest;
  }

  // DEFAULT: Strictly 1 SINGLE pure Gemini TTS call for all Reels + exact-word alignment.
  const spokenSegments = reels.map((r) => normalizeForTaglishTts(r.narrationScript));
  const weights = spokenSegments.map((s) => estimateSpokenWeight(s));
  const totalWords = spokenSegments.reduce(
    (sum, s) => sum + s.split(/\s+/).filter(Boolean).length,
    0,
  );
  const estMinutes = totalWords / 154 + ((reels.length - 1) * 1.8) / 60;

  console.log(
    `[Reels TTS] 1-call mode: ${reels.length} Reels, ${totalWords} spoken words (~${estMinutes.toFixed(1)} min incl. pauses) -> 1 pure Gemini call (${model}, voice=${geminiVoice}).`,
  );

  const combinedText = spokenSegments.join('\n\n\n');
  const cacheHash = hashClipKey(`reels-achernar-v3::${model}`, geminiVoice, combinedText);
  const masterCachePath = path.join(CACHE_DIR, `gm-reels-${cacheHash}.wav`);
  const masterOutputPath = path.resolve(AUDIO_DIR, 'weekly-reels-master.wav');

  let usedCache = false;
  try {
    await fs.access(masterCachePath);
    await fs.copyFile(masterCachePath, masterOutputPath);
    usedCache = true;
    console.log(`[Reels TTS] Reusing cached Achernar master WAV (${masterCachePath}) — 0 API calls used.`);
  } catch {
    await synthesizeWithGeminiTts(combinedText, masterCachePath, model, geminiVoice, {
      style: `${reelStyle} Keep pauses between sentences brief and natural (under 0.45 seconds), and pause completely silently for a full 2.0 seconds at every blank-line paragraph break between separate Case Files.`,
      preNormalized: true,
    });
    await fs.copyFile(masterCachePath, masterOutputPath);
    apiCallsUsed = 1;
  }

  const totalDuration = await measureAudioDurationSeconds(masterOutputPath);
  console.log(
    `[Reels TTS] Master audio ready: ${(totalDuration / 60).toFixed(2)} min (${totalDuration.toFixed(1)}s). Finding exact boundaries for ${reels.length} Reels...`,
  );

  // Prefer free local faster-whisper word-timestamp alignment; fall back cleanly to tightened DP silence splitting.
  const aligned = await runLocalExactAligner(masterOutputPath, reels, weights, totalDuration);
  let cutRanges: Array<{
    start: number;
    end: number;
    method: string;
    afterCut?: string;
    beforeCut?: string;
  }>;

  if (aligned) {
    cutRanges = aligned.map((b) => ({
      start: b.start,
      end: b.end,
      method: `whisper(conf=${(b.confidence ?? 0).toFixed(2)}${b.guardTriggered ? ',guard' : ''})`,
      afterCut: b.afterCut,
      beforeCut: b.beforeCut,
    }));
  } else {
    const silences = await detectSilences(masterOutputPath, totalDuration);
    const boundaries = computeOptimalBoundaries(silences, weights, totalDuration);
    console.warn(
      `[Reels TTS] Using silence-dp fallback across ${silences.length} silence gaps (${boundaries.length} cuts). Check the warning above for why Whisper did not run.`,
    );
    cutRanges = reels.map((_, i) => {
      const rawStart = i === 0 ? 0 : boundaries[i - 1].end;
      const rawEnd = i === reels.length - 1 ? totalDuration : boundaries[i].start;
      return {
        start: Math.max(0, rawStart - 0.06),
        end: Math.min(totalDuration, Math.max(rawStart + 1.0, rawEnd + 0.06)),
        method: 'silence-dp',
      };
    });
  }

  const totalWeight = weights.reduce((a, b) => a + b, 0);

  for (let i = 0; i < reels.length; i += 1) {
    const reel = reels[i];
    const { start, end, method, afterCut, beforeCut } = cutRanges[i];

    const outPath = path.resolve(AUDIO_DIR, `${reel.id}.wav`);
    await execFileAsync('ffmpeg', [
      '-y',
      '-i',
      masterOutputPath,
      '-ss',
      start.toFixed(3),
      '-to',
      end.toFixed(3),
      '-ar',
      '24000',
      '-ac',
      '1',
      '-c:a',
      'pcm_s16le',
      outPath,
    ]);

    const seconds = await measureAudioDurationSeconds(outPath);
    const expectedSec = totalDuration * (weights[i] / totalWeight);
    const ctxNote =
      afterCut || beforeCut
        ? ` | starts="${afterCut ?? ''}..." ends="...${beforeCut ?? ''}"`
        : '';
    console.log(
      `[Reels TTS] Sliced ${reel.id} [${method}]: ${start.toFixed(2)}s -> ${end.toFixed(2)}s (${seconds.toFixed(1)}s vs exp ${expectedSec.toFixed(1)}s)${ctxNote}`,
    );

    const durationInFrames = Math.max(120, Math.ceil((seconds + 0.85) * FPS));
    const relPath = `audio/${reel.id}.wav`;

    reel.audioPath = relPath;
    reel.audioDurationSeconds = Number(seconds.toFixed(2));
    reel.durationInFrames = durationInFrames;

    clips[reel.id] = {
      key: reel.id,
      kind: 'property',
      audioPath: relPath,
      durationSeconds: Number(seconds.toFixed(2)),
      durationInFrames,
      engine: usedCache ? 'cache' : 'gemini-tts',
      text: reel.narrationScript,
    };
  }

  const manifest: VoiceoverManifest = {
    generatedAt: new Date().toISOString(),
    fps: FPS,
    voice: geminiVoice,
    model,
    geminiCount: usedCache ? 0 : reels.length,
    edgeFallbackCount: 0,
    cacheHitCount: usedCache ? reels.length : 0,
    totalPlannedClips: reels.length,
    complete: true,
    mode: 'single-call',
    apiCallsUsed,
    clips,
  };

  await fs.writeFile(WEEKLY_REELS_PATH, JSON.stringify(reels, null, 2), 'utf-8');
  await fs.writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf-8');

  console.log(
    `[Reels TTS] Done! ${reels.length} synced Reels ready (${apiCallsUsed} Gemini API call used, voice=${geminiVoice}, ${(totalDuration / 60).toFixed(2)} min total).`,
  );
  return manifest;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const isReelsMode =
    process.argv.includes('--reels') || process.env.GEMINI_TTS_TARGET === 'reels';
  const runner = isReelsMode ? generateWeeklyReelsVoiceover : generateAllVoiceoverClips;
  runner().catch((err) => {
    console.error('[Voiceover] Fatal error:', err);
    process.exit(1);
  });
}
