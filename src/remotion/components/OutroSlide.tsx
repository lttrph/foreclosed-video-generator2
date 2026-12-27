import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  useCurrentFrame,
} from 'remotion';
import type { StudioSettings } from '../../scraper/types';

interface OutroSlideProps {
  settings: StudioSettings;
  totalListings: number;
}

export const OutroSlide: React.FC<OutroSlideProps> = ({
  settings,
  totalListings,
}) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 18], [0, 1], {
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        background: 'linear-gradient(135deg, #0D2B22 0%, #0F172A 60%, #0B1220 100%)',
        color: '#F8FAFC',
        padding: '96px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        opacity,
        fontFamily: 'Plus Jakarta Sans, DM Sans, sans-serif',
      }}
    >
      <div style={{ fontSize: 28, fontWeight: 700, color: '#6EE7B7' }}>
        {settings.brokerageName}
      </div>

      <div style={{ maxWidth: 1200 }}>
        <h2
          style={{
            fontSize: 72,
            fontWeight: 700,
            lineHeight: 1.08,
            margin: 0,
            letterSpacing: '-0.03em',
          }}
        >
          Ready to Represent Buyers on These {totalListings} Foreclosed Assets?
        </h2>
        <p style={{ fontSize: 28, color: '#CBD5E1', marginTop: 28, lineHeight: 1.45 }}>
          Request official bidding forms, title verification checklists, and site
          inspection schedules directly through our acquisition desk.
        </p>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 32,
          borderTop: '1px solid rgba(148,163,184,0.28)',
          paddingTop: 36,
        }}
      >
        <div>
          <div style={{ fontSize: 20, color: '#94A3B8', marginBottom: 8 }}>
            Accredited Broker Lead
          </div>
          <div style={{ fontSize: 34, fontWeight: 700 }}>{settings.agentName}</div>
          <div style={{ fontSize: 22, color: '#CBD5E1', marginTop: 6 }}>
            {settings.agentLicense}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 20, color: '#94A3B8', marginBottom: 8 }}>
            Direct Bid Desk
          </div>
          <div
            style={{
              fontSize: 30,
              fontWeight: 600,
              fontFamily: 'JetBrains Mono, monospace',
            }}
          >
            {settings.contactPhone} · {settings.contactEmail}
          </div>
          <div style={{ fontSize: 22, color: '#6EE7B7', marginTop: 6 }}>
            {settings.ctaUrl}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
