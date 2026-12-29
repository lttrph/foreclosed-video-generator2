import type { PropertyListing, PropertySource } from '../scraper/types';

export const BROADCAST_THEME = {
  bg: '#0D0F13',
  bgElevated: '#15181E',
  surface: 'rgba(18, 20, 26, 0.88)',
  surfaceStrong: 'rgba(14, 16, 21, 0.94)',
  border: 'rgba(232, 222, 200, 0.16)',
  borderGold: 'rgba(212, 175, 106, 0.42)',
  ink: '#F5F2EB',
  inkMuted: '#C8C1B2',
  inkSubtle: '#8E8778',
  gold: '#D4AF6A',
  goldBright: '#E7CB91',
  goldSoft: 'rgba(212, 175, 106, 0.14)',
  sage: '#7FB299',
  coral: '#D98276',
  amber: '#DDB76B',
  serif: "'Playfair Display', Georgia, 'Times New Roman', serif",
  sans: "'Plus Jakarta Sans', 'DM Sans', system-ui, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
} as const;

export const SOURCE_META: Record<
  PropertySource,
  { label: string; color: string; shortLabel: string }
> = {
  'Pag-IBIG': { label: 'Pag-IBIG Fund', color: '#7FB299', shortLabel: 'Pag-IBIG' },
  BDO: { label: 'BDO Unibank', color: '#7FA6D6', shortLabel: 'BDO' },
  BPI: { label: 'BPI Buena Mano', color: '#D17A76', shortLabel: 'BPI' },
  SecurityBank: { label: 'Security Bank', color: '#B4BBD0', shortLabel: 'Security Bank' },
  PSBank: { label: 'PSBank Properties', color: '#2563EB', shortLabel: 'PSBank' },
  ChinaBank: { label: 'China Bank Properties', color: '#DC2626', shortLabel: 'China Bank' },
  RCBC: { label: 'RCBC Properties', color: '#60A5FA', shortLabel: 'RCBC' },
  Metrobank: { label: 'Metrobank Acquired Assets', color: '#818CF8', shortLabel: 'Metrobank' },
  UnionBank: { label: 'UnionBank Properties', color: '#F59E0B', shortLabel: 'UnionBank' },
  PNB: { label: 'PNB Acquired Assets', color: '#38BDF8', shortLabel: 'PNB' },
  EastWest: { label: 'EastWest Bank', color: '#A78BFA', shortLabel: 'EastWest' },
  ForeclosurePH: { label: 'Foreclosure Philippines', color: '#F97316', shortLabel: 'ForeclosurePH' },
  Lamudi: { label: 'Lamudi Foreclosures', color: '#22C55E', shortLabel: 'Lamudi' },
  OnePropertee: { label: 'OnePropertee Foreclosures', color: '#14B8A6', shortLabel: 'OnePropertee' },
};

export const REGION_ORDER: Array<'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao'> = [
  'Metro Manila',
  'Luzon',
  'Visayas',
  'Mindanao',
];

export const REGION_TAGLINE: Record<'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao', string> = {
  'Metro Manila': 'Core urban condos, townhouses, and residential assets',
  Luzon: 'Growth corridors across Cavite, Laguna, Bulacan, Rizal, and Central Luzon',
  Visayas: 'Regional hubs in Cebu, Bacolod, and Iloilo',
  Mindanao: 'Key opportunities in Davao and Northern Mindanao',
};

/**
 * Maps property type to our owned, watermark-free architectural editorial images
 * bundled in public/assets/editorial/.
 */
export function getEditorialImageForProperty(propertyType: string): string {
  const t = propertyType.toLowerCase();
  if (t.includes('condo')) return 'assets/editorial/condo-tower.jpg';
  if (t.includes('townhouse') || t.includes('rowhouse') || t.includes('duplex')) {
    return 'assets/editorial/townhouse.jpg';
  }
  if (t.includes('commercial') || t.includes('office') || t.includes('warehouse')) {
    return 'assets/editorial/commercial.jpg';
  }
  if (t.includes('lot only') || t.includes('vacant lot') || t === 'lot') {
    return 'assets/editorial/residential-lot.jpg';
  }
  return 'assets/editorial/house-lot.jpg';
}

