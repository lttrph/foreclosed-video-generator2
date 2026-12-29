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
const CURRENT_BATCH_PATH = path.join(DATA_DIR, 'current_batch.json');
const WEEKLY_REELS_PATH = path.join(DATA_DIR, 'weekly_reels.json');
const FPS = 24;
const WORDS_PER_SECOND = 2.75; // Kore speaks natural Taglish ~165 wpm

interface AngleSlot {
  dayIndex: number;
  dayLabel: string;
  dayName: string;
  angle: ReelAngle;
  angleTitle: string;
  score: (item: PropertyListing, all: PropertyListing[]) => number;
}

function hasVerifiedPhoto(item: PropertyListing): boolean {
  if (item.hasRealPhoto) return true;
  if ((item.galleryImages?.length ?? 0) > 0) {
    return item.galleryImages!.some((u) => Boolean(getRealListingImagePath(u)));
  }
  return Boolean(getRealListingImagePath(item.imageUrl));
}

const ANGLE_SLOTS: AngleSlot[] = [
  {
    dayIndex: 0,
    dayLabel: 'MON',
    dayName: 'Monday',
    angle: 'lowest-bid',
    angleTitle: 'PINAKAMURANG ENTRY',
    score: (item) =>
      (hasVerifiedPhoto(item) ? 500 : 0) +
      Math.max(0, 400 - item.minimumBidPrice / 15000),
  },
  {
    dayIndex: 1,
    dayLabel: 'TUE',
    dayName: 'Tuesday',
    angle: 'biggest-discount',
    angleTitle: 'MALAKING DISCOUNT',
    score: (item) =>
      (hasVerifiedPhoto(item) ? 500 : 0) +
      (getDiscountPercent(item) ?? 0) * 12,
  },
  {
    dayIndex: 2,
    dayLabel: 'WED',
    dayName: 'Wednesday',
    angle: 'ready-to-move',
    angleTitle: 'UNOCCUPIED PICK',
    score: (item) =>
      (hasVerifiedPhoto(item) ? 500 : 0) +
      (item.occupancyStatus === 'Unoccupied' ? 280 : 0) +
      (getDiscountPercent(item) ?? 0) * 4,
  },
  {
    dayIndex: 3,
    dayLabel: 'THU',
    dayName: 'Thursday',
    angle: 'condo-steal',
    angleTitle: 'CONDO STEAL',
    score: (item) =>
      (hasVerifiedPhoto(item) ? 500 : 0) +
      (/condo/i.test(item.propertyType) ? 320 : 0) +
      (getDiscountPercent(item) ?? 0) * 3,
  },
  {
    dayIndex: 4,
    dayLabel: 'FRI',
    dayName: 'Friday',
    angle: 'lot-play',
    angleTitle: 'LOT INVESTMENT',
    score: (item) =>
      (hasVerifiedPhoto(item) ? 500 : 0) +
      (/lot only|vacant lot|^lot$/i.test(item.propertyType) ? 320 : 0) +
      (item.lotAreaSqm && item.lotAreaSqm > 120 ? 120 : 0),
  },
  {
    dayIndex: 5,
    dayLabel: 'SAT',
    dayName: 'Saturday',
    angle: 'metro-pick',
    angleTitle: 'METRO MANILA PICK',
    score: (item) =>
      (hasVerifiedPhoto(item) ? 500 : 0) +
      (item.location.region === 'Metro Manila' ? 320 : 0) +
      (item.occupancyStatus === 'Unoccupied' ? 80 : 0),
  },
  {
    dayIndex: 6,
    dayLabel: 'SUN',
    dayName: 'Sunday',
    angle: 'red-flag-audit',
    angleTitle: 'RED-FLAG AUDIT',
    score: (item) =>
      (hasVerifiedPhoto(item) ? 420 : 0) +
      (item.occupancyStatus === 'Occupied' ? 360 : item.occupancyStatus === 'Unknown' ? 140 : 0),
  },
];

