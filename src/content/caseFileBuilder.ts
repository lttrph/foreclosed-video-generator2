import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import {
  estimateMonthlyAmortization,
  getDiscountPercent,
  getRealListingImagePath,
} from '../remotion/theme.js';
import {
  getPricePerSqm,
  type PropertyListing,
  type ReelAngle,
  type ReelPlan,
} from '../scraper/types.js';

const ROOT = process.cwd();
const DATA_DIR = path.resolve(ROOT, 'data');
const ALL_SCRAPED_PATH = path.join(DATA_DIR, 'all_scraped_listings.json');
const CURRENT_BATCH_PATH = path.join(DATA_DIR, 'current_batch.json');
const WEEKLY_REELS_PATH = path.join(DATA_DIR, 'weekly_reels.json');
const FPS = 24;
const WORDS_PER_SECOND = 2.75; // Kore reads natural Taglish ~165 wpm
const MAX_REELS_PER_RUN = 7;

interface AngleSlot {
  slotIndex: number;
  caseLabel: string; // Evergreen badge — NO day names!
  angle: ReelAngle;
  angleTitle: string;
  score: (item: PropertyListing) => number;
}

export function hasVerifiedRealPhoto(item: PropertyListing): boolean {
  if (item.hasRealPhoto && getRealListingImagePath(item.imageUrl)) return true;
  if (Array.isArray(item.galleryImages) && item.galleryImages.length > 0) {
    return item.galleryImages.some((u) => Boolean(getRealListingImagePath(u)));
  }
  return Boolean(getRealListingImagePath(item.imageUrl));
}

const ANGLE_SLOTS: AngleSlot[] = [
  {
    slotIndex: 0,
    caseLabel: 'CASE #01',
    angle: 'lowest-bid',
    angleTitle: 'PINAKAMURANG ENTRY',
    score: (item) => Math.max(0, 400 - item.minimumBidPrice / 15000),
  },
  {
    slotIndex: 1,
    caseLabel: 'CASE #02',
    angle: 'biggest-discount',
    angleTitle: 'MALAKING DISCOUNT',
    score: (item) => (getDiscountPercent(item) ?? 0) * 12,
  },
  {
    slotIndex: 2,
    caseLabel: 'CASE #03',
    angle: 'ready-to-move',
    angleTitle: 'UNOCCUPIED PICK',
    score: (item) =>
      (item.occupancyStatus === 'Unoccupied' ? 280 : 0) +
      (getDiscountPercent(item) ?? 0) * 4,
  },
  {
    slotIndex: 3,
    caseLabel: 'CASE #04',
    angle: 'condo-steal',
    angleTitle: 'CONDO STEAL',
    score: (item) =>
      (/condo/i.test(item.propertyType) ? 320 : 0) +
      (getDiscountPercent(item) ?? 0) * 3,
  },
  {
    slotIndex: 4,
    caseLabel: 'CASE #05',
    angle: 'lot-play',
    angleTitle: 'LOT INVESTMENT',
    score: (item) =>
      (/lot only|vacant lot|^lot$/i.test(item.propertyType) ? 320 : 0) +
      (item.lotAreaSqm && item.lotAreaSqm > 120 ? 120 : 0),
  },
  {
    slotIndex: 5,
    caseLabel: 'CASE #06',
    angle: 'metro-pick',
    angleTitle: 'METRO MANILA PICK',
    score: (item) =>
      (item.location.region === 'Metro Manila' ? 320 : 0) +
      (item.occupancyStatus === 'Unoccupied' ? 80 : 0),
  },
  {
    slotIndex: 6,
    caseLabel: 'CASE #07',
    angle: 'red-flag-audit',
    angleTitle: 'RED-FLAG AUDIT',
    score: (item) =>
      item.occupancyStatus === 'Occupied'
        ? 360
        : item.occupancyStatus === 'Unknown'
          ? 140
          : 40,
  },
];

function getStampForListing(
  angle: ReelAngle,
  listing: PropertyListing,
): { label: string; color: ReelPlan['stampColor'] } {
  const discount = getDiscountPercent(listing);
  if (angle === 'red-flag-audit' || listing.occupancyStatus === 'Occupied') {
    return {
      label:
        listing.occupancyStatus === 'Occupied'
          ? 'OCCUPIED · VERIFY'
          : 'VERIFY BEFORE BID',
      color: 'crimson',
    };
  }
  if (angle === 'biggest-discount' && discount && discount >= 10) {
    return { label: `-${discount}% BELOW MARKET`, color: 'emerald' };
  }
  if (listing.occupancyStatus === 'Unoccupied') {
    return { label: 'UNOCCUPIED', color: 'emerald' };
  }
  if (discount && discount >= 20) {
    return { label: `-${discount}% EST. VALUE`, color: 'emerald' };
  }
  return { label: 'VERIFY OCCUPANCY', color: 'amber' };
}

