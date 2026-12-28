import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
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
  const zoom = interpolate(frame, [0, Math.max(1, durationInFrames)], [1.0, 1.06], {
    extrapolateRight: 'clamp',
  });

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

      <Img
        src={staticFile('assets/editorial/commercial.jpg')}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `scale(${zoom})`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(120deg, rgba(11,12,16,0.95) 0%, rgba(11,12,16,0.84) 55%, rgba(11,12,16,0.68) 100%)',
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
            Acquisition &amp; Bidding Desk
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
            Inquire on Any of These {totalListings} Foreclosed Properties
          </h2>
          <p
            style={{
              fontSize: 19,
              color: BROADCAST_THEME.inkMuted,
              marginTop: 20,
              lineHeight: 1.55,
              maxWidth: 620,
            }}
          >
            Message our desk for official bidding forms, title verification guidance, and scheduled site inspections. Subscribe for weekly updates.
          </p>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1.2fr',
            gap: 40,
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
              Accredited Broker
            </div>
            <div style={{ fontSize: 22, fontWeight: 600 }}>{settings.agentName}</div>
            <div style={{ fontSize: 14, color: BROADCAST_THEME.inkMuted, marginTop: 4 }}>
              {settings.agentLicense}
            </div>
          </div>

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
              Direct Contact
            </div>
            <div
              style={{
                fontSize: 18,
                fontWeight: 500,
                fontFamily: BROADCAST_THEME.mono,
                color: BROADCAST_THEME.ink,
              }}
            >
              {settings.contactPhone} · {settings.contactEmail}
            </div>
            <div
              style={{
                fontSize: 15,
                color: BROADCAST_THEME.goldBright,
                marginTop: 6,
              }}
            >
              {settings.ctaUrl}
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
