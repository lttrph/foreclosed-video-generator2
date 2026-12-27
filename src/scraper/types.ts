export type PropertySource = 'Pag-IBIG' | 'BDO' | 'BPI' | 'SecurityBank';

export type OccupancyStatus = 'Occupied' | 'Unoccupied' | 'Unknown';

export interface PropertyLocation {
  city: string;
  province: string;
  region?: 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao';
  fullAddress: string;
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
  sourceUrl: string;
  scrapedAt?: string;
  narrationScript?: string;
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
  agentName: 'Marco Villanueva, REB',
  agentLicense: 'PRC License No. 0031842',
  contactPhone: '+63 917 555 0148',
  contactEmail: 'acquisitions@primeassetrealty.ph',
  ctaUrl: 'https://primeassetrealty.ph/bid-desk',
  videoSubtitle: 'Weekly Foreclosed Asset Briefing · Taglish Edition (720p HD)',
  targetRegions: ['Metro Manila', 'Luzon', 'Visayas', 'Mindanao'],
  ttsEngine: 'edge-tts',
  edgeVoice: 'fil-PH-BlessicaNeural',
  ambientVolume: 0.08,
  includeProceduralMusic: true,
  visualMode: 'safe-cards',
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