/**
 * Returns a real scraped property photo path/URL ONLY when it came from an actual
 * listing source (e.g. `/images/<id>.jpg` or remote `https://`). Explicitly rejects
 * bundled mockup/editorial images so viewers are never shown misleading houses.
 */
export function getRealListingImagePath(imageUrl?: string | null): string | null {
  if (!imageUrl) return null;
  const trimmed = imageUrl.trim();
  if (!trimmed) return null;
  if (
    trimmed.includes('/src/assets/images/') ||
    trimmed.includes('assets/editorial/') ||
    trimmed.includes('editorial_') ||
    trimmed.includes('ph_subdivision_house_') ||
    trimmed.includes('ph_townhouse_row_') ||
    trimmed.includes('ph_condo_tower_') ||
    trimmed.includes('ph_bungalow_lot_') ||
    trimmed.includes('ph_cebu_residence_') ||
    trimmed.includes('ph_davao_duplex_')
  ) {
    return null;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^\/?images\/.+\.(jpg|jpeg|png|webp)$/i.test(trimmed)) {
    return trimmed.replace(/^\/+/, '');
  }
  return null;
}

export function getDiscountPercent(listing: PropertyListing): number | null {
  if (
    !listing.estimatedMarketValue ||
    listing.estimatedMarketValue <= listing.minimumBidPrice
  ) {
    return null;
  }
  return Math.round(
    ((listing.estimatedMarketValue - listing.minimumBidPrice) /
      listing.estimatedMarketValue) *
      100,
  );
}

/**
 * Indicative monthly amortization (20% down payment, 20-year term at 6.5% p.a.).
 */
export function estimateMonthlyAmortization(price: number): number {
  const loanPrincipal = price * 0.8;
  const monthlyRate = 0.065 / 12;
  const months = 240;
  const factor = Math.pow(1 + monthlyRate, months);
  return Math.round((loanPrincipal * monthlyRate * factor) / (factor - 1));
}

export function getOccupancyLabel(status: PropertyListing['occupancyStatus']): {
  label: string;
  color: string;
} {
  if (status === 'Unoccupied') {
    return { label: 'Unoccupied', color: BROADCAST_THEME.sage };
  }
  if (status === 'Occupied') {
    return { label: 'Occupied · Verify Turnover', color: BROADCAST_THEME.coral };
  }
  return { label: 'Verify Occupancy', color: BROADCAST_THEME.amber };
}

export function getSmartHighlight(
  listing: PropertyListing,
  allListings: PropertyListing[],
): string | null {
  if (allListings.length === 0) return null;
  const minBid = Math.min(...allListings.map((x) => x.minimumBidPrice));
  if (listing.minimumBidPrice === minBid) return 'Lowest Minimum Bid';

  const discount = getDiscountPercent(listing);
  const maxDiscount = Math.max(
    0,
    ...allListings.map((x) => getDiscountPercent(x) ?? 0),
  );
  if (discount !== null && discount === maxDiscount && discount >= 15) {
    return 'Largest Market Discount';
  }
  if (discount !== null && discount >= 25) return `${discount}% Below Est. Value`;
  if (listing.occupancyStatus === 'Unoccupied') return 'Ready for Inspection';
  return null;
}

export function pickTopDeals(
  listings: PropertyListing[],
  count = 3,
): PropertyListing[] {
  if (listings.length <= count) return [...listings];
  return [...listings]
    .sort((a, b) => {
      const da = getDiscountPercent(a) ?? 0;
      const db = getDiscountPercent(b) ?? 0;
      const ua = a.occupancyStatus === 'Unoccupied' ? 1 : 0;
      const ub = b.occupancyStatus === 'Unoccupied' ? 1 : 0;
      const scoreA = da * 2 + ua * 15 - a.minimumBidPrice / 2_000_000;
      const scoreB = db * 2 + ub * 15 - b.minimumBidPrice / 2_000_000;
      return scoreB - scoreA;
    })
    .slice(0, count);
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
}

export function getRegionSlug(
  region: 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao',
): string {
  return `region-${slugify(region)}`;
}

export interface RegionGroup {
  region: 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao';
  items: Array<{ listing: PropertyListing; globalIndex: number }>;
}

/**
 * Groups listings in geographic sequence (Metro Manila → Luzon → Visayas → Mindanao)
 * so viewers follow a cohesive journey across the archipelago.
 */
