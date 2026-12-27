import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { PhilippinesZoomMap } from '../../components/PhilippinesZoomMap';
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
    [index % 2 === 0 ? -8 : 8, index % 2 === 0 ? 8 : -8],
    { extrapolateRight: 'clamp' },
  );
  const fadeIn = interpolate(frame, [0, 12], [0, 1], {
    extrapolateRight: 'clamp',
  });
  const barProgress = interpolate(frame, [8, 38], [0, 1], {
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
        backgroundColor: '#070E1A',
        color: '#F8FAFC',
        fontFamily: 'Plus Jakarta Sans, DM Sans, sans-serif',
        overflow: 'hidden',
      }}
    >
      {property.audioPath ? (
        <Audio src={staticFile(property.audioPath.replace(/^\/+/, ''))} />
      ) : null}

      {/* Background Layer: Animated offline Philippines zoom map in safe-cards mode */}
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
        <AbsoluteFill>
          <PhilippinesZoomMap
            city={property.location.city}
            province={property.location.province}
            region={property.location.region}
            progress={progress}
            width={1280}
            height={720}
          />
        </AbsoluteFill>
      )}

      {/* Contrast Scrim — preserves crisp text legibility while letting the animated map shine through */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: usePhoto
            ? 'linear-gradient(180deg, rgba(15,23,42,0.72) 0%, rgba(15,23,42,0.22) 42%, rgba(15,23,42,0.92) 100%)'
            : 'linear-gradient(95deg, rgba(7,14,26,0.74) 0%, rgba(7,14,26,0.34) 48%, rgba(7,14,26,0.68) 100%)',
        }}
      />

      {/* Foreground Content natively proportioned for 1280x720 */}
      <AbsoluteFill
        style={{
          padding: '38px 50px 44px',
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                backgroundColor: SOURCE_ACCENT[property.source],
                color: '#FFFFFF',
                padding: '6px 16px',
                borderRadius: 5,
                fontSize: 15,
                fontWeight: 700,
              }}
            >
              {property.source}
            </div>
            <div
              style={{
                backgroundColor: occupancy.bg,
                color: occupancy.fg,
                padding: '6px 14px',
                borderRadius: 5,
                fontSize: 14,
                fontWeight: 700,
              }}
            >
              {occupancy.label}
            </div>
          </div>

          <div
            style={{
              fontSize: 15,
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
              gridTemplateColumns: '1.15fr 0.85fr',
              gap: 32,
              alignItems: 'center',
              margin: '16px 0',
            }}
          >
            <div>
              <div style={{ fontSize: 18, color: '#6EE7B7', fontWeight: 600 }}>
                {property.propertyType} · {property.location.region ?? 'Philippines'}
              </div>
              <h2
                style={{
                  fontSize: 48,
                  fontWeight: 700,
                  lineHeight: 1.06,
                  margin: '10px 0 0',
                  letterSpacing: '-0.03em',
                }}
              >
                {property.location.city}, {property.location.province}
              </h2>
              <div
                style={{
                  fontSize: 18,
                  color: '#E2E8F0',
                  marginTop: 12,
                  lineHeight: 1.4,
                  maxWidth: 600,
                }}
              >
                {property.location.fullAddress}
              </div>
              <div
                style={{
                  marginTop: 14,
                  fontSize: 14,
                  color: '#94A3B8',
                  fontFamily: 'JetBrains Mono, monospace',
                }}
              >
                Ref Code: {property.propertyCode ?? property.id} · Offline Animated PH Map
              </div>
            </div>

            <div
              style={{
                backgroundColor: 'rgba(10, 18, 34, 0.86)',
                border: '1px solid rgba(148, 163, 184, 0.34)',
                borderRadius: 12,
                padding: '24px 28px',
              }}
            >
              <div style={{ fontSize: 14, color: '#94A3B8' }}>Minimum Bid Price</div>
              <div
                style={{
                  fontSize: 38,
                  fontWeight: 700,
                  color: '#6EE7B7',
                  fontFamily: 'JetBrains Mono, monospace',
                  marginTop: 4,
                }}
              >
                {formatPhp(property.minimumBidPrice)}
              </div>

              {discountPct !== null && property.estimatedMarketValue ? (
                <div style={{ marginTop: 14 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 13,
                      color: '#CBD5E1',
                      marginBottom: 6,
                    }}
                  >
                    <span>Est. Market Value: {formatPhp(property.estimatedMarketValue)}</span>
                    <span style={{ color: '#6EE7B7', fontWeight: 700 }}>
                      -{discountPct}% below est.
                    </span>
                  </div>
                  <div
                    style={{
                      height: 8,
                      backgroundColor: 'rgba(148,163,184,0.22)',
                      borderRadius: 4,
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
                  gap: 14,
                  marginTop: 16,
                  paddingTop: 12,
                  borderTop: '1px solid rgba(148,163,184,0.2)',
                  fontSize: 15,
                  fontFamily: 'JetBrains Mono, monospace',
                }}
              >
                <div>
                  <div style={{ fontSize: 12, color: '#94A3B8', fontFamily: 'DM Sans, sans-serif' }}>
                    Lot / Floor Area
                  </div>
                  <div style={{ marginTop: 2 }}>
                    {property.lotAreaSqm ? `${property.lotAreaSqm}m²` : '—'} /{' '}
                    {property.floorAreaSqm ? `${property.floorAreaSqm}m²` : '—'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 12, color: '#94A3B8', fontFamily: 'DM Sans, sans-serif' }}>
                    Price per sqm
                  </div>
                  <div style={{ marginTop: 2, color: '#FCD34D' }}>
                    {pricePerSqm ? formatPhp(pricePerSqm) : 'Verify'}
                  </div>
                </div>
              </div>

              <div
                style={{
                  marginTop: 12,
                  fontSize: 14,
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
                gap: 32,
              }}
            >
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 16, color: '#CBD5E1', marginBottom: 6 }}>
                  {property.propertyType} · {property.location.region ?? 'Philippines'}
                </div>
                <h2
                  style={{
                    fontSize: 38,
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
                    fontSize: 16,
                    color: '#E2E8F0',
                    marginTop: 8,
                    maxWidth: 640,
                  }}
                >
                  {property.location.fullAddress}
                </div>
              </div>

              <div
                style={{
                  backgroundColor: 'rgba(15, 23, 42, 0.86)',
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  borderRadius: 10,
                  padding: '18px 24px',
                  minWidth: 300,
                }}
              >
                <div style={{ fontSize: 13, color: '#94A3B8', marginBottom: 4 }}>
                  Minimum Bid Price
                </div>
                <div
                  style={{
                    fontSize: 32,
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
                    gap: 16,
                    marginTop: 10,
                    fontSize: 14,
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
                    marginTop: 10,
                    paddingTop: 8,
                    borderTop: '1px solid rgba(148,163,184,0.2)',
                    fontSize: 13,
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
              marginTop: 14,
              padding: '12px 18px',
              backgroundColor: 'rgba(10, 18, 34, 0.8)',
              borderRadius: 6,
              fontSize: 15,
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
          height: 6,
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
