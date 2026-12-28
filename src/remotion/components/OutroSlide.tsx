import React from 'react';
import {
  AbsoluteFill,
  Audio,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { PhilippinesZoomMap } from '../../components/PhilippinesZoomMap';
import type { StudioSettings } from '../../scraper/types';
import { BROADCAST_THEME } from '../theme';

interface OutroSlideProps {
  settings: StudioSettings;
  totalListings: number;
  audioPath?: string | null;
  durationInFrames: number;
}

export const OutroSlide: React.FC<OutroSlideProps> = ({
  settings,
  totalListings,
  audioPath,
  durationInFrames,
}) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 14], [0, 1], { extrapolateRight: 'clamp' });
  const progress = Math.min(1, frame / Math.max(1, durationInFrames));
  const channelUrl =
    settings.ctaUrl?.trim() || 'https://www.youtube.com/@PrimeAssetRealtyPH';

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

      <div
        style={{
          position: 'absolute',
          right: -40,
          top: -20,
          bottom: -20,
          width: 720,
          opacity: 0.6,
        }}
      >
        <PhilippinesZoomMap
          city="Cebu City"
          province="Cebu"
          region="Visayas"
          progress={progress}
          width={760}
          height={760}
          zoomStrength={0.16}
        />
      </div>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(120deg, rgba(11,12,16,0.98) 0%, rgba(11,12,16,0.9) 55%, rgba(11,12,16,0.38) 100%)',
        }}
      />

      <AbsoluteFill
        style={{
          padding: '62px 72px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          opacity,
        }}
      >
        <div
          style={{
            fontFamily: BROADCAST_THEME.serif,
            fontSize: 22,
            fontWeight: 600,
            color: BROADCAST_THEME.goldBright,
          }}
        >
          {settings.brokerageName}
        </div>

        <div style={{ maxWidth: 740 }}>
          <div
            style={{
              fontSize: 13,
              letterSpacing: '0.18em',
              textTransform: 'uppercase',
              color: BROADCAST_THEME.gold,
              marginBottom: 16,
              fontWeight: 600,
            }}
          >
            Weekly Property Updates
          </div>
          <h2
            style={{
              fontFamily: BROADCAST_THEME.serif,
              fontSize: 52,
              fontWeight: 600,
              lineHeight: 1.08,
              margin: 0,
              letterSpacing: '-0.02em',
            }}
          >
            Follow {settings.brokerageName} for All {totalListings} Weekly Listings
          </h2>
          <p
            style={{
              fontSize: 19,
              color: BROADCAST_THEME.inkMuted,
              marginTop: 20,
              lineHeight: 1.55,
              maxWidth: 640,
            }}
          >
            Check the video description for official institution links and bidding reminders. Always verify titles, taxes, and occupancy directly with the issuing bank or Pag-IBIG branch.
          </p>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 24,
            borderTop: `1px solid ${BROADCAST_THEME.border}`,
            paddingTop: 26,
            maxWidth: 780,
          }}
        >
          <div>
            <div
              style={{
                fontSize: 11,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color: BROADCAST_THEME.inkSubtle,
                marginBottom: 6,
              }}
            >
              YouTube Channel
            </div>
            <div
              style={{
                fontSize: 20,
                fontWeight: 500,
                fontFamily: BROADCAST_THEME.mono,
                color: BROADCAST_THEME.goldBright,
              }}
            >
              {channelUrl}
            </div>
          </div>

          <div
            style={{
              fontSize: 13,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color: BROADCAST_THEME.inkMuted,
            }}
          >
            Like · Subscribe · New Briefing Every Monday
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
