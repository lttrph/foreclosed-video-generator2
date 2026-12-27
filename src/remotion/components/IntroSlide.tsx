import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  formatPhp,
  type PropertyListing,
  type StudioSettings,
} from '../../scraper/types';

interface IntroSlideProps {
  listings: PropertyListing[];
  settings: StudioSettings;
  weekLabel: string;
}

export const IntroSlide: React.FC<IntroSlideProps> = ({
  listings,
  settings,
  weekLabel,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const titleProgress = spring({ frame, fps, config: { damping: 18 } });
  const opacity = interpolate(frame, [0, 14], [0, 1], {
    extrapolateRight: 'clamp',
  });
  const translateY = interpolate(titleProgress, [0, 1], [24, 0]);

  const unoccupiedCount = listings.filter(
    (item) => item.occupancyStatus === 'Unoccupied',
  ).length;
  const lowestBid =
    listings.length > 0
      ? Math.min(...listings.map((item) => item.minimumBidPrice))
      : 0;
  const sourcesCount = new Set(listings.map((item) => item.source)).size;

  return (
    <AbsoluteFill
      style={{
        background: 'linear-gradient(135deg, #0B1220 0%, #0F172A 55%, #0D2B22 100%)',
        color: '#F8FAFC',
        padding: '58px 64px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        fontFamily: 'Plus Jakarta Sans, DM Sans, sans-serif',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          opacity,
        }}
      >
        <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
          {settings.brokerageName}
        </div>
        <div style={{ fontSize: 16, color: '#94A3B8', fontWeight: 500 }}>
          {weekLabel} · 720p HD
        </div>
      </div>

      <div
        style={{
          opacity,
          transform: `translateY(${translateY}px)`,
          maxWidth: 920,
        }}
      >
        <div
          style={{
            fontSize: 16,
            color: '#6EE7B7',
            fontWeight: 600,
            marginBottom: 14,
            letterSpacing: '0.02em',
          }}
        >
          Weekly Philippine Acquired Assets Report · Taglish Edition
        </div>
        <h1
          style={{
            fontSize: 54,
            lineHeight: 1.08,
            fontWeight: 700,
            margin: 0,
            letterSpacing: '-0.03em',
          }}
        >
          {listings.length} New Foreclosed Properties Across the Philippines
        </h1>
        <p
          style={{
            fontSize: 21,
            lineHeight: 1.45,
            color: '#CBD5E1',
            marginTop: 18,
            maxWidth: 780,
          }}
        >
          {settings.videoSubtitle}
        </p>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 24,
          borderTop: '1px solid rgba(148,163,184,0.28)',
          paddingTop: 24,
          opacity,
        }}
      >
        <div>
          <div style={{ fontSize: 14, color: '#94A3B8', marginBottom: 6 }}>
            Lowest Minimum Bid
          </div>
          <div
            style={{
              fontSize: 30,
              fontWeight: 700,
              fontFamily: 'JetBrains Mono, monospace',
            }}
          >
            {lowestBid > 0 ? formatPhp(lowestBid) : '—'}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 14, color: '#94A3B8', marginBottom: 6 }}>
            Unoccupied & Ready
          </div>
          <div
            style={{
              fontSize: 30,
              fontWeight: 700,
              fontFamily: 'JetBrains Mono, monospace',
              color: '#6EE7B7',
            }}
          >
            {unoccupiedCount} of {listings.length}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 14, color: '#94A3B8', marginBottom: 6 }}>
            Active Institutions
          </div>
          <div
            style={{
              fontSize: 30,
              fontWeight: 700,
              fontFamily: 'JetBrains Mono, monospace',
            }}
          >
            {sourcesCount} Sources
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
