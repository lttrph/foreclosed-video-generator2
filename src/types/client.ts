import type {
  PropertyListing,
  SeenIdsState,
  StudioSettings,
} from '../scraper/types';

export type NavSection =
  | 'overview'
  | 'studio'
  | 'listings'
  | 'code'
  | 'settings';

export interface BatchMetrics {
  totalScraped: number;
  batchCount: number;
  unoccupiedCount: number;
  occupiedCount: number;
  unknownCount: number;
  totalDurationFrames: number;
  totalDurationSeconds: number;
}

export interface StudioCapabilities {
  geminiConfigured: boolean;
  githubConfigured: boolean;
  discordConfigured: boolean;
  githubWorkflowId: string;
  uploadTarget: string;
}

export interface BatchApiPayload {
  listings: PropertyListing[];
  seenIds: SeenIdsState;
  settings: StudioSettings;
  metrics: BatchMetrics;
  capabilities: StudioCapabilities;
}