function getStampForListing(
  angle: ReelAngle,
  listing: PropertyListing,
): { label: string; color: ReelPlan['stampColor'] } {
  const discount = getDiscountPercent(listing);
  if (angle === 'red-flag-audit' || listing.occupancyStatus === 'Occupied') {
    return {
      label: listing.occupancyStatus === 'Occupied' ? 'OCCUPIED · VERIFY' : 'VERIFY BEFORE BID',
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

  const photoLine = hasVerifiedPhoto(listing)
    ? `Heto ang actual listing photo mula sa ${srcName}.`
    : `Walang naka-publish na photo sa official sheet kaya aerial map view at exact record ang ipapakita natin — walang fake house mockup!`;

  const occLine =
    listing.occupancyStatus === 'Occupied'
      ? 'Pero heto ang malaking catch: OCCUPIED pa ang property! Ibig sabihin, ikaw ang haharap sa settlement o turnover timeline bago ka makalipat.'
      : listing.occupancyStatus === 'Unoccupied'
        ? 'Magandang senyales: nakalista itong UNOCCUPIED, kaya mas mabilis ang ocular at turnover — pero i-check pa rin ang totoong condition ng bubong at pader.'
        : 'Paalala lang: verify occupancy pa ito. Huwag kang mag-bid nang nakapikit — puntahan muna ang barangay at actual unit.';

  return [
    `Sa ${funnel.totalScanned} foreclosed properties ngayong linggo, binawasan natin hanggang isa para sa ${slot.angleTitle}.`,
    `Bili o Pass? Tingnan natin itong ${listing.propertyType} sa ${listing.location.city}, ${listing.location.province} mula sa ${srcName}.`,
    `${photoLine}`,
    `Heto ang official receipt ng listing: ${areaPhrase}, minimum bid ${price} pesos. ${psmPhrase}`,
    `Tingnan natin ang reality-check math. ${mktPhrase} Kung financed ng twenty years after twenty percent down payment, nasa around ${monthly} pesos kada buwan ang estimate.`,
    `${occLine} Tandaan, sold As-Is Where-Is ito, kaya isama sa budget ang unpaid real property tax, HOA dues, at transfer fees. ${deadlinePhrase}`,
    `So ano ang hatol mo — BILI O PASS? I-comment sa baba kung kukunin mo ito sa ${price} pesos, at mag-follow sa Prime Asset Realty PH para sa araw-araw na real foreclosed case files!`,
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
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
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
        `DAY ${slot.dayIndex} (${slot.dayLabel} - ${slot.angleTitle})`,
        `Source: ${listing.source} | Type: ${listing.propertyType}`,
        `Location: ${listing.location.city}, ${listing.location.province} (${listing.location.region ?? 'PH'})`,
        `Area: lot ${listing.lotAreaSqm ?? 'N/A'} sqm, floor ${listing.floorAreaSqm ?? 'N/A'} sqm`,
        `Min Bid: PHP ${listing.minimumBidPrice.toLocaleString('en-PH')} | Market Est: ${listing.estimatedMarketValue ? `PHP ${listing.estimatedMarketValue.toLocaleString('en-PH')} (-${disc}%)` : 'N/A'}`,
        `Price/sqm: ${ppsqm ? `PHP ${ppsqm.toLocaleString('en-PH')}` : 'N/A'} | Est 20yr Monthly: PHP ${monthly.toLocaleString('en-PH')}`,
        `Occupancy: ${listing.occupancyStatus} | Deadline: ${listing.biddingDeadline ?? 'Confirm'}`,
        `Real Photo Available: ${hasVerifiedPhoto(listing) ? 'YES' : 'NO (use aerial map + official receipt language, no fake house)'}`,
      ].join(' | ');
    });

    const prompt = [
      `Write 7 investigative Taglish Reel voiceover scripts for our daily series "BILI O PASS?" by Prime Asset Realty PH.`,
      `Funnel stat: ${funnel.totalScanned} scanned listings -> ${funnel.photoVerified} photo-verified -> 1 spotlight per video.`,
      `Each script must be 190 to 215 words (about 70-78 seconds spoken), punchy, honest, fast-paced, inspired by viral investigative documentary Reels:`,
      `Beat 1: Hook + funnel ("Sa X listings ngayong linggo... Bili o Pass?")`,
      `Beat 2: Location + honest photo/map cue (NEVER claim fake photos; say "aerial view" if no real photo)`,
      `Beat 3: Receipt numbers (Min Bid, area, price/sqm)`,
      `Beat 4: Reality-check math (discount vs est market value, 20-yr monthly amort)`,
      `Beat 5: Honest catch / red flag (As-Is Where-Is, occupancy warning, unpaid taxes/HOA dues, deadline)`,
      `Beat 6: Verdict CTA ("Comment BILI o PASS sa baba! Follow Prime Asset Realty PH.")`,
      `Rules: Plain spoken Taglish only inside each script (no markdown, no hashtags, no emojis, no broker name/license/phone/email).`,
      `Return STRICT JSON array of 7 objects: [{"dayIndex": 0, "script": "..."}, ...].`,
      '',
      ...summaryLines,
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'You are a sharp Philippine real estate investigative Reel writer crafting natural, punchy Taglish scripts for Prime Asset Realty PH. Output valid JSON array only.',
      store: false,
    });

    const raw = (interaction.output_text ?? '').trim();
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as Array<{ dayIndex?: number; script?: string }>;
      for (const row of parsed) {
        if (
          typeof row.dayIndex === 'number' &&
          typeof row.script === 'string' &&
          row.script.trim().split(/\s+/).length >= 90
        ) {
          out.set(row.dayIndex, row.script.trim());
        }
      }
      console.log(`[CaseFile] Generated ${out.size}/7 scripts in 1 single Gemini call.`);
    }
  } catch (err) {
    console.warn(`[CaseFile] Gemini batched script call skipped (${(err as Error).message}); using built-in Taglish scripts.`);
  }

  return out;
}

