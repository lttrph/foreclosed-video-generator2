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
  masterVoiceoverPath?: string | null;
  introDurationFrames?: number;
  outroDurationFrames?: number;
}

export const MainVideo: React.FC<MainVideoProps> = ({
  listings,
  settings,
  weekLabel,
  ambientTrackPath = 'audio/ambient-original.mp3',
  masterVoiceoverPath = null,
  introDurationFrames = INTRO_DURATION_FRAMES,
  outroDurationFrames = OUTRO_DURATION_FRAMES,
}) => {
  let cursorFrame = introDurationFrames;
  const shouldPlayMusic =
    settings.includeProceduralMusic !== false && Boolean(ambientTrackPath);

  return (
    <AbsoluteFill style={{ backgroundColor: '#070E1A' }}>
      {/* Optional single continuous CapCut master voiceover (Stage 2) */}
      {masterVoiceoverPath ? (
        <Audio src={staticFile(masterVoiceoverPath)} volume={1.0} />
      ) : null}

      {/* 100% original copyright-free procedural ambient bed */}
      {shouldPlayMusic ? (
        <Audio
          src={staticFile(ambientTrackPath)}
          volume={settings.ambientVolume ?? 0.08}
          loop
        />
      ) : null}

      <Sequence from={0} durationInFrames={introDurationFrames}>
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

      <Sequence from={cursorFrame} durationInFrames={outroDurationFrames}>
        <OutroSlide settings={settings} totalListings={listings.length} />
      </Sequence>
    </AbsoluteFill>
  );
};
