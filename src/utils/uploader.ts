import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { sendDiscordVideoAlert } from './discordNotifier.js';
import type { PropertyListing, StudioSettings } from '../scraper/types.js';

const execFileAsync = promisify(execFile);

const VIDEO_PATH = path.resolve(process.cwd(), 'out', 'foreclosed-weekly.mp4');
const REELS_ZIP_PATH = path.resolve(process.cwd(), 'out', 'bili-o-pass-weekly-reels.zip');
const EXCEL_PATH = path.resolve(process.cwd(), 'out', 'PH-Foreclosed-Master-List.xlsx');
const VIDEO_URL_CACHE = path.resolve(process.cwd(), 'out', 'video_url.txt');
const EXCEL_URL_CACHE = path.resolve(process.cwd(), 'out', 'excel_url.txt');
const CURRENT_BATCH_PATH = path.resolve(process.cwd(), 'data', 'current_batch.json');
const ALL_SCRAPED_PATH = path.resolve(process.cwd(), 'data', 'all_scraped_listings.json');
const WEEKLY_REELS_PATH = path.resolve(process.cwd(), 'data', 'weekly_reels.json');
const SETTINGS_PATH = path.resolve(process.cwd(), 'data', 'settings.json');

async function fileExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function ensureGitHubRelease(repo: string, tag: string, dateStamp: string): Promise<void> {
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
      `PH Foreclosed Master List & Photo Reels (${dateStamp})`,
      '--notes',
      'Evergreen vertical 9:16 Case-File Reels (verified real listing photos only, zero day-of-week labels, zero unsynced subtitles) plus full 5-sheet Excel master tracker for Prime Asset Realty PH.',
    ]);
  }
}

/**
 * Uploads the Excel master list and/or photo-verified Reels ZIP (or optional
 * legacy MP4) to a FREE GitHub Release asset for direct download.
 */
async function uploadToGitHubRelease(filePath: string, assetKind: 'excel' | 'reels-zip' | 'mp4'): Promise<string> {
  const repo = process.env.GITHUB_REPOSITORY || process.env.GH_REPO;
  const dateStamp = new Date().toISOString().slice(0, 10);
  const runSuffix = process.env.GITHUB_RUN_NUMBER
    ? `-r${process.env.GITHUB_RUN_NUMBER}`
    : '';
  const tag = `weekly-${dateStamp}`;

  if (!repo) {
    throw new Error('GITHUB_REPOSITORY (or GH_REPO) is required for github-release uploads.');
  }

  const assetName =
    assetKind === 'excel'
      ? `PH-Foreclosed-Master-List-${dateStamp}${runSuffix}.xlsx`
      : assetKind === 'reels-zip'
        ? `BILI-O-PASS-Photo-Reels-${dateStamp}${runSuffix}.zip`
        : `PH-Foreclosed-Weekly-720p-${dateStamp}${runSuffix}.mp4`;

  const datedPath = path.resolve(process.cwd(), 'out', assetName);
  await fs.copyFile(filePath, datedPath);
  await ensureGitHubRelease(repo, tag, dateStamp);

  await execFileAsync('gh', [
    'release',
    'upload',
    tag,
    datedPath,
    '--repo',
    repo,
    '--clobber',
  ]);

  const directUrl = `https://github.com/${repo}/releases/download/${tag}/${assetName}`;
  console.log(`[Upload] Free GitHub Release URL ready (${assetKind}): ${directUrl}`);
  return directUrl;
}

/**
 * Optional free 15GB Google Drive upload (manual shareable link).
 */
async function uploadToGoogleDrive(filePath: string, assetKind: 'excel' | 'reels-zip' | 'mp4'): Promise<string> {
  const folderId = process.env.GDRIVE_FOLDER_ID;
  const serviceAccountJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;

  if (!folderId || !serviceAccountJson) {
    throw new Error(
      'Missing GDRIVE_FOLDER_ID or GOOGLE_SERVICE_ACCOUNT_JSON environment variable.',
    );
  }

  const { google } = await import('googleapis');
  const credentials = JSON.parse(serviceAccountJson);
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/drive.file'],
  });
  const drive = google.drive({ version: 'v3', auth });

  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName =
    assetKind === 'excel'
      ? `PH-Foreclosed-Master-List-${dateStamp}.xlsx`
      : assetKind === 'reels-zip'
        ? `BILI-O-PASS-Photo-Reels-${dateStamp}.zip`
        : `PH-Foreclosed-Weekly-${dateStamp}.mp4`;
  const mimeType =
    assetKind === 'excel'
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : assetKind === 'reels-zip'
        ? 'application/zip'
        : 'video/mp4';

  const response = await drive.files.create({
    requestBody: {
      name: fileName,
      parents: [folderId],
    },
    media: {
      mimeType,
      body: createReadStream(filePath),
    },
    fields: 'id, webViewLink',
  });

  const url = response.data.webViewLink || '';
  console.log(`[Upload] Google Drive upload complete (${assetKind}): ${url}`);
  return url;
}

