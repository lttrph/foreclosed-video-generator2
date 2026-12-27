import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { parseFile } from 'music-metadata';
import { normalizeForTaglishTts } from './pronunciation.js';
import { buildFallbackScript } from './scriptGenerator.js';
import type { PropertyListing } from '../scraper/types.js';

const execFileAsync = promisify(execFile);

const CURRENT_BATCH_PATH = path.resolve(process.cwd(), 'data', 'current_batch.json');
const AUDIO_DIR = path.resolve(process.cwd(), 'public', 'audio');

const FPS = 24;
const PADDING_SECONDS = 1.0;
const INTRO_OUTRO_FRAMES = 240; // Intro (120) + Outro (120) @ 24fps
const DEFAULT_EDGE_VOICE = 'fil-PH-BlessicaNeural';
const EDGE_TTS_RATE = '-4%';

type TtsEngine = 'edge-tts' | 'openai';

async function synthesizeWithEdgeTts(
  text: string,
  outputPath: string,
  voice: string,
): Promise<void> {
  const spokenText = normalizeForTaglishTts(text);
  await execFileAsync('edge-tts', [
    '--voice',
    voice,
    `--rate=${EDGE_TTS_RATE}`,
    '--text',
    spokenText,
    '--write-media',
    outputPath,
  ]);
}

async function synthesizeWithOpenAi(
  text: string,
  outputPath: string,
  voice: string,
): Promise<void> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is required when TTS_ENGINE=openai');
  }

  const response = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini-tts',
      voice: voice || 'nova',
      input: text,
      format: 'mp3',
    }),
  });

  if (!response.ok) {
    throw new Error(`OpenAI TTS failed with HTTP ${response.status}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  await fs.writeFile(outputPath, buffer);
}

async function measureAudioDurationSeconds(filePath: string): Promise<number> {
  try {
    const metadata = await parseFile(filePath);
    if (metadata.format.duration && metadata.format.duration > 0) {
      return metadata.format.duration;
    }
  } catch {
    // Fallback to ffprobe below if music-metadata cannot infer header duration.
  }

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
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 17.0;
  }
  return parsed;
}

async function run(): Promise<void> {
  await fs.mkdir(AUDIO_DIR, { recursive: true });
  const raw = await fs.readFile(CURRENT_BATCH_PATH, 'utf-8');
  const batch = JSON.parse(raw) as PropertyListing[];

  const engine = (process.env.TTS_ENGINE === 'openai' ? 'openai' : 'edge-tts') as TtsEngine;
  const edgeVoice = process.env.EDGE_TTS_VOICE || DEFAULT_EDGE_VOICE;
  const openAiVoice = process.env.OPENAI_TTS_VOICE || 'nova';

  let totalFrames = INTRO_OUTRO_FRAMES;

  for (let i = 0; i < batch.length; i += 1) {
    const listing = batch[i];
    const safeId = listing.id.replace(/[^a-zA-Z0-9_-]/g, '');
    const fileName = `${safeId}.mp3`;
    const outputPath = path.resolve(AUDIO_DIR, fileName);

    if (!outputPath.startsWith(AUDIO_DIR + path.sep)) {
      throw new Error(`Invalid output path for listing ${listing.id}`);
    }

    const narration = listing.narrationScript?.trim() || buildFallbackScript(listing);
    listing.narrationScript = narration;

    console.log(
      `[TTS] (${i + 1}/${batch.length}) Generating ${fileName} via ${engine} (${engine === 'edge-tts' ? `${edgeVoice} @ ${EDGE_TTS_RATE}` : openAiVoice})`,
    );

    if (engine === 'openai') {
      await synthesizeWithOpenAi(narration, outputPath, openAiVoice);
    } else {
      await synthesizeWithEdgeTts(narration, outputPath, edgeVoice);
    }

    const seconds = await measureAudioDurationSeconds(outputPath);
    const durationInFrames = Math.ceil((seconds + PADDING_SECONDS) * FPS);

    listing.audioPath = `audio/${fileName}`;
    listing.audioDurationSeconds = Number(seconds.toFixed(2));
    listing.durationInFrames = durationInFrames;
    totalFrames += durationInFrames;
  }

  await fs.writeFile(CURRENT_BATCH_PATH, JSON.stringify(batch, null, 2));

  const totalMinutes = (totalFrames / FPS / 60).toFixed(2);
  console.log(
    `[TTS] Completed ${batch.length} MP3 clips. Total video runtime: ${totalFrames} frames @ ${FPS}fps (${totalMinutes} mins).`,
  );
}

run().catch((err) => {
  console.error('[TTS] Fatal error:', err);
  process.exit(1);
});
