import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import {
  formatPhp,
  getPricePerSqm,
  type PropertyListing,
} from '../../scraper/types';

interface PropertyCardProps {
  property: PropertyListing;
  index: number;
  total: number;
  brokerageName: string;
  durationInFrames: number;
  visualMode?: 'safe-cards' | 'downloaded-photos';
}

const SOURCE_ACCENT: Record<PropertyListing['source'], string> = {
  'Pag-IBIG': '#0F766E',
  BDO: '#1D4ED8',
  BPI: '#991B1B',
  SecurityBank: '#1E3A8A',
};

const OCCUPANCY_STYLE: Record<
  PropertyListing['occupancyStatus'],
  { bg: string; fg: string; label: string }
> = {
  Unoccupied: { bg: '#DCFCE7', fg: '#166534', label: 'Unoccupied' },
  Occupied: { bg: '#FEE2E2', fg: '#991B1B', label: 'Occupied — Verify Turnover' },
  Unknown: { bg: '#FEF3C7', fg: '#92400E', label: 'Occupancy Unverified' },
};

export const PropertyCard: React.FC<PropertyCardProps> = ({
  property,
  index,
  total,
  brokerageName,
  durationInFrames,
  visualMode = 'safe-cards',
}) => {
  const frame = useCurrentFrame();

  const zoom = interpolate(frame, [0, durationInFrames], [1.0, 1.07], {
    extrapolateRight: 'clamp',
  });
  const panX = interpolate(
    frame,
    [0, durationInFrames],
    [index % 2 === 0 ? -10 : 10, index % 2 === 0 ? 10 : -10],
    { extrapolateRight: 'clamp' },
  );
  const fadeIn = interpolate(frame, [0, 14], [0, 1], {
    extrapolateRight: 'clamp',
  });
  const barProgress = interpolate(frame, [10, 48], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const progress = Math.min(1, frame / Math.max(1, durationInFrames));

  const pricePerSqm = getPricePerSqm(property);
  const occupancy = OCCUPANCY_STYLE[property.occupancyStatus];
  const discountPct =
    property.estimatedMarketValue &&
    property.estimatedMarketValue > property.minimumBidPrice
      ? Math.round(
          ((property.estimatedMarketValue - property.minimumBidPrice) /
            property.estimatedMarketValue) *
            100,
        )
      : null;

  const usePhoto =
    visualMode === 'downloaded-photos' && Boolean(property.imageUrl);
  const resolvedImageSrc = usePhoto
    ? property.imageUrl.startsWith('/')
      ? staticFile(property.imageUrl.replace(/^\/+/, ''))
      : property.imageUrl
    : null;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#0F172A',
        color: '#F8FAFC',
        fontFamily: 'Plus Jakarta Sans, DM Sans, sans-serif',
        overflow: 'hidden',
      }}
    >
      {property.audioPath ? (
        <Audio src={staticFile(property.audioPath.replace(/^\/+/, ''))} />
      ) : null}

      {/* Background Layer: 100% original architectural blueprint graphic in safe-cards mode */}
      {resolvedImageSrc ? (
        <Img
          src={resolvedImageSrc}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: `scale(${zoom}) translateX(${panX}px)`,
          }}
        />
      ) : (
        <AbsoluteFill
          style={{
            background:
              'linear-gradient(135deg, #0B1220 0%, #0F172A 52%, #0C2A23 100%)',
          }}
        >
          {/* Subtle original vector blueprint grid — zero external copyrighted media */}
          <svg
            viewBox="0 0 1920 1080"
            width="1920"
            height="1080"
            style={{
              position: 'absolute',
              inset: 0,
              opacity: 0.16,
              transform: `scale(${zoom}) translateX(${panX * 0.4}px)`,
            }}
          >
            <defs>
              <pattern
                id={`grid-${index}`}
                width="80"
                height="80"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 80 0 L 0 0 0 80"
                  fill="none"
                  stroke="#94A3B8"
                  strokeWidth="1"
                />
              </pattern>
            </defs>
            <rect width="1920" height="1080" fill={`url(#grid-${index})`} />
            <rect
              x="1220"
              y="180"
              width="480"
              height="320"
              rx="12"
              fill="none"
              stroke="#34D399"
              strokeWidth="2"
            />
            <line
              x1="1220"
              y1="260"
              x2="1700"
              y2="260"
              stroke="#34D399"
              strokeWidth="1.5"
            />
            <circle cx="1460" cy="390" r="88" fill="none" stroke="#6EE7B7" strokeWidth="1.5" />
          </svg>
        </AbsoluteFill>
      )}

      {/* Contrast Scrim */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: usePhoto
            ? 'linear-gradient(180deg, rgba(15,23,42,0.72) 0%, rgba(15,23,42,0.22) 42%, rgba(15,23,42,0.92) 100%)'
            : 'linear-gradient(180deg, rgba(11,18,32,0.5) 0%, rgba(11,18,32,0.15) 50%, rgba(11,18,32,0.78) 100%)',
        }}
      />

      {/* Foreground Content */}
      <AbsoluteFill
        style={{
          padding: '56px 76px 68px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          opacity: fadeIn,
        }}
      >
        {/* Top Metadata Row */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <div
              style={{
                backgroundColor: SOURCE_ACCENT[property.source],
                color: '#FFFFFF',
                padding: '10px 22px',
                borderRadius: 6,
                fontSize: 22,
                fontWeight: 700,
              }}
            >
              {property.source}
            </div>
            <div
              style={{
                backgroundColor: occupancy.bg,
                color: occupancy.fg,
                padding: '10px 20px',
                borderRadius: 6,
                fontSize: 20,
                fontWeight: 700,
              }}
            >
              {occupancy.label}
            </div>
          </div>

          <div
            style={{
              fontSize: 22,
              fontFamily: 'JetBrains Mono, monospace',
              color: '#E2E8F0',
              fontWeight: 500,
            }}
          >
            {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')} ·{' '}
            {brokerageName}
          </div>
        </div>

        {/* Center Safe-Card Valuation Comparison Strip */}
        {!usePhoto ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1.2fr 0.8fr',
              gap: 48,
              alignItems: 'center',
              margin: '24px 0',
            }}
          >
            <div>
              <div style={{ fontSize: 26, color: '#6EE7B7', fontWeight: 600 }}>
                {property.propertyType} · {property.location.region ?? 'Philippines'}
              </div>
              <h2
                style={{
                  fontSize: 72,
                  fontWeight: 700,
                  lineHeight: 1.05,
                  margin: '14px 0 0',
                  letterSpacing: '-0.03em',
                }}
              >
                {property.location.city}, {property.location.province}
              </h2>
              <div
                style={{
                  fontSize: 26,
                  color: '#CBD5E1',
                  marginTop: 18,
                  lineHeight: 1.4,
                  maxWidth: 920,
                }}
              >
                {property.location.fullAddress}
              </div>
              <div
                style={{
                  marginTop: 22,
                  fontSize: 20,
                  color: '#94A3B8',
                  fontFamily: 'JetBrains Mono, monospace',
                }}
              >
                Ref Code: {property.propertyCode ?? property.id} · Original Graphic Briefing
              </div>
            </div>

            <div
              style={{
                backgroundColor: 'rgba(15, 23, 42, 0.88)',
                border: '1px solid rgba(148, 163, 184, 0.32)',
                borderRadius: 16,
                padding: '34px 40px',
              }}
            >
              <div style={{ fontSize: 20, color: '#94A3B8' }}>Minimum Bid Price</div>
              <div
                style={{
                  fontSize: 56,
                  fontWeight: 700,
                  color: '#6EE7B7',
                  fontFamily: 'JetBrains Mono, monospace',
                  marginTop: 6,
                }}
              >
                {formatPhp(property.minimumBidPrice)}
              </div>

              {discountPct !== null && property.estimatedMarketValue ? (
                <div style={{ marginTop: 22 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 18,
                      color: '#CBD5E1',
                      marginBottom: 8,
                    }}
                  >
                    <span>Est. Market Value: {formatPhp(property.estimatedMarketValue)}</span>
                    <span style={{ color: '#6EE7B7', fontWeight: 700 }}>
                      -{discountPct}% below est.
                    </span>
                  </div>
                  <div
                    style={{
                      height: 12,
                      backgroundColor: 'rgba(148,163,184,0.22)',
                      borderRadius: 6,
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${Math.round((property.minimumBidPrice / property.estimatedMarketValue) * 100 * barProgress)}%`,
                        backgroundColor: '#10B981',
                      }}
                    />
                  </div>
                </div>
              ) : null}

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 18,
                  marginTop: 24,
                  paddingTop: 18,
                  borderTop: '1px solid rgba(148,163,184,0.2)',
                  fontSize: 22,
                  fontFamily: 'JetBrains Mono, monospace',
                }}
              >
                <div>
                  <div style={{ fontSize: 16, color: '#94A3B8', fontFamily: 'DM Sans, sans-serif' }}>
                    Lot / Floor Area
                  </div>
                  <div style={{ marginTop: 4 }}>
                    {property.lotAreaSqm ? `${property.lotAreaSqm}m²` : '—'} /{' '}
                    {property.floorAreaSqm ? `${property.floorAreaSqm}m²` : '—'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 16, color: '#94A3B8', fontFamily: 'DM Sans, sans-serif' }}>
                    Price per sqm
                  </div>
                  <div style={{ marginTop: 4, color: '#FCD34D' }}>
                    {pricePerSqm ? formatPhp(pricePerSqm) : 'Verify'}
                  </div>
                </div>
              </div>

              <div
                style={{
                  marginTop: 18,
                  fontSize: 20,
                  color: '#FCD34D',
                  fontWeight: 600,
                }}
              >
                Bidding Deadline: {property.biddingDeadline ?? 'Confirm cutoff'}
              </div>
            </div>
          </div>
        ) : (
          <div style={{ marginTop: 'auto' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-end',
                gap: 48,
              }}
            >
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 24, color: '#CBD5E1', marginBottom: 10 }}>
                  {property.propertyType} · {property.location.region ?? 'Philippines'}
                </div>
                <h2
                  style={{
                    fontSize: 54,
                    fontWeight: 700,
                    lineHeight: 1.08,
                    margin: 0,
                    letterSpacing: '-0.02em',
                  }}
                >
                  {property.location.city}, {property.location.province}
                </h2>
                <div
                  style={{
                    fontSize: 24,
                    color: '#E2E8F0',
                    marginTop: 12,
                    maxWidth: 940,
                  }}
                >
                  {property.location.fullAddress}
                </div>
              </div>

              <div
                style={{
                  backgroundColor: 'rgba(15, 23, 42, 0.86)',
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  borderRadius: 12,
                  padding: '26px 34px',
                  minWidth: 420,
                }}
              >
                <div style={{ fontSize: 18, color: '#94A3B8', marginBottom: 6 }}>
                  Minimum Bid Price
                </div>
                <div
                  style={{
                    fontSize: 48,
                    fontWeight: 700,
                    color: '#6EE7B7',
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                >
                  {formatPhp(property.minimumBidPrice)}
                </div>
                <div
                  style={{
                    display: 'flex',
                    gap: 24,
                    marginTop: 14,
                    fontSize: 20,
                    color: '#E2E8F0',
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                >
                  <span>
                    {property.lotAreaSqm ? `Lot ${property.lotAreaSqm} sqm` : 'Lot N/A'}
                  </span>
                  <span>·</span>
                  <span>
                    {property.floorAreaSqm ? `Flr ${property.floorAreaSqm} sqm` : 'Flr N/A'}
                  </span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginTop: 14,
                    paddingTop: 12,
                    borderTop: '1px solid rgba(148,163,184,0.2)',
                    fontSize: 19,
                    color: '#FCD34D',
                    fontWeight: 600,
                  }}
                >
                  <span>
                    {pricePerSqm ? `${formatPhp(pricePerSqm)} / sqm` : 'Verify appraisal'}
                  </span>
                  <span>Bid by: {property.biddingDeadline ?? 'Confirm cutoff'}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {property.narrationScript ? (
          <div
            style={{
              marginTop: 20,
              padding: '16px 24px',
              backgroundColor: 'rgba(15, 23, 42, 0.78)',
              borderRadius: 8,
              fontSize: 22,
              lineHeight: 1.4,
              color: '#F1F5F9',
            }}
          >
            {property.narrationScript}
          </div>
        ) : null}
      </AbsoluteFill>

      {/* Bottom Slide Progress Track */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 8,
          backgroundColor: 'rgba(255,255,255,0.16)',
        }}
      >
        <div
          style={{
            width: `${progress * 100}%`,
            height: '100%',
            backgroundColor: '#10B981',
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
