import React from 'react';
import { Composition } from 'remotion';
import { MainVideo, type MainVideoProps } from './MainVideo';
import batchData from '../../data/current_batch.json';
import {
  DEFAULT_SLIDE_FRAMES,
  DEFAULT_STUDIO_SETTINGS,
  INTRO_DURATION_FRAMES,
  OUTRO_DURATION_FRAMES,
  type PropertyListing,
} from '../scraper/types';

const listings = batchData as PropertyListing[];

function computeTotalFrames(items: PropertyListing[]): number {
  const slidesSum = items.reduce(
    (sum, item) => sum + (item.durationInFrames ?? DEFAULT_SLIDE_FRAMES),
    0,
  );
  return INTRO_DURATION_FRAMES + slidesSum + OUTRO_DURATION_FRAMES;
}

export const RemotionRoot: React.FC = () => {
  const totalDurationInFrames = computeTotalFrames(listings);

  return (
    <Composition<MainVideoProps>
      id="MainVideo"
      component={MainVideo}
      durationInFrames={totalDurationInFrames}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={{
        listings,
        settings: DEFAULT_STUDIO_SETTINGS,
        weekLabel: new Date().toLocaleDateString('en-PH', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        }),
      }}
      calculateMetadata={({ props }) => ({
        durationInFrames: computeTotalFrames(props.listings),
        fps: 30,
        width: 1920,
        height: 1080,
      })}
    />
  );
};
