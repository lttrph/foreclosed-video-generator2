import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { google } from 'googleapis';
import { sendDiscordVideoAlert } from './discordNotifier.js';
import type { PropertyListing, StudioSettings } from '../scraper/types.js';

const execFileAsync = promisify(execFile);

const VIDEO_PATH = path.resolve(process.cwd(), 'out', 'foreclosed-weekly.mp4');
const VIDEO_URL_CACHE = path.resolve(process.cwd(), 'out', 'video_url.txt');
const CURRENT_BATCH_PATH = path.resolve(process.cwd(), 'data', 'current_batch.json');
const SETTINGS_PATH = path.resolve(process.cwd(), 'data', 'settings.json');

/**
 * Uploads the rendered MP4 to a FREE GitHub Release asset so you get a direct
 * downloadable link to send to Discord for manual YouTube & Facebook upload.
 * Requires GITHUB_TOKEN (automatically provided inside GitHub Actions!).
 */
async function uploadToGitHubRelease(filePath: string): Promise<string> {
  const repo = process.env.GITHUB_REPOSITORY || process.env.GH_REPO;
  const dateStamp = new Date().toISOString().slice(0, 10);
  const runSuffix = process.env.GITHUB_RUN_NUMBER
    ? `-r${process.env.GITHUB_RUN_NUMBER}`
    : '';
  const tag = `weekly-${dateStamp}`;
  const assetName = `PH-Foreclosed-Weekly-720p-${dateStamp}${runSuffix}.mp4`;

  if (!repo) {
    throw new Error('GITHUB_REPOSITORY (or GH_REPO) is required for github-release uploads.');
  }

  // Copy MP4 with clean dated filename for release asset.
  const datedPath = path.resolve(process.cwd(), 'out', assetName);
  await fs.copyFile(filePath, datedPath);

  // Create release if it does not exist, then upload/overwrite the MP4 asset.
  try {
    await execFileAsync('gh', ['release', 'view', tag, '--repo', repo]);
  } catch {
    await execFileAsync('gh', [
      'release',
      'create',
      tag,
      '--repo',
      repo,
      '--title',
      `Weekly Foreclosed Briefing (${dateStamp})`,
      '--notes',
      'Automated 720p/24fps Taglish copyright-free Philippine foreclosed property briefing video with animated PH zoom map, ready for manual YouTube and Facebook upload.',
    ]);
  }

  await execFileAsync('gh', [
    'release',
    'upload',
    tag,
    datedPath,
    '--repo',
    repo,
    '--clobber',
  ]);

  const shortsZipPath = path.resolve(process.cwd(), 'out', 'foreclosed-shorts-pack.zip');
  try {
    await fs.access(shortsZipPath);
    const shortsAssetName = `PH-Foreclosed-Shorts-Pack-${dateStamp}${runSuffix}.zip`;
    const datedShortsZip = path.resolve(process.cwd(), 'out', shortsAssetName);
    await fs.copyFile(shortsZipPath, datedShortsZip);
    await execFileAsync('gh', [
      'release',
      'upload',
      tag,
      datedShortsZip,
      '--repo',
      repo,
      '--clobber',
    ]);
    console.log(
      `[Upload] Free GitHub Release Shorts pack ready: https://github.com/${repo}/releases/download/${tag}/${shortsAssetName}`,
    );
  } catch {
    // Optional Shorts archive not present for this run.
  }

  const directUrl = `https://github.com/${repo}/releases/download/${tag}/${assetName}`;
  console.log(`[Upload] Free GitHub Release URL ready: ${directUrl}`);
  return directUrl;
}

/**
 * Optional free 15GB Google Drive upload (manual shareable link).
 */
async function uploadToGoogleDrive(filePath: string): Promise<string> {
  const folderId = process.env.GDRIVE_FOLDER_ID;
  const serviceAccountJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;

  if (!folderId || !serviceAccountJson) {
    throw new Error(
      'Missing GDRIVE_FOLDER_ID or GOOGLE_SERVICE_ACCOUNT_JSON environment variable.',
    );
  }

  const credentials = JSON.parse(serviceAccountJson);
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/drive.file'],
  });
  const drive = google.drive({ version: 'v3', auth });

  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `PH-Foreclosed-Weekly-${dateStamp}.mp4`;

  const response = await drive.files.create({
    requestBody: {
      name: fileName,
      parents: [folderId],
    },
    media: {
      mimeType: 'video/mp4',
      body: createReadStream(filePath),
    },
    fields: 'id, webViewLink',
  });

  const url = response.data.webViewLink || '';
  console.log(`[Upload] Google Drive upload complete: ${url}`);
  return url;
}

async function run(): Promise<void> {
  const target = (process.env.UPLOAD_TARGET || 'github-release').toLowerCase();
  let videoUrl = '';

  if (target !== 'none' && target !== 'artifact') {
    await fs.access(VIDEO_PATH);
    if (target === 'github-release') {
      videoUrl = await uploadToGitHubRelease(VIDEO_PATH);
    } else if (target === 'gdrive') {
      videoUrl = await uploadToGoogleDrive(VIDEO_PATH);
    } else {
      console.log(
        `[Upload] Unrecognized free target "${target}". Skipping upload; MP4 stays in out/foreclosed-weekly.mp4.`,
      );
    }
  } else {
    console.log(
      '[Upload] UPLOAD_TARGET is artifact/none. Video remains in out/foreclosed-weekly.mp4 for GitHub Actions artifact upload.',
    );
  }

  if (videoUrl) {
    await fs.mkdir(path.dirname(VIDEO_URL_CACHE), { recursive: true });
    await fs.writeFile(VIDEO_URL_CACHE, videoUrl, 'utf-8');
  }

  // Automatically notify Discord with the direct download link for manual YouTube & Facebook upload.
  const discordWebhook = process.env.DISCORD_WEBHOOK_URL?.trim();
  if (discordWebhook) {
    const listingsRaw = await fs.readFile(CURRENT_BATCH_PATH, 'utf-8');
    const listings = JSON.parse(listingsRaw) as PropertyListing[];
    let visualMode: StudioSettings['visualMode'] = 'safe-cards';
    let loadedSettings: Partial<StudioSettings> = {};
    try {
      const settingsRaw = await fs.readFile(SETTINGS_PATH, 'utf-8');
      loadedSettings = JSON.parse(settingsRaw) as Partial<StudioSettings>;
      if (loadedSettings.visualMode) visualMode = loadedSettings.visualMode;
    } catch {
      // default safe-cards
    }

    const fallbackArtifactUrl =
      process.env.GITHUB_SERVER_URL &&
      process.env.GITHUB_REPOSITORY &&
      process.env.GITHUB_RUN_ID
        ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
        : '';

    await sendDiscordVideoAlert({
      webhookUrl: discordWebhook,
      listings,
      videoUrl: videoUrl || fallbackArtifactUrl || undefined,
      visualMode,
      fps: loadedSettings.fps || 24,
      settings: loadedSettings,
    });
    console.log('[Upload] Sent Discord webhook notification with video link.');
  } else {
    console.log(
      '[Upload] DISCORD_WEBHOOK_URL not set; skipping Discord alert.',
    );
  }
}

run().catch((err) => {
  console.error('[Upload] Fatal error:', err);
  process.exit(1);
});