function getHonestCatch(listing: PropertyListing): string {
  if (listing.occupancyStatus === 'Occupied') {
    return 'Occupied pa ang unit — may eviction/settlement cost at timeline bago mag-move in. As-Is, Where-Is!';
  }
  if (listing.occupancyStatus === 'Unknown') {
    return 'Hindi pa confirmed ang occupancy — mag-ocular inspection at i-check ang TCT, RPT arrears, at HOA dues.';
  }
  return 'Unoccupied ayon sa listing, pero As-Is Where-Is pa rin — i-verify ang repair budget, unpaid tax, at title status.';
}

function getHookLine(angle: ReelAngle, listing: PropertyListing): string {
  const price = `₱${Math.round(listing.minimumBidPrice).toLocaleString('en-PH')}`;
  const discount = getDiscountPercent(listing);
  switch (angle) {
    case 'lowest-bid':
      return `${price} na lang ang minimum bid sa ${listing.location.city}!`;
    case 'biggest-discount':
      return discount
        ? `Nasa ${discount}% BELOW market value daw ito sa ${listing.location.city}!`
        : `Malaking markdown ba talaga itong ${listing.location.city} foreclosed unit?`;
    case 'ready-to-move':
      return `UNOCCUPIED ${listing.propertyType} sa ${listing.location.city} — sulit ba?`;
    case 'condo-steal':
      return `Foreclosed condo sa ${listing.location.city} for ${price} — bili o pass?`;
    case 'lot-play':
      return `Murang lupa sa ${listing.location.province} — smart investment o sakit ng ulo?`;
    case 'metro-pick':
      return `Metro Manila foreclosed deal sa ${listing.location.city}: ${price}!`;
    case 'red-flag-audit':
      return `HUWAG MAG-BID bago mo makita itong red flag sa ${listing.location.city}!`;
  }
}

export function buildFallbackCaseFileScript(
  slot: AngleSlot,
  listing: PropertyListing,
  funnel: { totalScanned: number; photoVerified: number },
): string {
  const srcName = listing.source === 'Pag-IBIG' ? 'Pag-IBIG Fund' : listing.source;
  const price = Math.round(listing.minimumBidPrice).toLocaleString('en-PH');
  const ppsqm = getPricePerSqm(listing);
  const monthly = estimateMonthlyAmortization(listing.minimumBidPrice).toLocaleString('en-PH');
  const discount = getDiscountPercent(listing);
  const areaPhrase =
    listing.floorAreaSqm && listing.floorAreaSqm > 0
      ? `${listing.floorAreaSqm} square meters floor area`
      : listing.lotAreaSqm && listing.lotAreaSqm > 0
        ? `${listing.lotAreaSqm} square meters lot area`
        : 'confirm exact area sa official sheet';
  const mktPhrase =
    listing.estimatedMarketValue && discount
      ? `Nasa ${Math.round(listing.estimatedMarketValue).toLocaleString('en-PH')} pesos ang estimated market value, kaya may around ${discount} percent discount ka.`
      : 'I-compare ito sa current zonal at market value sa paligid bago mag-offer.';
  const psmPhrase = ppsqm
    ? `Lumalabas na ${ppsqm.toLocaleString('en-PH')} pesos per square meter.`
    : '';
  const deadlinePhrase = listing.biddingDeadline
    ? `Deadline ng submission: ${listing.biddingDeadline}.`
    : 'I-confirm agad ang active bidding cutoff sa official portal.';

  const occLine =
    listing.occupancyStatus === 'Occupied'
      ? 'Pero heto ang malaking catch: OCCUPIED pa ang property! Ibig sabihin, ikaw ang haharap sa settlement o turnover timeline bago ka makalipat.'
      : listing.occupancyStatus === 'Unoccupied'
        ? 'Magandang senyales: nakalista itong UNOCCUPIED, kaya mas mabilis ang ocular at turnover — pero i-check pa rin ang totoong condition ng bubong at pader.'
        : 'Paalala lang: verify occupancy pa ito. Huwag kang mag-bid nang nakapikit — puntahan muna ang barangay at actual unit.';

  return [
    `Sa ${funnel.totalScanned} foreclosed properties na na-scan natin, ${funnel.photoVerified} lang ang may totoong listing photo — at heto ang isa para sa ${slot.angleTitle}.`,
    `Bili o Pass? Tingnan natin itong ${listing.propertyType} sa ${listing.location.city}, ${listing.location.province} mula sa ${srcName}.`,
    `Heto ang actual listing photo mula mismo sa ${srcName} — walang fake house mockup.`,
    `Heto ang official receipt ng listing: ${areaPhrase}, minimum bid ${price} pesos. ${psmPhrase}`,
    `Tingnan natin ang reality-check math. ${mktPhrase} Kung financed ng twenty years after twenty percent down payment, nasa around ${monthly} pesos kada buwan ang estimate.`,
    `${occLine} Tandaan, sold As-Is Where-Is ito, kaya isama sa budget ang unpaid real property tax, HOA dues, at transfer fees. ${deadlinePhrase}`,
    `So ano ang hatol mo — BILI O PASS? I-comment sa baba kung kukunin mo ito sa ${price} pesos, at i-follow ang Prime Asset Realty PH para sa mas maraming real foreclosed case files!`,
  ]
    .filter(Boolean)
    .join(' ');
}

