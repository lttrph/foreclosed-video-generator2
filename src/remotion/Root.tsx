import React from 'react';
import { Composition } from 'remotion';
import { MainVideo, type MainVideoProps } from './MainVideo';
import batchData from '../../data/current_batch.json';
import settingsData from '../../data/settings.json';
import voiceoverSyncData from '../../data/voiceover_sync.json';
import {
  DEFAULT_SLIDE_FRAMES,
  DEFAULT_STUDIO_SETTINGS,
  INTRO_DURATION_FRAMES,
  OUTRO_DURATION_FRAMES,
  type PropertyListing,
  type StudioSettings,
} from '../scraper/types';

interface VoiceoverSyncState {
  mode?: 'master' | 'per-slide';
  audioPath?: string;
  introDurationFrames?: number;
  outroDurationFrames?: number;
  totalDurationFrames?: number;
}

const VIDEO_WIDTH = 1280;
const VIDEO_HEIGHT = 720;
const VIDEO_FPS = 24;

const listings = batchData as PropertyListing[];
const settings: StudioSettings = {
  ...DEFAULT_STUDIO_SETTINGS,
  ...(settingsData as Partial<StudioSettings>),
  fps: VIDEO_FPS,
};
const voiceoverSync = voiceoverSyncData as VoiceoverSyncState;
const isMasterMode =
  voiceoverSync.mode === 'master' && Boolean(voiceoverSync.audioPath);

const resolvedIntroFrames =
  isMasterMode && voiceoverSync.introDurationFrames
    ? voiceoverSync.introDurationFrames
    : INTRO_DURATION_FRAMES;
const resolvedOutroFrames =
  isMasterMode && voiceoverSync.outroDurationFrames
    ? voiceoverSync.outroDurationFrames
    : OUTRO_DURATION_FRAMES;

function computeTotalFrames(
  items: PropertyListing[],
  introFrames: number,
  outroFrames: number,
): number {
  const slidesSum = items.reduce(
    (sum, item) => sum + (item.durationInFrames ?? DEFAULT_SLIDE_FRAMES),
    0,
  );
  return introFrames + slidesSum + outroFrames;
}

export const RemotionRoot: React.FC = () => {
  const totalDurationInFrames = computeTotalFrames(
    listings,
    resolvedIntroFrames,
    resolvedOutroFrames,
  );
  const defaultProps: MainVideoProps = {
    listings,
    settings,
    weekLabel: new Date().toLocaleDateString('en-PH', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
    masterVoiceoverPath: isMasterMode ? voiceoverSync.audioPath ?? null : null,
    introDurationFrames: resolvedIntroFrames,
    outroDurationFrames: resolvedOutroFrames,
  };

  return (
    <Composition
      id="MainVideo"
      component={MainVideo as unknown as React.FC<Record<string, unknown>>}
      durationInFrames={totalDurationInFrames}
      fps={VIDEO_FPS}
      width={VIDEO_WIDTH}
      height={VIDEO_HEIGHT}
      defaultProps={defaultProps as unknown as Record<string, unknown>}
      calculateMetadata={({ props }) => {
        const typed = props as unknown as MainVideoProps;
        const introF = typed.introDurationFrames ?? resolvedIntroFrames;
        const outroF = typed.outroDurationFrames ?? resolvedOutroFrames;
        return {
          durationInFrames: computeTotalFrames(
            typed.listings ?? listings,
            introF,
            outroF,
          ),
          fps: VIDEO_FPS,
          width: VIDEO_WIDTH,
          height: VIDEO_HEIGHT,
        };
      }}
    />
  );
};
