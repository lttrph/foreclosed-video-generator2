import React from 'react';
import {
  AbsoluteFill,
  Audio,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { PhilippinesZoomMap } from '../../components/PhilippinesZoomMap';
import {
  formatPhp,
  type PropertyListing,
  type StudioSettings,
} from '../../scraper/types';
import { BROADCAST_THEME } from '../theme';

interface IntroSlideProps {
  listings: PropertyListing[];
  settings: StudioSettings;
  weekLabel: string;
  audioPath?: string | null;
  durationInFrames: number;
}

export const IntroSlide: React.FC<IntroSlideProps> = ({
  listings,
  settings,
  weekLabel,
  audioPath,
  durationInFrames,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const fade = interpolate(frame, [0, 16], [0, 1], { extrapolateRight: 'clamp' });
  const rise = spring({ frame, fps, config: { damping: 22, stiffness: 90 } });
  const translateY = interpolate(rise, [0, 1], [22, 0]);
  const progress = Math.min(1, frame / Math.max(1, durationInFrames));
  const lineScale = interpolate(frame, [8, 36], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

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
        backgroundColor: BROADCAST_THEME.bg,
        color: BROADCAST_THEME.ink,
        fontFamily: BROADCAST_THEME.sans,
        overflow: 'hidden',
      }}
    >
      {audioPath ? <Audio src={staticFile(audioPath.replace(/^\/+/, ''))} /> : null}

      {/* Clean stylized archipelago backdrop (no fake mockup house) */}
      <div
        style={{
          position: 'absolute',
          right: -40,
          top: -20,
          bottom: -20,
          width: 720,
          opacity: 0.72,
        }}
      >
        <PhilippinesZoomMap
          city="Manila"
          province="Metro Manila"
          region="Metro Manila"
          progress={progress}
          width={760}
          height={760}
          zoomStrength={0.18}
        />
      </div>

      {/* Editorial warm obsidian vignette scrim */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(105deg, rgba(11,12,16,0.98) 0%, rgba(11,12,16,0.88) 46%, rgba(11,12,16,0.32) 100%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(180deg, rgba(11,12,16,0.55) 0%, rgba(11,12,16,0) 35%, rgba(11,12,16,0.86) 100%)',
        }}
      />

      <AbsoluteFill
        style={{
          padding: '54px 68px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          opacity: fade,
        }}
      >
        {/* Top Wordmark Row */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div
            style={{
              fontFamily: BROADCAST_THEME.serif,
              fontSize: 22,
              fontWeight: 600,
              letterSpacing: '0.01em',
              color: BROADCAST_THEME.ink,
            }}
          >
            {settings.brokerageName}
          </div>
          <div
            style={{
              fontSize: 14,
              color: BROADCAST_THEME.inkMuted,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
            }}
          >
            {weekLabel}
          </div>
        </div>

        {/* Center Editorial Title */}
        <div
          style={{
            maxWidth: 760,
            transform: `translateY(${translateY}px)`,
          }}
        >
          <div
            style={{
              fontSize: 13,
              letterSpacing: '0.2em',
              textTransform: 'uppercase',
              color: BROADCAST_THEME.gold,
              fontWeight: 600,
              marginBottom: 18,
            }}
          >
            Weekly Foreclosed Property Briefing
          </div>

          <h1
            style={{
              fontFamily: BROADCAST_THEME.serif,
              fontSize: 60,
              lineHeight: 1.06,
              fontWeight: 600,
              margin: 0,
              letterSpacing: '-0.02em',
              color: BROADCAST_THEME.ink,
            }}
          >
            {listings.length} Curated Acquired Assets Across the Philippines
          </h1>

          <div
            style={{
              width: 140,
              height: 1.5,
              backgroundColor: BROADCAST_THEME.gold,
              marginTop: 26,
              transformOrigin: 'left center',
              transform: `scaleX(${lineScale})`,
            }}
          />

          <p
            style={{
              fontSize: 19,
              lineHeight: 1.55,
              color: BROADCAST_THEME.inkMuted,
              marginTop: 20,
              maxWidth: 620,
            }}
          >
            Bank and government foreclosed homes, condominiums, townhouses, and lots — reviewed weekly with pricing benchmarks and bidding dates.
          </p>
        </div>

        {/* Bottom Unboxed Figures Strip */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 40,
            borderTop: `1px solid ${BROADCAST_THEME.border}`,
            paddingTop: 24,
            maxWidth: 760,
          }}
        >
          <div>
            <div
              style={{
                fontSize: 12,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color: BROADCAST_THEME.inkSubtle,
              }}
            >
              Starting Minimum Bid
            </div>
            <div
              style={{
                marginTop: 6,
                fontSize: 28,
                fontWeight: 600,
                fontFamily: BROADCAST_THEME.mono,
                color: BROADCAST_THEME.goldBright,
              }}
            >
              {lowestBid > 0 ? formatPhp(lowestBid) : '—'}
            </div>
          </div>

          <div>
            <div
              style={{
                fontSize: 12,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color: BROADCAST_THEME.inkSubtle,
              }}
            >
              Unoccupied Ready
            </div>
            <div
              style={{
                marginTop: 6,
                fontSize: 28,
                fontWeight: 600,
                fontFamily: BROADCAST_THEME.mono,
                color: BROADCAST_THEME.ink,
              }}
            >
              {unoccupiedCount} of {listings.length}
            </div>
          </div>

          <div>
            <div
              style={{
                fontSize: 12,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color: BROADCAST_THEME.inkSubtle,
              }}
            >
              Partner Institutions
            </div>
            <div
              style={{
                marginTop: 6,
                fontSize: 28,
                fontWeight: 600,
                fontFamily: BROADCAST_THEME.mono,
                color: BROADCAST_THEME.ink,
              }}
            >
              {sourcesCount} Sources
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
