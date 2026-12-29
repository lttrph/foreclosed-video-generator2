import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_STUDIO_SETTINGS,
  getPricePerSqm,
  getTotalDurationFrames,
  type OccupancyStatus,
  type PropertyListing,
  type PropertySource,
  type ReelPlan,
  type SeenIdsState,
  type StudioSettings,
} from './src/scraper/types.ts';
import {
  isValidDiscordWebhookUrl,
  sendDiscordVideoAlert,
} from './src/utils/discordNotifier.ts';
import { buildCapCutScriptPackage } from './src/content/capcutScript.ts';
import { buildWeeklyReels } from './src/content/caseFileBuilder.ts';
import { generateMasterExcel } from './src/content/excelExporter.ts';
import {
  generateAllVoiceoverClips,
  generateWeeklyReelsVoiceover,
  type VoiceoverManifest,
} from './src/content/geminiTts.ts';

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const CURRENT_BATCH_PATH = path.join(DATA_DIR, 'current_batch.json');
const SEEN_IDS_PATH = path.join(DATA_DIR, 'seen_ids.json');
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');

const ALLOWED_PIPELINE_FILES = [
  '.github/workflows/auto-generate-video.yml',
  'audio-inbox/README.md',
  'src/scraper/types.ts',
  'src/scraper/pagibig.ts',
  'src/scraper/banks.ts',
  'src/scraper/index.ts',
  'src/content/scriptGenerator.ts',
  'src/content/caseFileBuilder.ts',
  'src/content/excelExporter.ts',
  'src/content/capcutScript.ts',
  'src/content/exportCapCutScript.ts',
  'src/content/alignVoiceover.ts',
  'src/content/align_voiceover.py',
  'src/content/pronunciation.ts',
  'src/content/ttsGenerator.ts',
  'src/content/geminiTts.ts',
  'src/content/renderShorts.ts',
  'src/content/ambientGenerator.ts',
  'src/content/sfxGenerator.ts',
  'src/data/philippinesMap.ts',
  'src/components/PhilippinesZoomMap.tsx',
  'src/remotion/index.ts',
  'src/remotion/theme.ts',
  'src/remotion/Root.tsx',
  'src/remotion/MainVideo.tsx',
  'src/remotion/components/IntroSlide.tsx',
  'src/remotion/components/TopDealsSlide.tsx',
  'src/remotion/components/ChapterSlide.tsx',
  'src/remotion/components/PropertyCard.tsx',
  'src/remotion/components/ComparisonSlide.tsx',
  'src/remotion/components/OutroSlide.tsx',
  'src/remotion/components/ShortCard.tsx',
  'src/remotion/components/CaseFileReel.tsx',
  'src/utils/uploader.ts',
  'src/utils/uploadKit.ts',
  'src/utils/discordNotifier.ts',
  'README.md',
  '.env.example',
] as const;