export async function buildWeeklyReels(): Promise<ReelPlan[]> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const batchRaw = await fs.readFile(CURRENT_BATCH_PATH, 'utf-8');
  const listings = JSON.parse(batchRaw) as PropertyListing[];

  if (listings.length === 0) {
    throw new Error('data/current_batch.json is empty. Run scraper first.');
  }

  const totalScanned = listings.length;
  const photoVerified = listings.filter(hasVerifiedPhoto).length;
  const funnel = { totalScanned, photoVerified, spotlight: 1 };

  const usedIds = new Set<string>();
  const selected: Array<{ slot: AngleSlot; listing: PropertyListing }> = [];

  for (const slot of ANGLE_SLOTS) {
    const candidates = listings.filter((item) => !usedIds.has(item.id));
    const pool = candidates.length > 0 ? candidates : listings;
    const ranked = [...pool].sort((a, b) => slot.score(b, listings) - slot.score(a, listings));
    const chosen = ranked[0];
    usedIds.add(chosen.id);
    selected.push({ slot, listing: chosen });
  }

  const aiScripts = await generateScriptsInSingleCall(selected, funnel);

  const reels: ReelPlan[] = selected.map(({ slot, listing }) => {
    const narrationScript =
      aiScripts.get(slot.dayIndex) ?? buildFallbackCaseFileScript(slot, listing, funnel);
    const stamp = getStampForListing(slot.angle, listing);
    const est = estimateFrames(narrationScript);

    return {
      id: `reel-${String(slot.dayIndex + 1).padStart(2, '0')}-${slot.dayLabel.toLowerCase()}`,
      dayIndex: slot.dayIndex,
      dayLabel: slot.dayLabel,
      dayName: slot.dayName,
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
    `[CaseFile] Saved ${reels.length} weekly Reels to data/weekly_reels.json (${photoVerified}/${totalScanned} batch listings have real photos, ${totalWords} total narration words).`,
  );
  return reels;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  buildWeeklyReels().catch((err) => {
    console.error('[CaseFile] Fatal error:', err);
    process.exit(1);
  });
}
