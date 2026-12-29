import fs from 'node:fs/promises';
import path from 'node:path';
import {
  formatFramesToTimecode,
  formatPhp,
  getTotalDurationFrames,
  type PropertyListing,
  type StudioSettings,
} from '../scraper/types';
import { buildPublishingUploadKit, buildYoutubeChapters } from './uploadKit';

export { buildPublishingUploadKit, buildYoutubeChapters };

export interface DiscordAlertPayload {
  webhookUrl: string;
  listings: PropertyListing[];
  videoUrl?: string;
  excelUrl?: string;
  reelsCount?: number;
  visualMode?: 'safe-cards' | 'downloaded-photos';
  titleOverride?: string;
  fps?: number;
  settings?: Partial<StudioSettings>;
}

export function isValidDiscordWebhookUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return false;
    const allowedHosts = new Set([
      'discord.com',
      'ptb.discord.com',
      'canary.discord.com',
      'discordapp.com',
    ]);
    return (
      allowedHosts.has(parsed.hostname) &&
      parsed.pathname.startsWith('/api/webhooks/')
    );
  } catch {
    return false;
  }
}

export async function sendDiscordVideoAlert(
  payload: DiscordAlertPayload,
): Promise<{ status: number }> {
  const {
    webhookUrl,
    listings,
    videoUrl,
    excelUrl,
    reelsCount,
    visualMode = 'safe-cards',
    titleOverride,
    fps = 24,
    settings,
  } = payload;

  if (!isValidDiscordWebhookUrl(webhookUrl)) {
    throw new Error(
      'DISCORD_WEBHOOK_URL must be a valid https://discord.com/api/webhooks/... URL.',
    );
  }

  const totalFrames = getTotalDurationFrames(listings);
  const runtime = formatFramesToTimecode(totalFrames, fps);
  const unoccupiedCount = listings.filter(
    (l) => l.occupancyStatus === 'Unoccupied',
  ).length;
  const lowestBid =
    listings.length > 0
      ? Math.min(...listings.map((l) => l.minimumBidPrice))
      : 0;
  const kit = buildPublishingUploadKit(listings, settings, fps);

  const linkLines: string[] = [];
  if (excelUrl) {
    linkLines.push(`**[Download Master Excel List (.xlsx)](${excelUrl})**`);
  }
  if (videoUrl) {
    const label =
      typeof reelsCount === 'number' && reelsCount > 0
        ? `Download ${reelsCount} Photo-Verified Reels (.zip)`
        : 'Download Photo-Verified Reels (.zip)';
    linkLines.push(`**[${label}](${videoUrl})**`);
  } else if (reelsCount === 0) {
    linkLines.push(
      'No Reels generated this run (0 listings had verified real house photos). Full Excel list is ready above.',
    );
  }
  const descriptionLinks =
    linkLines.length > 0
      ? linkLines.join('\n')
      : 'No remote download URL attached (preview/test mode — check GitHub Actions Release/Artifact).';

  const contentParts: string[] = [];
  if (excelUrl) contentParts.push(`Excel (.xlsx): ${excelUrl}`);
  if (videoUrl) contentParts.push(`Reels: ${videoUrl}`);
  const contentText =
    contentParts.length > 0
      ? `Foreclosed update ready — ${contentParts.join(' | ')}`
      : 'Foreclosed property briefing alert & publishing kit ready.';

  const body = {
    username: 'PinoyForeclose Studio',
    content: contentText,
    embeds: [
      {
        title: titleOverride || kit.hookTitle,
        description: `${descriptionLinks}\n\nReady for manual **YouTube / Facebook / Payhip / Ko-fi** upload.`,
        color: 0x0f766e,
        fields: [
          {
            name: 'Batch & Runtime',
            value: `${listings.length} properties · ${unoccupiedCount} unoccupied · ${runtime}`,
            inline: true,
          },
          {
            name: 'Lowest Min Bid',
            value: lowestBid > 0 ? formatPhp(lowestBid) : '—',
            inline: true,
          },
          {
            name: 'Photo Policy',
            value:
              typeof reelsCount === 'number'
                ? `${reelsCount} Reels (real photos only, 0 mockups)`
                : visualMode === 'safe-cards'
                  ? 'Real photos only / zero mockups'
                  : 'Photo mode — verify rights before monetizing',
            inline: true,
          },
          {
            name: `Hook Title (${kit.hookTitle.length}/100 chars)`,
            value: kit.hookTitle,
            inline: false,
          },
          {
            name: `Tags & Hashtags (${kit.hashtagsAndKeywords.length}/500 chars)`,
            value: `\`\`\`\n${kit.hashtagsAndKeywords}\n\`\`\``,
            inline: false,
          },
          {
            name: 'Thumbnail Prompt 1',
            value: kit.thumbnailPrompts[0].slice(0, 1000),
            inline: false,
          },
          {
            name: 'Thumbnail Prompt 2',
            value: kit.thumbnailPrompts[1].slice(0, 1000),
            inline: false,
          },
        ],
        footer: {
          text: '100% Free Pipeline · CapCut Voice / Edge-TTS + Procedural Audio + Remotion',
        },
        timestamp: new Date().toISOString(),
      },
    ],
  };

  const res = await fetch(webhookUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Discord webhook failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  return { status: res.status };
}

export interface DiscordScriptReadyPayload {
  webhookUrl: string;
  listings: PropertyListing[];
  totalWords: number;
  estimatedMinutes: number;
  chunkCount?: number;
  srtUrl?: string;
  scriptUrl?: string;
  uploadInboxUrl?: string;
  settings?: Partial<StudioSettings>;
}

export async function sendDiscordScriptReadyAlert(
  payload: DiscordScriptReadyPayload,
): Promise<{ status: number }> {
  const {
    webhookUrl,
    listings,
    totalWords,
    estimatedMinutes,
    chunkCount,
    srtUrl,
    scriptUrl,
    uploadInboxUrl,
    settings,
  } = payload;

  if (!isValidDiscordWebhookUrl(webhookUrl)) {
    throw new Error(
      'DISCORD_WEBHOOK_URL must be a valid https://discord.com/api/webhooks/... URL.',
    );
  }

  const unoccupiedCount = listings.filter(
    (l) => l.occupancyStatus === 'Unoccupied',
  ).length;
  const channel = settings?.brokerageName || 'PinoyForeclose Studio';

  const stepsLines = [
    srtUrl
      ? `1. Download **[data/capcut_script.srt](${srtUrl})** (all **<500 char** chunks auto-split!)`
      : '1. Download `data/capcut_script.srt` (every cue is already **<500 chars**!).',
    scriptUrl
      ? `   *(Backup copy-paste text: [capcut_script.txt](${scriptUrl}))*`
      : '',
    '2. In **CapCut**, click **Import file** → select `.srt` → generate voice for the split blocks → export **1 single MP3**.',
    uploadInboxUrl
      ? `3. Drop that MP3 into [audio-inbox/](${uploadInboxUrl}) — **Stage 2** will auto-sync with Whisper, render 720p/24fps, and send your final MP4 link here!`
      : '3. Upload that MP3 into **`audio-inbox/`** — **Stage 2** will auto-sync, render 720p/24fps, and ping you here!',
  ].filter(Boolean);

  const body = {
    username: 'PinoyForeclose Studio',
    content: `Stage 1 Ready: Your weekly CapCut voiceover script (**${chunkCount ?? '?'} chunks**, all <500 chars) for **${listings.length} properties** is ready!`,
    embeds: [
      {
        title: `${channel} — CapCut Script Ready (Intro + ${listings.length} Listings + Outro)`,
        description: stepsLines.join('\n'),
        color: 0x059669,
        fields: [
          {
            name: 'CapCut Chunks (<500 chars)',
            value: chunkCount ? `${chunkCount} copy-ready chunks` : `${listings.length} listings`,
            inline: true,
          },
          {
            name: 'Script Length',
            value: `${totalWords} words (~${estimatedMinutes} mins)`,
            inline: true,
          },
          {
            name: 'Listings',
            value: `${listings.length} total (${unoccupiedCount} unoccupied)`,
            inline: true,
          },
        ],
        footer: {
          text: 'Stage 1 of 2 · Drop 1 exported MP3 into audio-inbox/ to auto-render your 720p video',
        },
        timestamp: new Date().toISOString(),
      },
    ],
  };

  const res = await fetch(webhookUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Discord webhook failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  return { status: res.status };
}

async function runCli(): Promise<void> {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL?.trim();
  if (!webhookUrl) {
    console.log('[Discord] DISCORD_WEBHOOK_URL is unset. Skipping alert.');
    return;
  }

  const batchPath = path.resolve(process.cwd(), 'data', 'current_batch.json');
  const raw = await fs.readFile(batchPath, 'utf-8');
  const listings = JSON.parse(raw) as PropertyListing[];

  let videoUrl = process.env.VIDEO_DOWNLOAD_URL?.trim();
  if (!videoUrl) {
    try {
      const latestUrl = await fs.readFile(
        path.resolve(process.cwd(), 'out', 'video_url.txt'),
        'utf-8',
      );
      videoUrl = latestUrl.trim();
    } catch {
      videoUrl = '';
    }
  }

  await sendDiscordVideoAlert({
    webhookUrl,
    listings,
    videoUrl: videoUrl || undefined,
    visualMode: 'safe-cards',
  });
  console.log('[Discord] Alert sent successfully.');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runCli().catch((err) => {
    console.error('[Discord] Fatal error:', err);
    process.exit(1);
  });
}
