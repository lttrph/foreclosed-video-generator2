import {
  DEFAULT_SLIDE_FRAMES,
  INTRO_DURATION_FRAMES,
  formatFramesToTimecode,
  formatPhp,
  type PropertyListing,
  type StudioSettings,
} from '../scraper/types';

export interface PublishingUploadKit {
  hookTitle: string;
  alternateTitles: string[];
  seoDescription: string;
  hashtagsAndKeywords: string;
  facebookCaption: string;
  thumbnailPrompts: [string, string];
  chapterCount: number;
}

function formatCompactPhp(amount: number): string {
  if (amount >= 1_000_000) {
    return `₱${(amount / 1_000_000).toFixed(amount % 1_000_000 === 0 ? 0 : 1)}M`;
  }
  if (amount >= 1_000) {
    return `₱${Math.round(amount / 1_000)}K`;
  }
  return `₱${Math.round(amount)}`;
}

function clampUnder(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

function buildKeywordsUnderLimit(
  candidates: string[],
  maxChars = 490,
): string {
  const chosen: string[] = [];
  let length = 0;

  for (const term of candidates) {
    const clean = term.trim();
    if (!clean || chosen.includes(clean)) continue;
    const addition = chosen.length === 0 ? clean.length : clean.length + 2;
    if (length + addition > maxChars) break;
    chosen.push(clean);
    length += addition;
  }

  return chosen.join(', ');
}

export function buildYoutubeChapters(
  listings: PropertyListing[],
  fps = 30,
): string {
  const lines: string[] = ['00:00 Weekly Market Summary & Intro'];
  let cursor = INTRO_DURATION_FRAMES;

  listings.forEach((item, index) => {
    const ts = formatFramesToTimecode(cursor, fps);
    lines.push(
      `${ts} ${String(index + 1).padStart(2, '0')}. ${item.location.city}, ${item.location.province} (${item.source})`,
    );
    cursor += item.durationInFrames ?? DEFAULT_SLIDE_FRAMES;
  });

  lines.push(`${formatFramesToTimecode(cursor, fps)} Broker Desk & Bidding CTA`);
  return lines.join('\n');
}

export function buildPublishingUploadKit(
  listings: PropertyListing[],
  settings?: Partial<StudioSettings>,
  fps = 30,
): PublishingUploadKit {
  const now = new Date();
  const shortDate = now.toLocaleDateString('en-PH', {
    month: 'short',
    year: 'numeric',
  });
  const fullDate = now.toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const count = listings.length;
  const lowestBid =
    count > 0 ? Math.min(...listings.map((l) => l.minimumBidPrice)) : 0;
  const lowestCompact = lowestBid > 0 ? formatCompactPhp(lowestBid) : '₱680K';
  const unoccupiedCount = listings.filter(
    (l) => l.occupancyStatus === 'Unoccupied',
  ).length;

  const topCities = Array.from(
    new Set(listings.map((l) => l.location.city)),
  ).slice(0, 4);
  const topCityLabel =
    topCities.length > 0 ? topCities.join(', ') : 'Metro Manila & Luzon';

  // Guaranteed strictly < 100 characters
  const hookTitle = clampUnder(
    `${count} Foreclosed PH Homes From ${lowestCompact}! Pag-IBIG, BDO & BPI (${shortDate})`,
    99,
  );

  const alternateTitles = [
    clampUnder(
      `Don't Buy Full Price: ${count} PH Foreclosed Deals Starting at ${lowestCompact}`,
      99,
    ),
    clampUnder(
      `${unoccupiedCount} Ready-to-Bid Foreclosed Houses in PH | From ${lowestCompact} (${shortDate})`,
      99,
    ),
  ];

  const chaptersText = buildYoutubeChapters(listings, fps);
  const chapterCount = chaptersText.split('\n').length;

  const brokerageName = settings?.brokerageName || 'Prime Asset Realty PH';
  const agentName = settings?.agentName || 'Marco Villanueva, REB';
  const agentLicense = settings?.agentLicense || '';

  const seoDescription = [
    `Looking for below-market real estate in the Philippines? This week we break down ${count} newly listed foreclosed homes, townhouses, and condos from Pag-IBIG Fund (Acquired Assets), BDO, BPI Buena Mano, and Security Bank — starting at just ${lowestBid > 0 ? formatPhp(lowestBid) : 'affordable entry bids'}.`,
    '',
    `Key Highlights (${fullDate}):`,
    `- ${count} curated properties across ${topCityLabel}, Visayas & Mindanao`,
    `- ${unoccupiedCount} unoccupied listings ready for faster turnover`,
    `- Price per sqm analysis, occupancy warnings, and exact bidding deadlines`,
    '',
    'Important Due Diligence Reminder:',
    'Properties are sold on an "As-Is, Where-Is" basis. Always verify TCT/CCT titles, real property tax declarations, association dues, and physical occupancy directly with the issuing bank or Pag-IBIG branch before submitting a bid.',
    '',
    'Video Chapters:',
    chaptersText,
    '',
    `Presented by ${brokerageName}${agentName ? ` · ${agentName}` : ''}${agentLicense ? ` (${agentLicense})` : ''}`,
    'Music & Visuals: 100% original procedural audio bed and custom data briefing graphics (safe for monetization).',
    '',
    '#ForeclosedPropertiesPH #PagIBIGAcquiredAssets #PhilippineRealEstate',
  ].join('\n');

  const topCityKeywords = topCities
    .slice(0, 3)
    .map((city) => `${city.toLowerCase()} foreclosed`);
  const hashtagsAndKeywords = buildKeywordsUnderLimit(
    [
      'foreclosed properties philippines',
      'pag-ibig acquired assets',
      'bdo foreclosed properties',
      'bpi buena mano',
      'security bank foreclosed',
      'cheap house and lot ph',
      'philippine real estate investing',
      'house and lot for sale philippines',
      'below market value property ph',
      'foreclosed condo metro manila',
      'real estate broker philippines',
      ...topCityKeywords,
      '#ForeclosedPH',
      '#PagIBIG',
      '#PHRealEstate',
      '#PropertyInvestingPH',
    ],
    490,
  );

  const facebookCaption = [
    `${count} Foreclosed PH Homes Starting at ${lowestCompact} (${shortDate})`,
    `Includes Pag-IBIG Acquired Assets, BDO, BPI Buena Mano & Security Bank listings.`,
    '',
    `${unoccupiedCount} of ${count} are marked Unoccupied. Full breakdown includes price per sqm, lot & floor area, occupancy notes, and bid deadlines.`,
    '',
    'Save this video and share it with buyers looking for below-market properties!',
    '',
    '#ForeclosedPropertiesPH #PagIBIGAcquiredAssets #PhilippineRealEstate #BDOForeclosed #BPIBuenaMano #RealEstatePH',
  ].join('\n');

  const thumbnailPrompts: [string, string] = [
    `High-CTR 16:9 YouTube thumbnail photography of a crisp modern two-story Philippine subdivision house at golden hour with dramatic blue sky, dark emerald gradient scrim on the left side leaving clean empty space for bold headline text reading "FROM ${lowestCompact}" and "${count} DEALS", subtle glowing upward arrow chart accent, ultra-sharp editorial architectural photography, high contrast, saturated clean colors, no bank logos, no watermarks, no tiny unreadable text`,
    `Eye-catching 16:9 YouTube thumbnail split-screen graphic design: right side shows a bright modern Metro Manila townhouse and condominium skyline in warm sunlight, left side uses a deep slate navy background with giant clean white-and-amber bold typography space for "FORECLOSED PH" and "${count} LISTINGS", sleek minimalist magnifying glass & floor-plan grid graphic in subtle emerald green, crisp commercial finance YouTube aesthetic, high contrast for mobile screens, no copyrighted logos, no watermarks`,
  ];

  return {
    hookTitle,
    alternateTitles,
    seoDescription,
    hashtagsAndKeywords,
    facebookCaption,
    thumbnailPrompts,
    chapterCount,
  };
}
