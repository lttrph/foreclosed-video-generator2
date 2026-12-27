import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { IntroSlide } from './components/IntroSlide';
import { PropertyCard } from './components/PropertyCard';
import { OutroSlide } from './components/OutroSlide';
import {
  DEFAULT_SLIDE_FRAMES,
  INTRO_DURATION_FRAMES,
  OUTRO_DURATION_FRAMES,
  type PropertyListing,
  type StudioSettings,
} from '../scraper/types';

export interface MainVideoProps {
  listings: PropertyListing[];
  settings: StudioSettings;
  weekLabel: string;
  ambientTrackPath?: string;
}

export const MainVideo: React.FC<MainVideoProps> = ({
  listings,
  settings,
  weekLabel,
  ambientTrackPath = 'audio/ambient-original.mp3',
}) => {
  let cursorFrame = INTRO_DURATION_FRAMES;
  const shouldPlayMusic = settings.includeProceduralMusic !== false && Boolean(ambientTrackPath);

  return (
    <AbsoluteFill style={{ backgroundColor: '#0F172A' }}>
      {shouldPlayMusic ? (
        <Audio
          src={staticFile(ambientTrackPath)}
          volume={settings.ambientVolume ?? 0.08}
          loop
        />
      ) : null}

      <Sequence from={0} durationInFrames={INTRO_DURATION_FRAMES}>
        <IntroSlide
          listings={listings}
          settings={settings}
          weekLabel={weekLabel}
        />
      </Sequence>

      {listings.map((property, index) => {
        const duration = property.durationInFrames ?? DEFAULT_SLIDE_FRAMES;
        const from = cursorFrame;
        cursorFrame += duration;

        return (
          <Sequence key={property.id} from={from} durationInFrames={duration}>
            <PropertyCard
              property={property}
              index={index}
              total={listings.length}
              brokerageName={settings.brokerageName}
              durationInFrames={duration}
              visualMode={settings.visualMode ?? 'safe-cards'}
            />
          </Sequence>
        );
      })}

      <Sequence from={cursorFrame} durationInFrames={OUTRO_DURATION_FRAMES}>
        <OutroSlide settings={settings} totalListings={listings.length} />
      </Sequence>
    </AbsoluteFill>
  );
};