async function run(): Promise<void> {
  const target = (process.env.UPLOAD_TARGET || 'github-release').toLowerCase();
  const hasExcel = await fileExists(EXCEL_PATH);
  const hasReelsZip = await fileExists(REELS_ZIP_PATH);
  const hasLegacyMp4 = !hasReelsZip && (await fileExists(VIDEO_PATH));

  let videoUrl = '';
  let excelUrl = '';

  if (target !== 'none' && target !== 'artifact') {
    if (!hasExcel && !hasReelsZip && !hasLegacyMp4) {
      console.log('[Upload] No Excel workbook or video artifact found in out/. Skipping upload.');
    } else if (target === 'github-release' || target === 'gdrive') {
      const uploadFn = target === 'github-release' ? uploadToGitHubRelease : uploadToGoogleDrive;

      if (hasExcel) {
        excelUrl = await uploadFn(EXCEL_PATH, 'excel');
      }
      if (hasReelsZip) {
        videoUrl = await uploadFn(REELS_ZIP_PATH, 'reels-zip');
      } else if (hasLegacyMp4) {
        videoUrl = await uploadFn(VIDEO_PATH, 'mp4');
      } else {
        console.log('[Upload] No photo-verified Reels ZIP found — Excel master list uploaded cleanly.');
      }
    } else {
      console.log(
        `[Upload] Unrecognized free target "${target}". Skipping upload; artifacts stay in out/.`,
      );
    }
  } else {
    console.log(
      '[Upload] UPLOAD_TARGET is artifact/none. Artifacts remain in out/ for GitHub Actions download.',
    );
  }

  if (videoUrl) {
    await fs.mkdir(path.dirname(VIDEO_URL_CACHE), { recursive: true });
    await fs.writeFile(VIDEO_URL_CACHE, videoUrl, 'utf-8');
  }
  if (excelUrl) {
    await fs.mkdir(path.dirname(EXCEL_URL_CACHE), { recursive: true });
    await fs.writeFile(EXCEL_URL_CACHE, excelUrl, 'utf-8');
  }

  // Automatically notify Discord with direct download links for Excel & photo-verified Reels.
  const discordWebhook = process.env.DISCORD_WEBHOOK_URL?.trim();
  if (discordWebhook) {
    let listings: PropertyListing[] = [];
    try {
      const allRaw = await fs.readFile(ALL_SCRAPED_PATH, 'utf-8');
      listings = JSON.parse(allRaw) as PropertyListing[];
    } catch {
      const batchRaw = await fs.readFile(CURRENT_BATCH_PATH, 'utf-8');
      listings = JSON.parse(batchRaw) as PropertyListing[];
    }

    let reelsCount = 0;
    try {
      const reelsRaw = await fs.readFile(WEEKLY_REELS_PATH, 'utf-8');
      const parsed = JSON.parse(reelsRaw) as unknown[];
      if (Array.isArray(parsed)) reelsCount = parsed.length;
    } catch {
      reelsCount = hasReelsZip ? 1 : 0;
    }

    let visualMode: StudioSettings['visualMode'] = 'downloaded-photos';
    let loadedSettings: Partial<StudioSettings> = {};
    try {
      const settingsRaw = await fs.readFile(SETTINGS_PATH, 'utf-8');
      loadedSettings = JSON.parse(settingsRaw) as Partial<StudioSettings>;
      if (loadedSettings.visualMode) visualMode = loadedSettings.visualMode;
    } catch {
      // default downloaded-photos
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
      videoUrl: videoUrl || (hasReelsZip ? fallbackArtifactUrl || undefined : undefined),
      excelUrl: excelUrl || (hasExcel ? fallbackArtifactUrl || undefined : undefined),
      reelsCount,
      visualMode,
      fps: loadedSettings.fps || 24,
      settings: loadedSettings,
    });
    console.log('[Upload] Sent Discord webhook notification.');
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
