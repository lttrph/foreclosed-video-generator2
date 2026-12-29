import fs from 'node:fs/promises';
import path from 'node:path';
import { scrapePagibig } from './pagibig.js';
import { scrapeBanks } from './banks.js';
import type { PropertyListing, SeenIdsState } from './types.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SEEN_IDS_PATH = path.join(DATA_DIR, 'seen_ids.json');
const CURRENT_BATCH_PATH = path.join(DATA_DIR, 'current_batch.json');

const TARGET_BATCH_SIZE = 30;
const DEFAULT_SLIDE_FRAMES = 432; // ~18 seconds @ 24fps -> 30 * 18s = 9m00s

async function readJsonFile<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function run(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });

  const seenState = await readJsonFile<SeenIdsState>(SEEN_IDS_PATH, {
    updatedAt: new Date().toISOString(),
    totalTracked: 0,
    ids: [],
  });
  const seenSet = new Set<string>(seenState.ids);

  console.log(`[Scraper] Starting weekly run. Seen IDs tracked: ${seenSet.size}`);

  const [pagibigListings, bankListings] = await Promise.all([
    scrapePagibig({
      regions: ['Metro Manila', 'Luzon', 'Visayas', 'Mindanao'],
      maxTranches: 4,
      maxListings: 60,
      delayMs: 1500,
    }).catch((err) => {
      console.warn('[Scraper] Pag-IBIG scrape encountered an error:', err);
      return [] as PropertyListing[];
    }),
    scrapeBanks(20).catch((err) => {
      console.warn('[Scraper] Banks scrape encountered an error:', err);
      return [] as PropertyListing[];
    }),
  ]);

  const combined = [...pagibigListings, ...bankListings];
  const uniqueBatchMap = new Map<string, PropertyListing>();

  for (const item of combined) {
    if (seenSet.has(item.id) || uniqueBatchMap.has(item.id)) continue;
    uniqueBatchMap.set(item.id, {
      ...item,
      durationInFrames: item.durationInFrames ?? DEFAULT_SLIDE_FRAMES,
    });
  }

  // Prioritize verified real-photo listings first (essential for Reels), then unoccupied, then price.
  const rankedNewListings = Array.from(uniqueBatchMap.values()).sort((a, b) => {
    const photoScore = (item: PropertyListing) => {
      if ((item.galleryImages?.length ?? 0) >= 2) return 3;
      if (item.hasRealPhoto || (item.galleryImages?.length ?? 0) === 1) return 2;
      if (item.imageUrl && /^\/?images\/|^https?:\/\//i.test(item.imageUrl)) return 1;
      return 0;
    };
    const photoDiff = photoScore(b) - photoScore(a);
    if (photoDiff !== 0) return photoDiff;

    const occScore = (s: PropertyListing['occupancyStatus']) =>
      s === 'Unoccupied' ? 2 : s === 'Unknown' ? 1 : 0;
    const occDiff = occScore(b.occupancyStatus) - occScore(a.occupancyStatus);
    if (occDiff !== 0) return occDiff;
    return a.minimumBidPrice - b.minimumBidPrice;
  });

  const selectedBatch = rankedNewListings.slice(0, TARGET_BATCH_SIZE);

  if (selectedBatch.length === 0) {
    console.log(
      '[Scraper] No brand-new properties detected this run. Keeping existing current_batch.json intact.',
    );
    return;
  }

  for (const listing of selectedBatch) {
    seenSet.add(listing.id);
  }

  const nextSeenState: SeenIdsState = {
    updatedAt: new Date().toISOString(),
    totalTracked: seenSet.size,
    ids: Array.from(seenSet),
  };

  await fs.writeFile(CURRENT_BATCH_PATH, JSON.stringify(selectedBatch, null, 2));
  await fs.writeFile(SEEN_IDS_PATH, JSON.stringify(nextSeenState, null, 2));

  console.log(
    `[Scraper] Saved ${selectedBatch.length} new properties to data/current_batch.json (total seen: ${nextSeenState.totalTracked}).`,
  );
}

run().catch((err) => {
  console.error('[Scraper] Fatal error:', err);
  process.exit(1);
});
