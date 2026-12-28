import React from 'react';
import { Composition } from 'remotion';
import { MainVideo, buildEpisodeFrameTotal, type MainVideoProps, type ManifestClipRef } from './MainVideo';
import { ShortVideo, type ShortVideoProps } from './components/ShortCard';
import batchData from '../../data/current_batch.json';
import settingsData from '../../data/settings.json';
import manifestData from '../../data/voiceover_manifest.json';
import {
  DEFAULT_STUDIO_SETTINGS,
  type PropertyListing,
  type StudioSettings,
} from '../scraper/types';

interface ManifestFile {
  clips?: Record<string, ManifestClipRef>;
}

const VIDEO_FPS = 24;
const listings = batchData as PropertyListing[];
const settings: StudioSettings = {
  ...DEFAULT_STUDIO_SETTINGS,
  ...(settingsData as Partial<StudioSettings>),
  fps: VIDEO_FPS,
};
const manifest = (manifestData ?? {}) as ManifestFile;
const clips = manifest.clips ?? {};

export const RemotionRoot: React.FC = () => {
  const mainDuration = buildEpisodeFrameTotal(listings, clips);
  const defaultMainProps: MainVideoProps = {
    listings,
    settings,
    weekLabel: new Date().toLocaleDateString('en-PH', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
    clips,
  };

  const firstListing = listings[0];
  const shortCtaClip = clips['short-cta'];
  const shortCtaFrames = shortCtaClip?.durationInFrames ?? 78;
  const defaultShortProps: ShortVideoProps = {
    listing: firstListing,
    allListings: listings,
    index: 0,
    total: listings.length,
    settings,
    shortCtaAudioPath: shortCtaClip?.audioPath ?? null,
    shortCtaFrames,
  };

  return (
    <>
      <Composition
        id="MainVideo"
        component={MainVideo as unknown as React.FC<Record<string, unknown>>}
        durationInFrames={mainDuration}
        fps={VIDEO_FPS}
        width={1280}
        height={720}
        defaultProps={defaultMainProps as unknown as Record<string, unknown>}
        calculateMetadata={({ props }) => {
          const typed = props as unknown as MainVideoProps;
          return {
            durationInFrames: buildEpisodeFrameTotal(
              typed.listings ?? listings,
              typed.clips ?? clips,
            ),
            fps: VIDEO_FPS,
            width: 1280,
            height: 720,
          };
        }}
      />

      <Composition
        id="ShortVideo"
        component={ShortVideo as unknown as React.FC<Record<string, unknown>>}
        durationInFrames={(firstListing?.durationInFrames ?? 432) + shortCtaFrames}
        fps={VIDEO_FPS}
        width={720}
        height={1280}
        defaultProps={defaultShortProps as unknown as Record<string, unknown>}
        calculateMetadata={({ props }) => {
          const typed = props as unknown as ShortVideoProps;
          const bodyF = typed.listing?.durationInFrames ?? 432;
          const ctaF = typed.shortCtaFrames ?? 78;
          return {
            durationInFrames: bodyF + ctaF,
            fps: VIDEO_FPS,
            width: 720,
            height: 1280,
          };
        }}
      />
    </>
  );
};
