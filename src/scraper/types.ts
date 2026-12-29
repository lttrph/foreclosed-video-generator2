export type PropertySource =
  | 'Pag-IBIG'
  | 'BDO'
  | 'BPI'
  | 'SecurityBank'
  | 'PSBank'
  | 'ChinaBank'
  | 'RCBC'
  | 'Metrobank'
  | 'UnionBank'
  | 'PNB'
  | 'EastWest'
  | 'ForeclosurePH'
  | 'Lamudi'
  | 'OnePropertee';

export type OccupancyStatus = 'Occupied' | 'Unoccupied' | 'Unknown';

export type ReelAngle =
  | 'lowest-bid'
  | 'biggest-discount'
  | 'ready-to-move'
  | 'condo-steal'
  | 'lot-play'
  | 'metro-pick'
  | 'red-flag-audit';

export interface PropertyLocation {
  city: string;
  province: string;
  region?: 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao';
  fullAddress: string;
}

export interface SatelliteCoords {
  lat: number;
  lon: number;
  approx: boolean;
}

export interface PropertyListing {
  id: string;
  source: PropertySource;
  propertyCode?: string;
  propertyType: string;
  location: PropertyLocation;
  lotAreaSqm: number | null;
  floorAreaSqm: number | null;
  minimumBidPrice: number;
  estimatedMarketValue?: number | null;
  occupancyStatus: OccupancyStatus;
  biddingDeadline: string | null;
  imageUrl: string;
  galleryImages?: string[];
  receiptImagePath?: string;
  satelliteImagePath?: string;
  satelliteCoords?: SatelliteCoords;
  hasRealPhoto?: boolean;
  sourceUrl: string;
  scrapedAt?: string;
  narrationScript?: string;
  audioPath?: string;
  audioDurationSeconds?: number;
  durationInFrames?: number;
}

export interface ReelFunnelCounts {
  totalScanned: number;
  photoVerified: number;
  spotlight: number;
}

export interface ReelPlan {
  id: string;
  dayIndex: number; // 0 = Mon ... 6 = Sun
  dayLabel: string; // e.g. "MON"
  dayName: string; // e.g. "Monday"
  angle: ReelAngle;
  angleTitle: string; // e.g. "PINAKAMURANG ENTRY"
  hookLine: string;
  stampLabel: string; // e.g. "UNOCCUPIED"
  stampColor: 'crimson' | 'emerald' | 'amber';
  verdictQuestion: string;
  honestCatch: string;
  funnelCounts: ReelFunnelCounts;
  listing: PropertyListing;
  narrationScript: string;
  audioPath?: string;
  audioDurationSeconds?: number;
  durationInFrames?: number;
}

export interface StudioSettings {
  brokerageName: string;
  agentName: string;
  agentLicense: string;
  contactPhone: string;
  contactEmail: string;
  ctaUrl: string;
  videoSubtitle: string;
  targetRegions: Array<'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao'>;
  ttsEngine: 'edge-tts' | 'openai';
  edgeVoice: string;
  ambientVolume: number;
  includeProceduralMusic: boolean;
  visualMode: 'safe-cards' | 'downloaded-photos';
  fps: number;
  targetBatchSize: number;
  weeklyScheduleLabel: string;
}

export interface SeenIdsState {
  updatedAt: string;
  totalTracked: number;
  ids: string[];
}

export const DEFAULT_STUDIO_SETTINGS: StudioSettings = {
  brokerageName: 'Prime Asset Realty PH',
  agentName: '',
  agentLicense: '',
  contactPhone: '',
  contactEmail: '',
  ctaUrl: 'https://www.youtube.com/@PrimeAssetRealtyPH',
  videoSubtitle: 'Weekly Foreclosed Property Briefing',
  targetRegions: ['Metro Manila', 'Luzon', 'Visayas', 'Mindanao'],
  ttsEngine: 'edge-tts',
  edgeVoice: 'fil-PH-BlessicaNeural',
  ambientVolume: 0.08,
  includeProceduralMusic: true,
  visualMode: 'downloaded-photos',
  fps: 24,
  targetBatchSize: 30,
  weeklyScheduleLabel: 'Every Monday · 08:00 AM PHT',
};

export const INTRO_DURATION_FRAMES = 120; // 5s @ 24fps
export const OUTRO_DURATION_FRAMES = 120; // 5s @ 24fps
export const DEFAULT_SLIDE_FRAMES = 432; // 18s @ 24fps

export function formatPhp(amount: number): string {
  return `₱${Math.round(amount).toLocaleString('en-PH')}`;
}

export function getPricePerSqm(listing: PropertyListing): number | null {
  const effectiveArea =
    listing.floorAreaSqm && listing.floorAreaSqm > 0
      ? listing.floorAreaSqm
      : listing.lotAreaSqm && listing.lotAreaSqm > 0
        ? listing.lotAreaSqm
        : null;
  if (!effectiveArea) return null;
  return Math.round(listing.minimumBidPrice / effectiveArea);
}

export function getTotalDurationFrames(listings: PropertyListing[]): number {
  const slidesFrames = listings.reduce(
    (sum, item) => sum + (item.durationInFrames ?? DEFAULT_SLIDE_FRAMES),
    0,
  );
  return INTRO_DURATION_FRAMES + slidesFrames + OUTRO_DURATION_FRAMES;
}

export function formatFramesToTimecode(frames: number, fps = 24): string {
  const totalSeconds = Math.max(0, Math.floor(frames / fps));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