function estimateFrames(script: string): { seconds: number; frames: number } {
  const words = script.trim().split(/\s+/).filter(Boolean).length;
  const seconds = Math.max(45, Math.min(92, Number((words / WORDS_PER_SECOND).toFixed(1))));
  return { seconds, frames: Math.ceil((seconds + 0.8) * FPS) };
}

async function generateScriptsInSingleCall(
  selected: Array<{ slot: AngleSlot; listing: PropertyListing }>,
  funnel: { totalScanned: number; photoVerified: number },
): Promise<Map<number, string>> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const out = new Map<number, string>();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || selected.length === 0) {
    return out;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const summaryLines = selected.map(({ slot, listing }) => {
      const disc = getDiscountPercent(listing);
      const ppsqm = getPricePerSqm(listing);
      const monthly = estimateMonthlyAmortization(listing.minimumBidPrice);
      return [
        `INDEX ${slot.slotIndex} (${slot.caseLabel} - ${slot.angleTitle})`,
        `Source: ${listing.source} | Type: ${listing.propertyType}`,
        `Location: ${listing.location.city}, ${listing.location.province} (${listing.location.region ?? 'PH'})`,
        `Area: lot ${listing.lotAreaSqm ?? 'N/A'} sqm, floor ${listing.floorAreaSqm ?? 'N/A'} sqm`,
        `Min Bid: PHP ${listing.minimumBidPrice.toLocaleString('en-PH')} | Market Est: ${listing.estimatedMarketValue ? `PHP ${listing.estimatedMarketValue.toLocaleString('en-PH')} (-${disc}%)` : 'N/A'}`,
        `Price/sqm: ${ppsqm ? `PHP ${ppsqm.toLocaleString('en-PH')}` : 'N/A'} | Est 20yr Monthly: PHP ${monthly.toLocaleString('en-PH')}`,
        `Occupancy: ${listing.occupancyStatus} | Deadline: ${listing.biddingDeadline ?? 'Confirm'}`,
      ].join(' | ');
    });

    const prompt = [
      `Write ${selected.length} evergreen investigative Taglish Reel voiceover scripts for our series "BILI O PASS?" by Prime Asset Realty PH.`,
      `Funnel stat: ${funnel.totalScanned} scanned listings -> ${funnel.photoVerified} photo-verified -> 1 spotlight per video.`,
      `IMPORTANT: NEVER mention any day of the week (no Monday, Tuesday, etc., no "araw-araw", no "ngayong linggo") because these Reels are uploaded on random days!`,
      `Each script must be 190 to 215 words (about 70-78 seconds spoken), punchy, honest, fast-paced:`,
      `Beat 1: Hook + funnel ("Sa X na na-scan natin, Y lang ang may totoong photo... Bili o Pass?")`,
      `Beat 2: Location + real listing photo reveal`,
      `Beat 3: Receipt numbers (Min Bid, area, price/sqm)`,
      `Beat 4: Reality-check math (discount vs est market value, 20-yr monthly amort)`,
      `Beat 5: Honest catch / red flag (As-Is Where-Is, occupancy warning, unpaid taxes/HOA dues, deadline)`,
      `Beat 6: Verdict CTA ("Comment BILI o PASS sa baba! Follow Prime Asset Realty PH.")`,
      `Rules: Plain spoken Taglish only inside each script (no markdown, no hashtags, no emojis, no broker name/license/phone/email).`,
      `Return STRICT JSON array of ${selected.length} objects: [{"slotIndex": 0, "script": "..."}, ...].`,
      '',
      ...summaryLines,
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'You are a sharp Philippine real estate investigative Reel writer crafting evergreen, natural Taglish scripts for Prime Asset Realty PH. Never mention days of the week. Output valid JSON array only.',
      store: false,
    });

    const raw = (interaction.output_text ?? '').trim();
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as Array<{ slotIndex?: number; script?: string }>;
      for (const row of parsed) {
        if (
          typeof row.slotIndex === 'number' &&
          typeof row.script === 'string' &&
          row.script.trim().split(/\s+/).length >= 90
        ) {
          out.set(row.slotIndex, row.script.trim());
        }
      }
      console.log(`[CaseFile] Generated ${out.size}/${selected.length} evergreen scripts in 1 Gemini call.`);
    }
  } catch (err) {
    console.warn(`[CaseFile] Gemini batched script call skipped (${(err as Error).message}); using built-in evergreen Taglish scripts.`);
  }

  return out;
}