const VALID_SOURCES: PropertySource[] = [
  'Pag-IBIG',
  'BDO',
  'BPI',
  'SecurityBank',
  'PSBank',
  'ChinaBank',
  'RCBC',
  'Metrobank',
  'UnionBank',
  'PNB',
  'EastWest',
  'ForeclosurePH',
  'Lamudi',
  'OnePropertee',
];
const VALID_OCCUPANCY: OccupancyStatus[] = ['Occupied', 'Unoccupied', 'Unknown'];

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function readJson<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(filePath: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

function sanitizeUrl(url: string | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/images/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function buildTemplateNarration(listing: PropertyListing): string {
  const ppsqm = getPricePerSqm(listing);
  const pricePhrase = ppsqm
    ? `nasa around ${ppsqm.toLocaleString('en-PH')} pesos per square meter`
    : 'sulit na entry pricing';
  const occPhrase =
    listing.occupancyStatus === 'Unoccupied'
      ? 'Unoccupied na ito, kaya mas madali ang turnover para sa flip or rental buyers.'
      : listing.occupancyStatus === 'Occupied'
        ? 'Paalala lang, occupied pa ang unit, kaya isama sa budget ang settlement timeline bago mag-bid.'
        : 'I-check muna ang occupancy status via ocular inspection bago mag-submit ng offer.';
  const deadlinePhrase = listing.biddingDeadline
    ? `I-submit ang formal bid bago ang ${listing.biddingDeadline}.`
    : 'I-confirm ang active submission cutoff sa institution.';

  return `Mula sa ${listing.source}, tingnan natin itong ${listing.propertyType} sa ${listing.location.city}, ${listing.location.province}. Ang minimum bid ay nasa ${listing.minimumBidPrice.toLocaleString('en-PH')} pesos, o ${pricePhrase}. ${occPhrase} ${deadlinePhrase}`;
}

function estimateFramesFromScript(script: string): {
  audioDurationSeconds: number;
  durationInFrames: number;
} {
  const words = script.trim().split(/\s+/).filter(Boolean).length;
  const seconds = Math.max(13, Math.min(22, Number((words / 2.55).toFixed(1))));
  const durationInFrames = Math.ceil((seconds + 1.0) * 24);
  return { audioDurationSeconds: seconds, durationInFrames };
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      hasGeminiKey: Boolean(getGeminiClient()),
      hasGithubDispatch: Boolean(process.env.GH_PAT && process.env.GH_REPO),
      hasDiscordWebhook: Boolean(
        process.env.DISCORD_WEBHOOK_URL &&
          isValidDiscordWebhookUrl(process.env.DISCORD_WEBHOOK_URL),
      ),
      githubRepoConfigured: Boolean(process.env.GH_REPO),
    });
  });

  app.get('/api/batch', async (_req: Request, res: Response) => {
    try {
      const [listings, seenIds, settings] = await Promise.all([
        readJson<PropertyListing[]>(CURRENT_BATCH_PATH, []),
        readJson<SeenIdsState>(SEEN_IDS_PATH, {
          updatedAt: new Date().toISOString(),
          totalTracked: 0,
          ids: [],
        }),
        readJson<StudioSettings>(SETTINGS_PATH, DEFAULT_STUDIO_SETTINGS),
      ]);

      const totalDurationFrames = getTotalDurationFrames(listings);

      res.json({
        listings,
        seenIds,
        settings: { ...DEFAULT_STUDIO_SETTINGS, ...settings },
        metrics: {
          totalScraped: seenIds.totalTracked || seenIds.ids.length,
          batchCount: listings.length,
          unoccupiedCount: listings.filter((l) => l.occupancyStatus === 'Unoccupied').length,
          occupiedCount: listings.filter((l) => l.occupancyStatus === 'Occupied').length,
          unknownCount: listings.filter((l) => l.occupancyStatus === 'Unknown').length,
          totalDurationFrames,
          totalDurationSeconds: Math.round(totalDurationFrames / (settings.fps || 24)),
        },
        capabilities: {
          geminiConfigured: Boolean(getGeminiClient()),
          githubConfigured: Boolean(process.env.GH_PAT && process.env.GH_REPO),
          discordConfigured: Boolean(
            process.env.DISCORD_WEBHOOK_URL &&
              isValidDiscordWebhookUrl(process.env.DISCORD_WEBHOOK_URL),
          ),
          githubWorkflowId: process.env.GH_WORKFLOW_ID || 'auto-generate-video.yml',
          uploadTarget: process.env.UPLOAD_TARGET || 'github-release',
        },
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/batch/property', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<PropertyListing>;
      const source = VALID_SOURCES.includes(body.source as PropertySource)
        ? (body.source as PropertySource)
        : 'Pag-IBIG';
      const occupancyStatus = VALID_OCCUPANCY.includes(body.occupancyStatus as OccupancyStatus)
        ? (body.occupancyStatus as OccupancyStatus)
        : 'Unknown';

      const city = String(body.location?.city ?? '').trim();
      const province = String(body.location?.province ?? '').trim();
      const fullAddress = String(body.location?.fullAddress ?? '').trim() || `${city}, ${province}`;
      const propertyType = String(body.propertyType ?? 'House & Lot').trim();
      const minimumBidPrice = Number(body.minimumBidPrice);

      if (!city || !province || !Number.isFinite(minimumBidPrice) || minimumBidPrice <= 0) {
        res.status(400).json({
          error: 'City, province, and a positive minimum bid price are required.',
        });
        return;
      }

      const [listings, seenIds] = await Promise.all([
        readJson<PropertyListing[]>(CURRENT_BATCH_PATH, []),
        readJson<SeenIdsState>(SEEN_IDS_PATH, {
          updatedAt: new Date().toISOString(),
          totalTracked: 0,
          ids: [],
        }),
      ]);

      const propertyCode =
        String(body.propertyCode ?? '').trim() || `${source.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-6)}`;
      const id =
        body.id && typeof body.id === 'string' && /^[a-zA-Z0-9_-]{4,40}$/.test(body.id)
          ? body.id
          : crypto
              .createHash('sha256')
              .update(`${source}:${propertyCode.toUpperCase()}`)
              .digest('hex')
              .slice(0, 12);

      const narrationScript =
        typeof body.narrationScript === 'string' && body.narrationScript.trim()
          ? body.narrationScript.trim()
          : '';

      const lotAreaSqm =
        body.lotAreaSqm !== null && body.lotAreaSqm !== undefined && Number(body.lotAreaSqm) > 0
          ? Number(body.lotAreaSqm)
          : null;
      const floorAreaSqm =
        body.floorAreaSqm !== null && body.floorAreaSqm !== undefined && Number(body.floorAreaSqm) > 0
          ? Number(body.floorAreaSqm)
          : null;

      const candidate: PropertyListing = {
        id,
        source,
        propertyCode,
        propertyType,
        location: {
          city,
          province,
          region: body.location?.region ?? 'Luzon',
          fullAddress,
        },
        lotAreaSqm,
        floorAreaSqm,
        minimumBidPrice: Math.round(minimumBidPrice),
        estimatedMarketValue:
          body.estimatedMarketValue && Number(body.estimatedMarketValue) > 0
            ? Math.round(Number(body.estimatedMarketValue))
            : null,
        occupancyStatus,
        biddingDeadline: body.biddingDeadline ? String(body.biddingDeadline).trim() : null,
        imageUrl: sanitizeUrl(body.imageUrl),
        sourceUrl: sanitizeUrl(body.sourceUrl) || 'https://www.pagibigfundservices.com/virtualpagibig/AcquiredAssets.aspx',
        scrapedAt: new Date().toISOString(),
        narrationScript,
      };

      const finalScript = narrationScript || buildTemplateNarration(candidate);
      const timing = estimateFramesFromScript(finalScript);
      candidate.narrationScript = finalScript;
      candidate.audioDurationSeconds = timing.audioDurationSeconds;
      candidate.durationInFrames = timing.durationInFrames;

      const existingIdx = listings.findIndex((item) => item.id === id);
      if (existingIdx >= 0) {
        listings[existingIdx] = { ...listings[existingIdx], ...candidate };
      } else {
        listings.unshift(candidate);
      }

      const idSet = new Set(seenIds.ids);
      idSet.add(id);
      const nextSeen: SeenIdsState = {
        updatedAt: new Date().toISOString(),
        totalTracked: idSet.size,
        ids: Array.from(idSet),
      };

      await Promise.all([
        writeJson(CURRENT_BATCH_PATH, listings),
        writeJson(SEEN_IDS_PATH, nextSeen),
      ]);

      res.status(existingIdx >= 0 ? 200 : 201).json({
        listing: candidate,
        totalBatch: listings.length,
        totalTracked: nextSeen.totalTracked,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.put('/api/batch/property/:id', async (req: Request, res: Response) => {
    try {
      const targetId = req.params.id;
      const body = req.body as Partial<PropertyListing>;
      const listings = await readJson<PropertyListing[]>(CURRENT_BATCH_PATH, []);
      const idx = listings.findIndex((item) => item.id === targetId);
      if (idx === -1) {
        res.status(404).json({ error: 'Property not found in current batch.' });
        return;
      }

      const current = listings[idx];
      const nextScript =
        typeof body.narrationScript === 'string'
          ? body.narrationScript.trim()
          : current.narrationScript ?? '';
      const timing = estimateFramesFromScript(nextScript || buildTemplateNarration(current));

      const updated: PropertyListing = {
        ...current,
        narrationScript: nextScript,
        biddingDeadline:
          body.biddingDeadline !== undefined
            ? body.biddingDeadline ? String(body.biddingDeadline).trim() : null
            : current.biddingDeadline,
        occupancyStatus: VALID_OCCUPANCY.includes(body.occupancyStatus as OccupancyStatus)
          ? (body.occupancyStatus as OccupancyStatus)
          : current.occupancyStatus,
        minimumBidPrice:
          body.minimumBidPrice && Number(body.minimumBidPrice) > 0
            ? Math.round(Number(body.minimumBidPrice))
            : current.minimumBidPrice,
        audioDurationSeconds: timing.audioDurationSeconds,
        durationInFrames: timing.durationInFrames,
      };

      listings[idx] = updated;
      await writeJson(CURRENT_BATCH_PATH, listings);
      res.json({ listing: updated });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/batch/property/:id', async (req: Request, res: Response) => {
    try {
      const targetId = req.params.id;
      const listings = await readJson<PropertyListing[]>(CURRENT_BATCH_PATH, []);
      const next = listings.filter((item) => item.id !== targetId);
      if (next.length === listings.length) {
        res.status(404).json({ error: 'Property not found.' });
        return;
      }
      await writeJson(CURRENT_BATCH_PATH, next);
      res.json({ removedId: targetId, remaining: next.length });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/scripts/generate', async (req: Request, res: Response) => {
    try {
      const { propertyId, mode } = req.body as {
        propertyId?: string;
        mode?: 'ai' | 'template';
      };

      const listings = await readJson<PropertyListing[]>(CURRENT_BATCH_PATH, []);
      const targetIndex = listings.findIndex((item) => item.id === propertyId);
      if (targetIndex === -1) {
        res.status(404).json({ error: 'Property not found in current batch.' });
        return;
      }

      const listing = listings[targetIndex];
      let script = '';
      let generatorUsed: 'gemini-helium' | 'template' = 'template';

      if (mode === 'template') {
        script = buildTemplateNarration(listing);
        generatorUsed = 'template';
      } else {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(400).json({
            error:
              'GEMINI_API_KEY is not configured in Settings > Secrets. You can generate a structured template script instead.',
            code: 'GEMINI_KEY_MISSING',
          });
          return;
        }

        const ppsqm = getPricePerSqm(listing);
        const prompt = [
          'Write a warm, natural, conversational Taglish (mix of everyday Filipino and English) voiceover pitch of 45 to 55 words for Philippine real estate buyers and brokers.',
          `Institution: ${listing.source}`,
          `Property Type: ${listing.propertyType}`,
          `Location: ${listing.location.fullAddress}`,
          `Lot Area: ${listing.lotAreaSqm ?? 'N/A'} sqm | Floor Area: ${listing.floorAreaSqm ?? 'N/A'} sqm`,
          `Minimum Bid Price: PHP ${listing.minimumBidPrice.toLocaleString('en-PH')}`,
          `Indicative Price/sqm: ${ppsqm ? `PHP ${ppsqm.toLocaleString('en-PH')}` : 'N/A'}`,
          `Occupancy Status: ${listing.occupancyStatus}`,
          `Bidding Deadline: ${listing.biddingDeadline ?? 'Confirm cutoff'}`,
          'Rules: Mention price per sqm value, give a realistic note or warning on occupancy status, state the bidding deadline, and return plain spoken Taglish only (no markdown, no bullets, no emojis).',
        ].join('\n');

        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: prompt,
          system_instruction:
            'You are a friendly, trustworthy female Philippine real estate host creating smooth Taglish voiceover scripts (45–55 words) with natural pacing.',
          store: false,
        });

        const outputText = interaction.output_text?.trim();
        if (!outputText) {
          res.status(502).json({ error: 'Gemini returned an empty response.' });
          return;
        }
        script = outputText;
        generatorUsed = 'gemini-helium';
      }

      const timing = estimateFramesFromScript(script);
      listings[targetIndex] = {
        ...listing,
        narrationScript: script,
        audioDurationSeconds: timing.audioDurationSeconds,
        durationInFrames: timing.durationInFrames,
      };
      await writeJson(CURRENT_BATCH_PATH, listings);

      res.json({
        listing: listings[targetIndex],
        generatorUsed,
      });
    } catch (err) {
      const message = (err as Error).message || 'Failed to generate narration script.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/audio/manifest', async (_req: Request, res: Response) => {
    try {
      const manifestPath = path.join(DATA_DIR, 'voiceover_manifest.json');
      const manifest = await readJson<VoiceoverManifest>(manifestPath, {
        generatedAt: '',
        fps: 24,
        voice: 'Achernar',
        model: 'gemini-3.8-flash-lite-tts',
        geminiCount: 0,
        edgeFallbackCount: 0,
        cacheHitCount: 0,
        clips: {},
      });
      res.json(manifest);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/reels', async (_req: Request, res: Response) => {
    try {
      const reelsPath = path.join(DATA_DIR, 'weekly_reels.json');
      const reels = await readJson<ReelPlan[]>(reelsPath, []);
      res.json({ reels });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/reels/generate', async (_req: Request, res: Response) => {
    try {
      const reels = await buildWeeklyReels();
      res.json({ ok: true, reels });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message || 'Failed to build weekly Reels.' });
    }
  });

  app.post('/api/audio/generate', async (req: Request, res: Response) => {
    try {
      const { propertyId, target } = (req.body ?? {}) as {
        propertyId?: string;
        target?: 'reels' | 'batch';
      };
      const manifest =
        target === 'reels'
          ? await generateWeeklyReelsVoiceover()
          : await generateAllVoiceoverClips({
              onlyListingId:
                typeof propertyId === 'string' && propertyId.trim()
                  ? propertyId.trim()
                  : undefined,
            });
      res.json({ ok: true, manifest });
    } catch (err) {
      const message = (err as Error).message || 'Voiceover generation failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/settings', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<StudioSettings>;
      const current = await readJson<StudioSettings>(SETTINGS_PATH, DEFAULT_STUDIO_SETTINGS);

      const next: StudioSettings = {
        ...DEFAULT_STUDIO_SETTINGS,
        ...current,
        brokerageName: String(body.brokerageName ?? current.brokerageName).trim().slice(0, 80),
        agentName: String(body.agentName ?? current.agentName).trim().slice(0, 80),
        agentLicense: String(body.agentLicense ?? current.agentLicense).trim().slice(0, 80),
        contactPhone: String(body.contactPhone ?? current.contactPhone).trim().slice(0, 40),
        contactEmail: String(body.contactEmail ?? current.contactEmail).trim().slice(0, 100),
        ctaUrl: sanitizeUrl(body.ctaUrl) || current.ctaUrl,
        videoSubtitle: String(body.videoSubtitle ?? current.videoSubtitle).trim().slice(0, 140),
        ttsEngine: body.ttsEngine === 'openai' ? 'openai' : 'edge-tts',
        edgeVoice: String(body.edgeVoice ?? current.edgeVoice).trim().slice(0, 60),
        ambientVolume: Math.max(0, Math.min(0.4, Number(body.ambientVolume ?? current.ambientVolume))),
        includeProceduralMusic:
          typeof body.includeProceduralMusic === 'boolean'
            ? body.includeProceduralMusic
            : current.includeProceduralMusic ?? true,
        visualMode:
          body.visualMode === 'downloaded-photos' ? 'downloaded-photos' : 'safe-cards',
        targetRegions:
          Array.isArray(body.targetRegions) && body.targetRegions.length > 0
            ? body.targetRegions.filter((r): r is StudioSettings['targetRegions'][number] =>
                ['Metro Manila', 'Luzon', 'Visayas', 'Mindanao'].includes(r),
              )
            : current.targetRegions,
        targetBatchSize: Math.max(10, Math.min(40, Math.round(Number(body.targetBatchSize ?? current.targetBatchSize)))),
      };

      await writeJson(SETTINGS_PATH, next);
      res.json({ settings: next });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/github/dispatch', async (req: Request, res: Response) => {
    try {
      const ghPat = process.env.GH_PAT?.trim();
      const ghRepo = process.env.GH_REPO?.trim();
      const workflowId = process.env.GH_WORKFLOW_ID?.trim() || 'auto-generate-video.yml';
      const ref = process.env.GH_REF?.trim() || 'main';

      if (!ghPat || !ghRepo) {
        res.status(400).json({
          error:
            'Configure GH_PAT and GH_REPO in Settings > Secrets to dispatch the GitHub Actions workflow directly from this dashboard.',
          code: 'GITHUB_SECRETS_MISSING',
        });
        return;
      }

      if (!/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(ghRepo)) {
        res.status(400).json({ error: 'GH_REPO must follow owner/repository format.' });
        return;
      }

      const { uploadTarget = 'github-release' } = req.body as {
        ttsEngine?: string;
        uploadTarget?: string;
      };

      const safeUpload = ['github-release', 'gdrive', 'artifact'].includes(uploadTarget)
        ? uploadTarget
        : 'github-release';

      const ghRes = await fetch(
        `https://api.github.com/repos/${ghRepo}/actions/workflows/${encodeURIComponent(workflowId)}/dispatches`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ghPat}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ref,
            inputs: {
              upload_target: safeUpload,
            },
          }),
        },
      );

      if (!ghRes.ok) {
        const text = await ghRes.text();
        res.status(ghRes.status).json({
          error: `GitHub API returned ${ghRes.status}: ${text.slice(0, 240)}`,
        });
        return;
      }

      res.json({
        dispatched: true,
        repository: ghRepo,
        workflowId,
        ref,
        inputs: { upload_target: safeUpload },
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/discord/notify', async (req: Request, res: Response) => {
    try {
      const webhookUrl = process.env.DISCORD_WEBHOOK_URL?.trim();
      if (!webhookUrl) {
        res.status(400).json({
          error:
            'Configure DISCORD_WEBHOOK_URL in Settings > Secrets (or GitHub Repository Secrets) to send video alerts to your Discord channel.',
          code: 'DISCORD_WEBHOOK_MISSING',
        });
        return;
      }

      const { videoUrl } = req.body as { videoUrl?: string };
      const safeVideoUrl = videoUrl ? sanitizeUrl(videoUrl) : undefined;

      const [listings, settings] = await Promise.all([
        readJson<PropertyListing[]>(CURRENT_BATCH_PATH, []),
        readJson<StudioSettings>(SETTINGS_PATH, DEFAULT_STUDIO_SETTINGS),
      ]);

      await sendDiscordVideoAlert({
        webhookUrl,
        listings,
        videoUrl: safeVideoUrl || undefined,
        visualMode: settings.visualMode ?? 'safe-cards',
        fps: settings.fps || 24,
        settings,
      });

      res.json({ sent: true, count: listings.length });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/pipeline/files', (_req: Request, res: Response) => {
    res.json({ files: ALLOWED_PIPELINE_FILES });
  });

  app.get('/api/pipeline/file', async (req: Request, res: Response) => {
    try {
      const requested = String(req.query.path ?? '');
      if (
        !ALLOWED_PIPELINE_FILES.includes(
          requested as (typeof ALLOWED_PIPELINE_FILES)[number],
        )
      ) {
        res.status(403).json({ error: 'File is not in the readable pipeline allowlist.' });
        return;
      }

      const resolved = path.resolve(ROOT_DIR, requested);
      if (!resolved.startsWith(ROOT_DIR + path.sep)) {
        res.status(403).json({ error: 'Invalid file path.' });
        return;
      }

      const content = await fs.readFile(resolved, 'utf-8');
      res.json({ path: requested, content });
    } catch (err) {
      res.status(404).json({ error: `Unable to read file: ${(err as Error).message}` });
    }
  });

  app.get('/api/export/:target', async (req: Request, res: Response) => {
    const target = req.params.target;
    if (target === 'batch') {
      const data = await readJson(CURRENT_BATCH_PATH, []);
      res.setHeader('Content-Disposition', 'attachment; filename="current_batch.json"');
      res.json(data);
      return;
    }
    if (target === 'seen') {
      const data = await readJson(SEEN_IDS_PATH, { ids: [], totalTracked: 0 });
      res.setHeader('Content-Disposition', 'attachment; filename="seen_ids.json"');
      res.json(data);
      return;
    }
    if (target === 'capcut-script') {
      const [listings, settings] = await Promise.all([
        readJson<PropertyListing[]>(CURRENT_BATCH_PATH, []),
        readJson<StudioSettings>(SETTINGS_PATH, DEFAULT_STUDIO_SETTINGS),
      ]);
      const pkg = buildCapCutScriptPackage(listings, settings);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="capcut_script_chunks.txt"');
      res.send(`${pkg.chunkedPlainText}\n`);
      return;
    }
    if (target === 'capcut-srt') {
      const [listings, settings] = await Promise.all([
        readJson<PropertyListing[]>(CURRENT_BATCH_PATH, []),
        readJson<StudioSettings>(SETTINGS_PATH, DEFAULT_STUDIO_SETTINGS),
      ]);
      const pkg = buildCapCutScriptPackage(listings, settings);
      res.setHeader('Content-Type', 'application/x-subrip; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="capcut_script.srt"');
      res.send(`${pkg.srtText}\n`);
      return;
    }
    if (target === 'excel') {
      try {
        const result = await generateMasterExcel();
        res.download(result.path, 'PH-Foreclosed-Master-List.xlsx');
      } catch (err) {
        res.status(500).json({ error: (err as Error).message || 'Failed to generate Excel workbook.' });
      }
      return;
    }
    res.status(404).json({ error: 'Unknown export target.' });
  });

  // Mount Vite middleware in development or serve built dist/ in production.
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PinoyForeclose Studio running on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
