import React from 'react';
import {
  AbsoluteFill,
  Audio,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { PhilippinesZoomMap } from '../../components/PhilippinesZoomMap';
import { BROADCAST_THEME, REGION_TAGLINE } from '../theme';

interface ChapterSlideProps {
  chapterNumber: number;
  region: 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao';
  listingCount: number;
  audioPath?: string | null;
  durationInFrames: number;
}

const REGION_CENTER_CITY: Record<'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao', { city: string; province: string }> = {
  'Metro Manila': { city: 'Manila', province: 'Metro Manila' },
  Luzon: { city: 'Santa Rosa', province: 'Laguna' },
  Visayas: { city: 'Cebu City', province: 'Cebu' },
  Mindanao: { city: 'Davao City', province: 'Davao del Sur' },
};

export const ChapterSlide: React.FC<ChapterSlideProps> = ({
  chapterNumber,
  region,
  listingCount,
  audioPath,
  durationInFrames,
}) => {
  const frame = useCurrentFrame();
  const fade = interpolate(frame, [0, 12], [0, 1], { extrapolateRight: 'clamp' });
  const progress = Math.min(1, frame / Math.max(1, durationInFrames));
  const center = REGION_CENTER_CITY[region];

  return (
    <AbsoluteFill
      style={{
        backgroundColor: BROADCAST_THEME.bg,
        color: BROADCAST_THEME.ink,
        fontFamily: BROADCAST_THEME.sans,
        display: 'grid',
        gridTemplateColumns: '1.2fr 0.8fr',
        opacity: fade,
        overflow: 'hidden',
      }}
    >
      {audioPath ? <Audio src={staticFile(audioPath.replace(/^\/+/, ''))} /> : null}

      <div
        style={{
          padding: '64px 72px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            fontFamily: BROADCAST_THEME.mono,
            fontSize: 14,
            letterSpacing: '0.18em',
            color: BROADCAST_THEME.gold,
            marginBottom: 18,
          }}
        >
          SECTION 0{chapterNumber}
        </div>
        <h2
          style={{
            fontFamily: BROADCAST_THEME.serif,
            fontSize: 64,
            fontWeight: 600,
            lineHeight: 1.04,
            margin: 0,
            letterSpacing: '-0.025em',
          }}
        >
          {region}
        </h2>
        <div
          style={{
            width: 96,
            height: 1.5,
            backgroundColor: BROADCAST_THEME.gold,
            marginTop: 26,
            marginBottom: 22,
          }}
        />
        <p
          style={{
            fontSize: 20,
            color: BROADCAST_THEME.inkMuted,
            lineHeight: 1.5,
            margin: 0,
            maxWidth: 460,
          }}
        >
          {REGION_TAGLINE[region]}
        </p>
        <div
          style={{
            marginTop: 28,
            fontSize: 14,
            color: BROADCAST_THEME.inkSubtle,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
          }}
        >
          {listingCount} {listingCount === 1 ? 'Property Featured' : 'Properties Featured'}
        </div>
      </div>

      <div
        style={{
          position: 'relative',
          borderLeft: `1px solid ${BROADCAST_THEME.border}`,
          overflow: 'hidden',
        }}
      >
        <PhilippinesZoomMap
          city={center.city}
          province={center.province}
          region={region}
          progress={progress}
          width={500}
          height={720}
          zoomStrength={0.55}
        />
      </div>
    </AbsoluteFill>
  );
};