async function readListingsSource(): Promise<PropertyListing[]> {
  try {
    const rawAll = await fs.readFile(ALL_SCRAPED_PATH, 'utf-8');
    const parsedAll = JSON.parse(rawAll) as PropertyListing[];
    if (Array.isArray(parsedAll) && parsedAll.length > 0) return parsedAll;
  } catch {
    // Fall back to current_batch.json
  }
  const batchRaw = await fs.readFile(CURRENT_BATCH_PATH, 'utf-8');
  return JSON.parse(batchRaw) as PropertyListing[];
}

export async function buildWeeklyReels(): Promise<ReelPlan[]> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const listings = await readListingsSource();

  if (listings.length === 0) {
    throw new Error('No scraped listings found. Run scraper first.');
  }

  // STRICT REAL-PHOTO GATE: never generate a Reel for a listing without an actual listing photo!
  const requireRealPhoto = process.env.ALLOW_PHOTOLESS_REELS !== 'true';
  const photoListings = listings.filter(hasVerifiedRealPhoto);
  const totalScanned = listings.length;
  const funnel = { totalScanned, photoVerified: photoListings.length, spotlight: 1 };

  const eligible = requireRealPhoto ? photoListings : listings;
  if (eligible.length === 0) {
    await fs.writeFile(WEEKLY_REELS_PATH, '[]', 'utf-8');
    console.log(
      `[CaseFile] 0/${totalScanned} listings have verified real house photos. Strictly skipping Reel generation (no fake/photoless Reels created!). Full listing inventory is still exported to Excel.`,
    );
    return [];
  }

  const countToBuild = Math.min(MAX_REELS_PER_RUN, eligible.length);
  const usedIds = new Set<string>();
  const selected: Array<{ slot: AngleSlot; listing: PropertyListing }> = [];

  for (let i = 0; i < countToBuild; i += 1) {
    const slot = ANGLE_SLOTS[i];
    const candidates = eligible.filter((item) => !usedIds.has(item.id));
    if (candidates.length === 0) break;
    const ranked = [...candidates].sort((a, b) => slot.score(b) - slot.score(a));
    const chosen = ranked[0];
    usedIds.add(chosen.id);
    selected.push({ slot, listing: chosen });
  }

  const aiScripts = await generateScriptsInSingleCall(selected, funnel);

  const reels: ReelPlan[] = selected.map(({ slot, listing }, idx) => {
    const caseCode = String(idx + 1).padStart(2, '0');
    const narrationScript =
      aiScripts.get(slot.slotIndex) ?? buildFallbackCaseFileScript(slot, listing, funnel);
    const stamp = getStampForListing(slot.angle, listing);
    const est = estimateFrames(narrationScript);

    return {
      id: `case-${caseCode}-${slot.angle}`,
      dayIndex: idx,
      dayLabel: `#${caseCode}`,
      dayName: `Case File #${caseCode}`,
      angle: slot.angle,
      angleTitle: slot.angleTitle,
      hookLine: getHookLine(slot.angle, listing),
      stampLabel: stamp.label,
      stampColor: stamp.color,
      verdictQuestion: `BILI O PASS sa ${listing.location.city}?`,
      honestCatch: getHonestCatch(listing),
      funnelCounts: funnel,
      listing,
      narrationScript,
      audioDurationSeconds: est.seconds,
      durationInFrames: est.frames,
    };
  });

  await fs.writeFile(WEEKLY_REELS_PATH, JSON.stringify(reels, null, 2), 'utf-8');
  const totalWords = reels.reduce(
    (sum, r) => sum + r.narrationScript.split(/\s+/).filter(Boolean).length,
    0,
  );
  console.log(
    `[CaseFile] Saved ${reels.length} evergreen REAL-PHOTO Reels to data/weekly_reels.json (${photoListings.length}/${totalScanned} total listings had real photos, ${totalWords} words total).`,
  );
  return reels;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  buildWeeklyReels().catch((err) => {
    console.error('[CaseFile] Fatal error:', err);
    process.exit(1);
  });
}