export function groupListingsByRegion(listings: PropertyListing[]): RegionGroup[] {
  const buckets = new Map<
    'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao',
    PropertyListing[]
  >();
  for (const r of REGION_ORDER) buckets.set(r, []);

  for (const item of listings) {
    const region = item.location.region ?? 'Luzon';
    const arr = buckets.get(region) ?? [];
    arr.push(item);
    buckets.set(region, arr);
  }

  const groups: RegionGroup[] = [];
  let globalIndex = 0;
  for (const region of REGION_ORDER) {
    const rawItems = buckets.get(region) ?? [];
    if (rawItems.length === 0) continue;
    groups.push({
      region,
      items: rawItems.map((listing) => {
        const entry = { listing, globalIndex };
        globalIndex += 1;
        return entry;
      }),
    });
  }
  return groups;
}

/**
 * Breaks a narration paragraph into short, readable broadcast captions
 * timed smoothly across a single slide's duration.
 */
export function splitIntoCaptionChunks(
  text: string | undefined,
  maxChars = 72,
): string[] {
  if (!text) return [];
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const words = cleaned.split(' ');
  const chunks: string[] = [];
  let current = '';

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      chunks.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);

  // Prevent orphan trailing chunks like "27." by merging/rebalancing with the previous chunk.
  if (chunks.length >= 2) {
    const last = chunks[chunks.length - 1];
    const lastWords = last.split(' ');
    if (last.length < 20 || lastWords.length <= 2) {
      const mergedWords = `${chunks[chunks.length - 2]} ${last}`.split(' ');
      if (mergedWords.length <= 4 || mergedWords.join(' ').length <= maxChars + 14) {
        chunks.splice(chunks.length - 2, 2, mergedWords.join(' '));
      } else {
        const mid = Math.ceil(mergedWords.length / 2);
        chunks.splice(
          chunks.length - 2,
          2,
          mergedWords.slice(0, mid).join(' '),
          mergedWords.slice(mid).join(' '),
        );
      }
    }
  }
  return chunks;
}

export function getActiveCaption(
  text: string | undefined,
  progress: number,
  maxChars = 72,
): string {
  const chunks = splitIntoCaptionChunks(text, maxChars);
  if (chunks.length === 0) return '';
  const idx = Math.min(
    chunks.length - 1,
    Math.max(0, Math.floor(progress * chunks.length)),
  );
  return chunks[idx];
}

export function buildIntroNarration(
  listings: PropertyListing[],
  brokerageName: string,
): string {
  const lowest =
    listings.length > 0
      ? Math.min(...listings.map((item) => item.minimumBidPrice))
      : 0;
  const lowestText =
    lowest > 0
      ? ` Starting as low as ${Math.round(lowest).toLocaleString('en-PH')} pesos.`
      : '';
  return `Magandang araw, mga ka-property! Welcome to ${brokerageName}. Ngayong linggo, may ${listings.length} bagong foreclosed properties tayo mula sa Pag-ibig, BDO, BPI, at Security Bank.${lowestText} Tara, tingnan natin ang mga sulit na deals!`;
}

export function buildTopDealsNarration(topDeals: PropertyListing[]): string {
  if (topDeals.length === 0) return '';
  const names = topDeals
    .map(
      (d) =>
        `${d.location.city} sa ${Math.round(d.minimumBidPrice).toLocaleString('en-PH')} pesos`,
    )
    .join(', ');
  return `Heto ang top three standout deals natin ngayong linggo: ${names}. Abangan ang buong detalye ng bawat listing.`;
}

export function buildRegionNarration(
  region: 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao',
  count: number,
): string {
  return `Ngayon naman, tayo na sa ${region}. May ${count} featured ${count === 1 ? 'property' : 'properties'} tayo dito.`;
}

export function buildOutroNarration(
  totalListings: number,
  _agentName: string,
  brokerageName: string,
): string {
  return `Iyan ang ating ${totalListings} foreclosed listings ngayong linggo. I-check ang links sa description para sa official institution details at bidding guides. Mag-subscribe na sa ${brokerageName} para updated ka every Monday!`;
}

export function buildShortCtaNarration(brokerageName: string): string {
  return `Gusto mo makita ang full weekly list? Mag-subscribe sa ${brokerageName} at i-check ang full video sa channel!`;
}
