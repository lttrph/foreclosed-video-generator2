import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const AUDIO_DIR = path.resolve(process.cwd(), 'public', 'audio');

/**
 * Synthesizes 100% original, copyright-free broadcast SFX and investigative
 * tension music bed locally via FFmpeg (zero third-party samples, zero quota).
 */
export async function generateBroadcastSfx(): Promise<void> {
  await fs.mkdir(AUDIO_DIR, { recursive: true });

  // 1. Dark tension ambient pulse (60s seamless loop, subtle under voiceover)
  const tensionPath = path.join(AUDIO_DIR, 'ambient-tension.mp3');
  const tensionExpr =
    '0.16*sin(2*PI*55*t)*(0.65+0.35*sin(2*PI*0.25*t))+0.09*sin(2*PI*82.41*t)+0.05*sin(2*PI*110*t)*(0.5+0.5*sin(2*PI*0.125*t))+0.03*sin(2*PI*164.81*t)*sin(2*PI*0.5*t)';
  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `aevalsrc=${tensionExpr}:s=44100:d=60`,
    '-af',
    'lowpass=f=420,afade=t=in:st=0:d=2.5,afade=t=out:st=57.5:d=2.5,volume=0.45',
    '-codec:a',
    'libmp3lame',
    '-b:a',
    '128k',
    tensionPath,
  ]);

  // 2. Crisp mechanical counter tick (for live data funnel countdown)
  const tickPath = path.join(AUDIO_DIR, 'sfx-tick.wav');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    'aevalsrc=0.45*sin(2*PI*1650*t)*exp(-75*t)+0.25*sin(2*PI*3100*t)*exp(-120*t):s=24000:d=0.06',
    '-ar',
    '24000',
    '-ac',
    '1',
    '-c:a',
    'pcm_s16le',
    tickPath,
  ]);

  // 3. Map-dive whoosh transition (bandpass-filtered noise sweep)
  const whooshPath = path.join(AUDIO_DIR, 'sfx-whoosh.wav');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    'anoisesrc=d=0.42:c=pink:r=24000:a=0.35',
    '-af',
    'bandpass=f=680:width_type=h:w=520,afade=t=in:st=0:d=0.14,afade=t=out:st=0.22:d=0.20,volume=0.8',
    '-ar',
    '24000',
    '-ac',
    '1',
    '-c:a',
    'pcm_s16le',
    whooshPath,
  ]);

  // 4. Crisp paper / receipt slide swipe
  const swipePath = path.join(AUDIO_DIR, 'sfx-swipe.wav');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    'anoisesrc=d=0.18:c=white:r=24000:a=0.22',
    '-af',
    'highpass=f=1800,lowpass=f=5400,afade=t=in:st=0:d=0.04,afade=t=out:st=0.07:d=0.11,volume=0.6',
    '-ar',
    '24000',
    '-ac',
    '1',
    '-c:a',
    'pcm_s16le',
    swipePath,
  ]);

  // 5. Heavy rubber-stamp slam (punchy bass thud + crisp transient)
  const slamPath = path.join(AUDIO_DIR, 'sfx-slam.wav');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    'aevalsrc=0.72*sin(2*PI*(115*exp(-14*t)+38)*t)*exp(-11*t)+0.28*sin(2*PI*340*t)*exp(-48*t):s=24000:d=0.36',
    '-af',
    'alimiter=limit=0.92',
    '-ar',
    '24000',
    '-ac',
    '1',
    '-c:a',
    'pcm_s16le',
    slamPath,
  ]);

  console.log(
    `[SFX] Generated 5 copyright-free audio assets in ${AUDIO_DIR} (ambient-tension.mp3, sfx-tick.wav, sfx-whoosh.wav, sfx-swipe.wav, sfx-slam.wav)`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  generateBroadcastSfx().catch((err) => {
    console.error('[SFX] Failed to synthesize broadcast SFX:', err);
    process.exit(1);
  });
}
