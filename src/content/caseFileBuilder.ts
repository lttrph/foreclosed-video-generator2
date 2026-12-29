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
const WORDS_PER_SECOND = 2.55; // Achernar reads clear Philippine English/Tagalog ~153 wpm
const MAX_REELS_PER_RUN = 7;

interface AngleSlot {
  slotIndex: number;
  caseLabel: string; // Evergreen badge — NO day names!
  angle: ReelAngle;
  angleTitle: string;
  matches?: (item: PropertyListing) => boolean;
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
    matches: (item) => (getDiscountPercent(item) ?? 0) >= 10,
    score: (item) => (getDiscountPercent(item) ?? 0) * 12,
  },
  {
    slotIndex: 2,
    caseLabel: 'CASE #03',
    angle: 'ready-to-move',
    angleTitle: 'UNOCCUPIED PICK',
    matches: (item) => item.occupancyStatus === 'Unoccupied',
    score: (item) => 280 + (getDiscountPercent(item) ?? 0) * 4,
  },
  {
    slotIndex: 3,
    caseLabel: 'CASE #04',
    angle: 'condo-steal',
    angleTitle: 'CONDO STEAL',
    matches: (item) => /condo/i.test(item.propertyType),
    score: (item) => 320 + (getDiscountPercent(item) ?? 0) * 3,
  },
  {
    slotIndex: 4,
    caseLabel: 'CASE #05',
    angle: 'lot-play',
    angleTitle: 'LOT INVESTMENT',
    matches: (item) => /lot only|vacant lot|residential lot|^lot$/i.test(item.propertyType),
    score: (item) => 320 + (item.lotAreaSqm && item.lotAreaSqm > 120 ? 120 : 0),
  },
  {
    slotIndex: 5,
    caseLabel: 'CASE #06',
    angle: 'metro-pick',
    angleTitle: 'METRO MANILA PICK',
    matches: (item) => item.location.region === 'Metro Manila',
    score: (item) => 320 + (item.occupancyStatus === 'Unoccupied' ? 80 : 0),
  },
  {
    slotIndex: 6,
    caseLabel: 'CASE #07',
    angle: 'red-flag-audit',
    angleTitle: 'RED-FLAG AUDIT',
    matches: (item) => item.occupancyStatus === 'Occupied' || item.occupancyStatus === 'Unknown',
    score: (item) => (item.occupancyStatus === 'Occupied' ? 360 : 180),
  },
];

const FALLBACK_ANGLE_TITLES = [
  'DEAL SPOTLIGHT',
  'VALUE CHECK',
  'LISTING AUDIT',
  'FORECLOSED WATCH',
  'BUDGET CHECK',
  'PROPERTY AUDIT',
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
    return 'May nakatira pa sa property — kailangang isaalang-alang ang turnover at settlement timeline. Sold As-Is, Where-Is.';
  }
  if (listing.occupancyStatus === 'Unknown') {
    return 'Hindi pa kumpirmado ang occupancy — mag-ocular inspection muna at suriin ang TCT, real property tax, at HOA dues.';
  }
  return 'Ayon sa record ay unoccupied ito, ngunit sold As-Is, Where-Is pa rin — i-check ang repair budget, buwis, at status ng titulo.';
}

