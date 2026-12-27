import React from 'react';
import { Composition } from 'remotion';
import { MainVideo, type MainVideoProps } from './MainVideo';
import batchData from '../../data/current_batch.json';
import settingsData from '../../data/settings.json';
import {
  DEFAULT_SLIDE_FRAMES,
  DEFAULT_STUDIO_SETTINGS,
  INTRO_DURATION_FRAMES,
  OUTRO_DURATION_FRAMES,
  type PropertyListing,
  type StudioSettings,
} from '../scraper/types';

const VIDEO_WIDTH = 1280;
const VIDEO_HEIGHT = 720;
const VIDEO_FPS = 24;

const listings = batchData as PropertyListing[];
const settings: StudioSettings = {
  ...DEFAULT_STUDIO_SETTINGS,
  ...(settingsData as Partial<StudioSettings>),
  fps: VIDEO_FPS,
};

function computeTotalFrames(items: PropertyListing[]): number {
  const slidesSum = items.reduce(
    (sum, item) => sum + (item.durationInFrames ?? DEFAULT_SLIDE_FRAMES),
    0,
  );
  return INTRO_DURATION_FRAMES + slidesSum + OUTRO_DURATION_FRAMES;
}

export const RemotionRoot: React.FC = () => {
  const totalDurationInFrames = computeTotalFrames(listings);
  const defaultProps: MainVideoProps = {
    listings,
    settings,
    weekLabel: new Date().toLocaleDateString('en-PH', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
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
        return {
          durationInFrames: computeTotalFrames(typed.listings ?? listings),
          fps: VIDEO_FPS,
          width: VIDEO_WIDTH,
          height: VIDEO_HEIGHT,
        };
      }}
    />
  );
};
