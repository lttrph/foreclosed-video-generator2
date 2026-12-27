import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { buildCapCutScriptPackage } from './capcutScript.js';
import {
  DEFAULT_STUDIO_SETTINGS,
  type PropertyListing,
  type StudioSettings,
} from '../scraper/types.js';

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const INBOX_DIR = path.resolve(ROOT, 'audio-inbox');
const AUDIO_DIR = path.resolve(ROOT, 'public', 'audio');
const MASTER_MP3_PATH = path.resolve(AUDIO_DIR, 'voiceover-master.mp3');
const DATA_DIR = path.resolve(ROOT, 'data');
const CURRENT_BATCH_PATH = path.join(DATA_DIR, 'current_batch.json');
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');
const SEGMENTS_PATH = path.join(DATA_DIR, 'capcut_segments.json');
const SYNC_OUTPUT_PATH = path.join(DATA_DIR, 'voiceover_sync.json');
const ALIGN_PY_PATH = path.resolve(ROOT, 'src', 'content', 'align_voiceover.py');

const ALLOWED_EXTS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg']);
const FPS = 24;

interface SyncSegment {
  kind: 'intro' | 'property' | 'outro';
  id: string;
  durationSeconds: number;
  durationInFrames: number;
}

interface VoiceoverSyncResult {
  mode: 'master';
  audioPath: string;
  fps: number;
  alignmentMethod: string;
  totalDurationSeconds: number;
  totalDurationFrames: number;
  introDurationFrames: number;
  outroDurationFrames: number;
  segments: SyncSegment[];
}

async function findLatestInboxAudio(): Promise<string> {
  await fs.mkdir(INBOX_DIR, { recursive: true });
  const entries = await fs.readdir(INBOX_DIR, { withFileTypes: true });
  const candidates: Array<{ fullPath: string; mtimeMs: number }> = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!ALLOWED_EXTS.has(ext)) continue;
    const resolved = path.resolve(INBOX_DIR, entry.name);
    if (!resolved.startsWith(INBOX_DIR + path.sep)) continue;
    const stat = await fs.stat(resolved);
    candidates.push({ fullPath: resolved, mtimeMs: stat.mtimeMs });
  }

  if (candidates.length === 0) {
    throw new Error(
      'No audio file (.mp3, .wav, .m4a) found in audio-inbox/. Upload your CapCut voiceover MP3 to audio-inbox/ first.',
    );
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return candidates[0].fullPath;
}

async function run(): Promise<void> {
  const inputAudio = await findLatestInboxAudio();
  console.log(`[AlignMaster] Using uploaded CapCut audio: ${path.basename(inputAudio)}`);

  await fs.mkdir(AUDIO_DIR, { recursive: true });

  // Normalize any uploaded format into a clean 128k stereo MP3 for reliable Remotion playback.
  await execFileAsync('ffmpeg', [
    '-y',
    '-i',
    inputAudio,
    '-vn',
    '-acodec',
    'libmp3lame',
    '-ar',
    '44100',
    '-b:a',
    '128k',
    MASTER_MP3_PATH,
  ]);

  const batchRaw = await fs.readFile(CURRENT_BATCH_PATH, 'utf-8');
  const listings = JSON.parse(batchRaw) as PropertyListing[];

  // Ensure capcut_segments.json always exists and matches current_batch.json.
  let hasSegments = false;
  try {
    await fs.access(SEGMENTS_PATH);
    hasSegments = true;
  } catch {
    hasSegments = false;
  }

  if (!hasSegments) {
    let settings: StudioSettings = { ...DEFAULT_STUDIO_SETTINGS };
    try {
      const sRaw = await fs.readFile(SETTINGS_PATH, 'utf-8');
      settings = { ...DEFAULT_STUDIO_SETTINGS, ...(JSON.parse(sRaw) as Partial<StudioSettings>) };
    } catch {
      // default
    }
    const pkg = buildCapCutScriptPackage(listings, settings);
    await fs.writeFile(
      SEGMENTS_PATH,
      JSON.stringify({ generatedAt: new Date().toISOString(), segments: pkg.segments }, null, 2),
      'utf-8',
    );
  }

  const pythonCmd = process.env.PYTHON_BIN || 'python3';
  const { stdout, stderr } = await execFileAsync(
    pythonCmd,
    [ALIGN_PY_PATH, MASTER_MP3_PATH, SEGMENTS_PATH, SYNC_OUTPUT_PATH],
    {
      env: { ...process.env, VIDEO_FPS: String(FPS) },
      maxBuffer: 10 * 1024 * 1024,
    },
  );
  if (stdout.trim()) console.log(stdout.trim());
  if (stderr.trim()) console.log(stderr.trim());

  const syncRaw = await fs.readFile(SYNC_OUTPUT_PATH, 'utf-8');
  const sync = JSON.parse(syncRaw) as VoiceoverSyncResult;

  const byId = new Map<string, SyncSegment>();
  for (const seg of sync.segments) {
    if (seg.kind === 'property') byId.set(seg.id, seg);
  }

  for (const item of listings) {
    const matched = byId.get(item.id);
    if (matched) {
      item.durationInFrames = matched.durationInFrames;
      item.audioDurationSeconds = matched.durationSeconds;
      // Clear per-slide clip path so Remotion plays the single continuous master track smoothly.
      delete item.audioPath;
    }
  }

  await fs.writeFile(CURRENT_BATCH_PATH, JSON.stringify(listings, null, 2), 'utf-8');
  console.log(
    `[AlignMaster] Synced ${listings.length} slides to ${sync.alignmentMethod} (${(sync.totalDurationSeconds / 60).toFixed(2)} mins @ ${FPS}fps).`,
  );
}

run().catch((err) => {
  console.error('[AlignMaster] Fatal error:', err);
  process.exit(1);
});