function getHookLine(angle: ReelAngle, listing: PropertyListing): string {
  const price = `₱${Math.round(listing.minimumBidPrice).toLocaleString('en-PH')}`;
  const discount = getDiscountPercent(listing);
  const propLabel = listing.propertyType || 'foreclosed property';
  switch (angle) {
    case 'lowest-bid':
      return `${price} minimum bid sa ${listing.location.city} — sulit ba?`;
    case 'biggest-discount':
      return discount
        ? `Nasa ${discount}% below estimated market value sa ${listing.location.city}`
        : `${propLabel} sa ${listing.location.city} sa halagang ${price}`;
    case 'ready-to-move':
      return listing.occupancyStatus === 'Unoccupied'
        ? `Unoccupied ${propLabel} sa ${listing.location.city} — bili o pass?`
        : `${propLabel} sa ${listing.location.city} sa halagang ${price}`;
    case 'condo-steal':
      return /condo/i.test(listing.propertyType)
        ? `Foreclosed condominium sa ${listing.location.city} for ${price}`
        : `${propLabel} sa ${listing.location.city} for ${price}`;
    case 'lot-play':
      return /lot only|vacant lot|residential lot|^lot$/i.test(listing.propertyType)
        ? `Foreclosed lot sa ${listing.location.province} — magandang investment ba?`
        : `${propLabel} sa ${listing.location.city}, ${listing.location.province}`;
    case 'metro-pick':
      return listing.location.region === 'Metro Manila'
        ? `Metro Manila foreclosed listing sa ${listing.location.city}: ${price}`
        : `${propLabel} sa ${listing.location.city}: ${price}`;
    case 'red-flag-audit':
      return listing.occupancyStatus === 'Occupied'
        ? `Occupied property sa ${listing.location.city} — suriin bago mag-bid`
        : `Paalala bago mag-bid sa ${listing.location.city}: ${price}`;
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
      ? `${listing.floorAreaSqm} square meters ang floor area`
      : listing.lotAreaSqm && listing.lotAreaSqm > 0
        ? `${listing.lotAreaSqm} square meters ang lot area`
        : 'pakikumpirma ang eksaktong sukat sa opisyal na listahan';
  const mktPhrase =
    listing.estimatedMarketValue && discount
      ? `Nasa ${Math.round(listing.estimatedMarketValue).toLocaleString('en-PH')} pesos ang estimated market value, kaya may humigit-kumulang ${discount} percent na bawas sa presyo.`
      : 'Mahalagang ihambing ito sa kasalukuyang market at zonal value sa paligid bago magsumite ng offer.';
  const psmPhrase = ppsqm
    ? `Lumalabas itong nasa ${ppsqm.toLocaleString('en-PH')} pesos per square meter.`
    : '';
  const deadlinePhrase = listing.biddingDeadline
    ? `Ang schedule o deadline ng bidding ay ${listing.biddingDeadline}.`
    : 'Pakikumpirma po ang aktibong petsa ng bidding sa opisyal na portal.';

  const occLine =
    listing.occupancyStatus === 'Occupied'
      ? 'Isang mahalagang paalala: may nakatira pa sa property na ito. Ibig sabihin, kailangan po ninyong paghandaan ang proseso at panahon bago ito ma-turnover.'
      : listing.occupancyStatus === 'Unoccupied'
        ? 'Magandang punto na nakalista ito bilang unoccupied, kaya mas madali ang inspeksyon at turnover. Gayunpaman, suriin pa rin ang aktwal na kundisyon ng bahay.'
        : 'Paalala lamang na hindi pa kumpirmado ang occupancy status. Mainam na bumisita muna sa mismong lugar at sa barangay bago mag-bid.';

  return [
    `Sa ${funnel.totalScanned} foreclosed properties na ating sinuri, ${funnel.photoVerified} lamang ang may aktwal na larawan mula sa listing. Narito ang isang halimbawa para sa ${slot.angleTitle}.`,
    `Bili o pass? Tingnan po natin itong ${listing.propertyType} sa ${listing.location.city}, ${listing.location.province} mula sa ${srcName}.`,
    `Ito ang totoong larawan ng property na nakapost mismo sa ${srcName}.`,
    `Narito ang opisyal na detalye ng listing. ${areaPhrase}, at ang minimum bid price ay ${price} pesos. ${psmPhrase}`,
    `Pag-aralan natin ang simpleng kwenta. ${mktPhrase} Kung babayaran sa loob ng twenty years pagkatapos ng twenty percent down payment, nasa humigit-kumulang ${monthly} pesos bawat buwan ang estimated amortization.`,
    `${occLine} Tandaan din po na sold as-is, where-is ito, kaya isama sa budget ang posibleng repair, unpaid real property tax, HOA dues, at transfer fees. ${deadlinePhrase}`,
    `Sa inyong palagay, bili o pass po ba ito sa halagang ${price} pesos? Mag-iwan ng komento sa ibaba, at i-follow lamang ang Prime Asset Realty PH.`,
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
      `Write ${selected.length} calm, clear, respectful, evergreen Filipino real estate advisory voiceover scripts for our series "Bili o Pass?" by Prime Asset Realty PH.`,
      `Tone: Calm, trustworthy, patient Philippine property advisor speaking clear, formal-conversational Tagalog and English (NO slang, NO "guys", NO "resibo", NO "bago tumalon", NO hype, NO aggressive exclamation marks).`,
      `Funnel stat: ${funnel.totalScanned} listings reviewed -> ${funnel.photoVerified} with actual listing photos -> 1 featured property per video.`,
      `IMPORTANT: NEVER mention any day of the week (no Monday, Tuesday, etc., no "araw-araw", no "ngayong linggo") because videos are uploaded on random days.`,
      `Each script must be 175 to 200 words (about 68-78 seconds spoken calmly):`,
      `ALWAYS start each script with: "Sa ${funnel.totalScanned} foreclosed properties na ating sinuri, ${funnel.photoVerified} lamang ang may aktwal na larawan..."`,
      `Beat 1: Calm opening + funnel + location & source ("Bili o pass? Tingnan po natin...") — if mentioning the label, use the exact angle title provided (e.g. "Foreclosed Watch"), do not substitute a bare "Case 7".`,
      `Beat 2: Actual listing photo mention (from the official source)`,
      `Beat 3: Clear official numbers (minimum bid, lot/floor area, price per sqm)`,
      `Beat 4: Simple financial guide (estimated market value if given, 20-year monthly estimate)`,
      `Beat 5: Careful buyer reminders (occupancy status, As-Is Where-Is, taxes/HOA dues/repairs, auction/deadline)`,
      `ALWAYS end each script with: "Sa inyong palagay, bili o pass po ba ito? Mag-iwan ng komento sa ibaba, at i-follow lamang ang Prime Asset Realty PH."`,
      `Rules: Plain spoken Tagalog and English only (no markdown, no hashtags, no emojis, no broker name/license/phone/email).`,
      `Return STRICT JSON array of ${selected.length} objects: [{"slotIndex": 0, "script": "..."}, ...].`,
      '',
      ...summaryLines,
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'You are a calm, respectful, trustworthy Filipino real estate advisor writing clear educational Tagalog-English scripts for Prime Asset Realty PH. Zero slang, zero hype, no days of the week. Always begin with the funnel line and end with the exact Prime Asset Realty PH closing line. Output valid JSON array only.',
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

  // First pass: assign specialized angle slots ONLY to listings that genuinely match.
  for (const slot of ANGLE_SLOTS) {
    if (selected.length >= countToBuild) break;
    const candidates = eligible.filter(
      (item) => !usedIds.has(item.id) && (!slot.matches || slot.matches(item)),
    );
    if (candidates.length === 0) continue;
    const ranked = [...candidates].sort((a, b) => slot.score(b) - slot.score(a));
    const chosen = ranked[0];
    usedIds.add(chosen.id);
    selected.push({ slot, listing: chosen });
  }

  // Second pass: fill remaining spots up to countToBuild with honest generic titles.
  let fallbackIdx = 0;
  while (selected.length < countToBuild) {
    const candidates = eligible.filter((item) => !usedIds.has(item.id));
    if (candidates.length === 0) break;
    const chosen = [...candidates].sort((a, b) => a.minimumBidPrice - b.minimumBidPrice)[0];
    usedIds.add(chosen.id);
    const title = FALLBACK_ANGLE_TITLES[fallbackIdx % FALLBACK_ANGLE_TITLES.length];
    const honestAngle: ReelAngle =
      chosen.occupancyStatus === 'Occupied'
        ? 'red-flag-audit'
        : chosen.location.region === 'Metro Manila'
          ? 'metro-pick'
          : chosen.occupancyStatus === 'Unoccupied'
            ? 'ready-to-move'
            : 'lowest-bid';
    selected.push({
      slot: {
        slotIndex: selected.length,
        caseLabel: `CASE #${String(selected.length + 1).padStart(2, '0')}`,
        angle: honestAngle,
        angleTitle: title,
        score: () => 0,
      },
      listing: chosen,
    });
    fallbackIdx += 1;
  }

  // Normalize sequential slotIndex & caseLabel after matching.
  selected.forEach((entry, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    entry.slot = { ...entry.slot, slotIndex: idx, caseLabel: `CASE #${num}` };
  });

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
