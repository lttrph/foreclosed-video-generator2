import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const AUDIO_DIR = path.resolve(process.cwd(), 'public', 'audio');
const AMBIENT_OUTPUT_PATH = path.join(AUDIO_DIR, 'ambient-original.mp3');

/**
 * Generates a 100% original, procedural ambient background music loop using FFmpeg.
 * Zero third-party recordings or samples are used, eliminating YouTube Content ID
 * and Facebook Rights Manager copyright claims.
 */
async function generateOriginalAmbientTrack(durationSeconds = 60): Promise<void> {
  await fs.mkdir(AUDIO_DIR, { recursive: true });

  // Warm, gentle Cmaj9 pad chord synthesized purely from mathematical sine waves.
  // Subtle low-pass filtering keeps vocals crystal clear for broker narration.
  const expression =
    '0.12*sin(2*PI*130.81*t)+0.09*sin(2*PI*196.00*t)+0.07*sin(2*PI*246.94*t)+0.05*sin(2*PI*293.66*t)+0.03*sin(2*PI*329.63*t)*sin(2*PI*0.12*t)';

  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `aevalsrc='${expression}':s=44100:d=${durationSeconds}`,
    '-af',
    `lowpass=f=680,afade=t=in:st=0:d=3,afade=t=out:st=${durationSeconds - 3}:d=3,volume=0.35`,
    '-codec:a',
    'libmp3lame',
    '-b:a',
    '128k',
    AMBIENT_OUTPUT_PATH,
  ]);

  console.log(
    `[Ambient] Generated 100% original copyright-free track: ${AMBIENT_OUTPUT_PATH} (${durationSeconds}s loop)`,
  );
}

generateOriginalAmbientTrack(60).catch((err) => {
  console.error('[Ambient] Failed to synthesize original ambient track:', err);
  process.exit(1);
});
