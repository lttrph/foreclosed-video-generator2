import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { IntroSlide } from './components/IntroSlide';
import { TopDealsSlide } from './components/TopDealsSlide';
import { ChapterSlide } from './components/ChapterSlide';
import { PropertyCard } from './components/PropertyCard';
import { ComparisonSlide } from './components/ComparisonSlide';
import { OutroSlide } from './components/OutroSlide';
import {
  DEFAULT_SLIDE_FRAMES,
  INTRO_DURATION_FRAMES,
  OUTRO_DURATION_FRAMES,
  type PropertyListing,
  type StudioSettings,
} from '../scraper/types';
import {
  BROADCAST_THEME,
  getRegionSlug,
  groupListingsByRegion,
  pickTopDeals,
} from './theme';

export interface ManifestClipRef {
  audioPath: string;
  durationInFrames: number;
}

export interface MainVideoProps {
  listings: PropertyListing[];
  settings: StudioSettings;
  weekLabel: string;
  ambientTrackPath?: string;
  clips?: Record<string, ManifestClipRef>;
  introDurationFrames?: number;
  outroDurationFrames?: number;
}

const TOP_DEALS_FALLBACK_FRAMES = 180; // 7.5s
const CHAPTER_FALLBACK_FRAMES = 78; // 3.25s
const COMPARISON_FALLBACK_FRAMES = 156; // 6.5s

export function buildEpisodeFrameTotal(
  listings: PropertyListing[],
  clips?: Record<string, ManifestClipRef>,
  introFallback = INTRO_DURATION_FRAMES,
  outroFallback = OUTRO_DURATION_FRAMES,
): number {
  const introF = clips?.['intro']?.durationInFrames ?? introFallback;
  const topDealsF = clips?.['top-deals']?.durationInFrames ?? TOP_DEALS_FALLBACK_FRAMES;
  const groups = groupListingsByRegion(listings);
  const bodyF = groups.reduce((acc, g) => {
    const chF = clips?.[getRegionSlug(g.region)]?.durationInFrames ?? CHAPTER_FALLBACK_FRAMES;
    const itemsF = g.items.reduce((sum, { listing }) => {
      const k = listing.id.replace(/[^a-zA-Z0-9_-]/g, '');
      return sum + (clips?.[k]?.durationInFrames ?? listing.durationInFrames ?? DEFAULT_SLIDE_FRAMES);
    }, 0);
    return acc + chF + itemsF;
  }, 0);
  const compF = COMPARISON_FALLBACK_FRAMES;
  const outroF = clips?.['outro']?.durationInFrames ?? outroFallback;
  return introF + topDealsF + bodyF + compF + outroF;
}

export const MainVideo: React.FC<MainVideoProps> = ({
  listings,
  settings,
  weekLabel,
  ambientTrackPath = 'audio/ambient-original.mp3',
  clips,
  introDurationFrames = INTRO_DURATION_FRAMES,
  outroDurationFrames = OUTRO_DURATION_FRAMES,
}) => {
  const shouldPlayMusic =
    settings.includeProceduralMusic !== false && Boolean(ambientTrackPath);

  const groups = groupListingsByRegion(listings);
  const topDeals = pickTopDeals(listings, 3);

  let cursor = 0;
  const introClip = clips?.['intro'];
  const introFrames = introClip?.durationInFrames ?? introDurationFrames;
  const introFrom = cursor;
  cursor += introFrames;

  const topDealsClip = clips?.['top-deals'];
  const topDealsFrames = topDealsClip?.durationInFrames ?? TOP_DEALS_FALLBACK_FRAMES;
  const topDealsFrom = cursor;
  cursor += topDealsFrames;

  const sequences: React.ReactNode[] = [];
  let previousListing: PropertyListing | undefined;

  groups.forEach((group, groupIdx) => {
    const regionKey = getRegionSlug(group.region);
    const regionClip = clips?.[regionKey];
    const chFrames = regionClip?.durationInFrames ?? CHAPTER_FALLBACK_FRAMES;
    const chFrom = cursor;
    cursor += chFrames;

    sequences.push(
      <Sequence key={regionKey} from={chFrom} durationInFrames={chFrames}>
        <ChapterSlide
          chapterNumber={groupIdx + 1}
          region={group.region}
          listingCount={group.items.length}
          audioPath={regionClip?.audioPath ?? null}
          durationInFrames={chFrames}
        />
      </Sequence>,
    );

    group.items.forEach(({ listing, globalIndex }) => {
      const k = listing.id.replace(/[^a-zA-Z0-9_-]/g, '');
      const clip = clips?.[k];
      const dur = clip?.durationInFrames ?? listing.durationInFrames ?? DEFAULT_SLIDE_FRAMES;
      const from = cursor;
      cursor += dur;

      sequences.push(
        <Sequence key={listing.id} from={from} durationInFrames={dur}>
          <PropertyCard
            property={listing}
            allListings={listings}
            previousListing={previousListing}
            index={globalIndex}
            total={listings.length}
            brokerageName={settings.brokerageName}
            durationInFrames={dur}
            visualMode={settings.visualMode ?? 'safe-cards'}
            audioPath={clip?.audioPath ?? listing.audioPath ?? null}
          />
        </Sequence>,
      );

      previousListing = listing;
    });
  });

  const comparisonFrom = cursor;
  cursor += COMPARISON_FALLBACK_FRAMES;

  const outroClip = clips?.['outro'];
  const outroFrames = outroClip?.durationInFrames ?? outroDurationFrames;
  const outroFrom = cursor;

  return (
    <AbsoluteFill style={{ backgroundColor: BROADCAST_THEME.bg }}>
      {shouldPlayMusic ? (
        <Audio
          src={staticFile(ambientTrackPath)}
          volume={settings.ambientVolume ?? 0.08}
          loop
        />
      ) : null}

      <Sequence from={introFrom} durationInFrames={introFrames}>
        <IntroSlide
          listings={listings}
          settings={settings}
          weekLabel={weekLabel}
          audioPath={introClip?.audioPath ?? null}
          durationInFrames={introFrames}
        />
      </Sequence>

      <Sequence from={topDealsFrom} durationInFrames={topDealsFrames}>
        <TopDealsSlide
          deals={topDeals}
          brokerageName={settings.brokerageName}
          audioPath={topDealsClip?.audioPath ?? null}
          durationInFrames={topDealsFrames}
        />
      </Sequence>

      {sequences}

      <Sequence from={comparisonFrom} durationInFrames={COMPARISON_FALLBACK_FRAMES}>
        <ComparisonSlide listings={listings} brokerageName={settings.brokerageName} />
      </Sequence>

      <Sequence from={outroFrom} durationInFrames={outroFrames}>
        <OutroSlide
          settings={settings}
          totalListings={listings.length}
          audioPath={outroClip?.audioPath ?? null}
          durationInFrames={outroFrames}
        />
      </Sequence>
    </AbsoluteFill>
  );
};
