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
import {
  BROADCAST_THEME,
  SOURCE_META,
  estimateMonthlyAmortization,
  getActiveCaption,
  getDiscountPercent,
  getOccupancyLabel,
  getRealListingImagePath,
  getSmartHighlight,
} from '../theme';

interface PropertyCardProps {
  property: PropertyListing;
  allListings: PropertyListing[];
  previousListing?: PropertyListing;
  index: number;
  total: number;
  brokerageName: string;
  durationInFrames: number;
  visualMode?: 'safe-cards' | 'downloaded-photos';
  audioPath?: string | null;
}

export const PropertyCard: React.FC<PropertyCardProps> = ({
  property,
  allListings,
  previousListing,
  index,
  total,
  brokerageName,
  durationInFrames,
  visualMode = 'safe-cards',
  audioPath,
}) => {
  const frame = useCurrentFrame();

  const progress = Math.min(1, frame / Math.max(1, durationInFrames));
  const fadeIn = interpolate(frame, [0, 12], [0, 1], { extrapolateRight: 'clamp' });
  const zoom = interpolate(frame, [0, Math.max(1, durationInFrames)], [1.0, 1.075], {
    extrapolateRight: 'clamp',
  });
  const panX = interpolate(
    frame,
    [0, Math.max(1, durationInFrames)],
    [index % 2 === 0 ? -10 : 10, index % 2 === 0 ? 10 : -10],
    { extrapolateRight: 'clamp' },
  );
  const meterProgress = interpolate(frame, [8, 36], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const pricePerSqm = getPricePerSqm(property);
  const monthlyEst = estimateMonthlyAmortization(property.minimumBidPrice);
  const discountPct = getDiscountPercent(property);
  const sourceMeta = SOURCE_META[property.source];
  const occupancy = getOccupancyLabel(property.occupancyStatus);
  const highlight = getSmartHighlight(property, allListings);

  const realPhotoPath = getRealListingImagePath(property.imageUrl);
  const resolvedImageSrc = realPhotoPath
    ? /^https?:\/\//i.test(realPhotoPath)
      ? realPhotoPath
      : staticFile(realPhotoPath)
    : null;
  const hasRealPhoto = Boolean(resolvedImageSrc);

  const activeCaption = getActiveCaption(property.narrationScript, progress, 82);
  const effectiveAudio = audioPath ?? property.audioPath ?? null;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: BROADCAST_THEME.bg,
        color: BROADCAST_THEME.ink,
        fontFamily: BROADCAST_THEME.sans,
        overflow: 'hidden',
      }}
    >
      {effectiveAudio ? (
        <Audio src={staticFile(effectiveAudio.replace(/^\/+/, ''))} />
      ) : null}

      {/* Main 2-column broadcast layout */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1.18fr 0.82fr',
          height: '100%',
          opacity: fadeIn,
        }}
      >
        {/* Left: Real Scraped Photo (+ map inset) OR Full Zoomed PH Map (no fake houses) */}
        <div style={{ position: 'relative', overflow: 'hidden', backgroundColor: BROADCAST_THEME.bg }}>
          {hasRealPhoto && resolvedImageSrc ? (
            <>
              <Img
                src={resolvedImageSrc}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  transform: `scale(${zoom}) translateX(${panX}px)`,
                }}
              />
              {/* Subtle gradient scrims for crisp edge harmony */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background:
                    'linear-gradient(90deg, rgba(13,15,19,0.22) 0%, rgba(13,15,19,0.08) 70%, rgba(13,15,19,0.9) 100%)',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background:
                    'linear-gradient(180deg, rgba(13,15,19,0.52) 0%, rgba(13,15,19,0) 28%, rgba(13,15,19,0.86) 100%)',
                }}
              />
              {/* Map Inset with curved flight arc */}
              <div
                style={{
                  position: 'absolute',
                  bottom: 72,
                  left: 36,
                  width: 170,
                  height: 210,
                  border: `1px solid ${BROADCAST_THEME.borderGold}`,
                  overflow: 'hidden',
                  backgroundColor: 'rgba(13, 15, 19, 0.9)',
                }}
              >
                <PhilippinesZoomMap
                  city={property.location.city}
                  province={property.location.province}
                  region={property.location.region}
                  previousCity={previousListing?.location.city}
                  previousProvince={previousListing?.location.province}
                  previousRegion={previousListing?.location.region}
                  progress={progress}
                  width={220}
                  height={270}
                  zoomStrength={0.75}
                />
              </div>
            </>
          ) : (
            <>
              <div style={{ position: 'absolute', inset: 0 }}>
                <PhilippinesZoomMap
                  city={property.location.city}
                  province={property.location.province}
                  region={property.location.region}
                  previousCity={previousListing?.location.city}
                  previousProvince={previousListing?.location.province}
                  previousRegion={previousListing?.location.region}
                  progress={progress}
                  width={760}
                  height={720}
                  zoomStrength={0.78}
                />
              </div>
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background:
                    'linear-gradient(180deg, rgba(13,15,19,0.55) 0%, rgba(13,15,19,0.08) 38%, rgba(13,15,19,0.82) 100%)',
                  pointerEvents: 'none',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  bottom: 72,
                  left: 36,
                  fontSize: 12,
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                  color: 'rgba(200, 193, 178, 0.78)',
                }}
              >
                No official photo published · Verify on ocular inspection
              </div>
            </>
          )}

          {/* Top-left brokerage index */}
          <div
            style={{
              position: 'absolute',
              top: 32,
              left: 36,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              fontSize: 13,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: 'rgba(245, 242, 235, 0.88)',
            }}
          >
            <span style={{ fontFamily: BROADCAST_THEME.mono, color: BROADCAST_THEME.goldBright }}>
              {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
            </span>
            <span style={{ opacity: 0.4 }}>·</span>
            <span>{brokerageName}</span>
          </div>

          {/* Minimal caption strip anchored cleanly along bottom */}
          {activeCaption ? (
            <div
              style={{
                position: 'absolute',
                left: 36,
                right: 32,
                bottom: 22,
                fontSize: 15,
                lineHeight: 1.35,
                color: BROADCAST_THEME.ink,
                textShadow: '0 1px 10px rgba(0,0,0,0.85)',
                letterSpacing: '0.005em',
              }}
            >
              {activeCaption}
            </div>
          ) : null}
        </div>

        {/* Right: Editorial Property Brief Panel */}
        <div
          style={{
            backgroundColor: BROADCAST_THEME.bgElevated,
            borderLeft: `1px solid ${BROADCAST_THEME.border}`,
            padding: '38px 46px 34px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          {/* Top Metadata (Clean Unboxed Typography) */}
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                fontSize: 12,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                fontWeight: 600,
              }}
            >
              <span style={{ color: sourceMeta.color }}>{sourceMeta.label}</span>
              <span style={{ color: BROADCAST_THEME.inkSubtle }}>·</span>
              <span style={{ color: occupancy.color }}>{occupancy.label}</span>
            </div>

            <h2
              style={{
                fontFamily: BROADCAST_THEME.serif,
                fontSize: 44,
                fontWeight: 600,
                lineHeight: 1.06,
                margin: '18px 0 6px',
                letterSpacing: '-0.02em',
                color: BROADCAST_THEME.ink,
              }}
            >
              {property.location.city}
            </h2>

            <div
              style={{
                fontSize: 17,
                color: BROADCAST_THEME.goldBright,
                fontWeight: 500,
              }}
            >
              {property.location.province}
              {property.location.region ? ` · ${property.location.region}` : ''}
            </div>

            <div
              style={{
                fontSize: 14,
                color: BROADCAST_THEME.inkMuted,
                lineHeight: 1.48,
                marginTop: 12,
              }}
            >
              {property.propertyType} — {property.location.fullAddress}
            </div>

            {highlight ? (
              <div
                style={{
                  marginTop: 14,
                  fontSize: 12,
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  color: BROADCAST_THEME.gold,
                  fontWeight: 600,
                }}
              >
                {highlight}
              </div>
            ) : null}
          </div>

          {/* Center Valuation Highlight */}
          <div
            style={{
              borderTop: `1px solid ${BROADCAST_THEME.border}`,
              borderBottom: `1px solid ${BROADCAST_THEME.border}`,
              padding: '24px 0',
            }}
          >
            <div
              style={{
                fontSize: 11,
                letterSpacing: '0.16em',
                textTransform: 'uppercase',
                color: BROADCAST_THEME.inkSubtle,
              }}
            >
              Minimum Bid Price
            </div>
            <div
              style={{
                fontFamily: BROADCAST_THEME.mono,
                fontSize: 42,
                fontWeight: 600,
                color: BROADCAST_THEME.goldBright,
                marginTop: 4,
                letterSpacing: '-0.02em',
              }}
            >
              {formatPhp(property.minimumBidPrice)}
            </div>

            {discountPct !== null && property.estimatedMarketValue ? (
              <div style={{ marginTop: 16 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 13,
                    color: BROADCAST_THEME.inkMuted,
                    marginBottom: 7,
                  }}
                >
                  <span>Est. Market Value {formatPhp(property.estimatedMarketValue)}</span>
                  <span
                    style={{
                      color: BROADCAST_THEME.sage,
                      fontFamily: BROADCAST_THEME.mono,
                      fontWeight: 600,
                    }}
                  >
                    −{discountPct}%
                  </span>
                </div>
                <div
                  style={{
                    height: 4,
                    backgroundColor: 'rgba(232, 222, 200, 0.14)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.round((property.minimumBidPrice / property.estimatedMarketValue) * 100 * meterProgress)}%`,
                      backgroundColor: BROADCAST_THEME.gold,
                    }}
                  />
                </div>
              </div>
            ) : null}
          </div>

          {/* Bottom Clean Spec Grid + Cutoff */}
          <div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '16px 24px',
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 11,
                    letterSpacing: '0.12em',
                    textTransform: 'uppercase',
                    color: BROADCAST_THEME.inkSubtle,
                  }}
                >
                  Lot Area
                </div>
                <div
                  style={{
                    marginTop: 4,
                    fontFamily: BROADCAST_THEME.mono,
                    fontSize: 18,
                    color: BROADCAST_THEME.ink,
                  }}
                >
                  {property.lotAreaSqm ? `${property.lotAreaSqm} sqm` : 'Verify title'}
                </div>
              </div>

              <div>
                <div
                  style={{
                    fontSize: 11,
                    letterSpacing: '0.12em',
                    textTransform: 'uppercase',
                    color: BROADCAST_THEME.inkSubtle,
                  }}
                >
                  Floor Area
                </div>
                <div
                  style={{
                    marginTop: 4,
                    fontFamily: BROADCAST_THEME.mono,
                    fontSize: 18,
                    color: BROADCAST_THEME.ink,
                  }}
                >
                  {property.floorAreaSqm ? `${property.floorAreaSqm} sqm` : '—'}
                </div>
              </div>

              <div>
                <div
                  style={{
                    fontSize: 11,
                    letterSpacing: '0.12em',
                    textTransform: 'uppercase',
                    color: BROADCAST_THEME.inkSubtle,
                  }}
                >
                  Price per sqm
                </div>
                <div
                  style={{
                    marginTop: 4,
                    fontFamily: BROADCAST_THEME.mono,
                    fontSize: 18,
                    color: BROADCAST_THEME.ink,
                  }}
                >
                  {pricePerSqm ? formatPhp(pricePerSqm) : 'Verify'}
                </div>
              </div>

              <div>
                <div
                  style={{
                    fontSize: 11,
                    letterSpacing: '0.12em',
                    textTransform: 'uppercase',
                    color: BROADCAST_THEME.inkSubtle,
                  }}
                >
                  Est. Monthly (20 yr)
                </div>
                <div
                  style={{
                    marginTop: 4,
                    fontFamily: BROADCAST_THEME.mono,
                    fontSize: 18,
                    color: BROADCAST_THEME.goldBright,
                  }}
                >
                  ~{formatPhp(monthlyEst)}
                </div>
              </div>
            </div>

            <div
              style={{
                marginTop: 22,
                paddingTop: 14,
                borderTop: `1px solid ${BROADCAST_THEME.border}`,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: 13,
              }}
            >
              <span
                style={{
                  color: BROADCAST_THEME.inkSubtle,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                }}
              >
                Bidding Deadline
              </span>
              <span
                style={{
                  color: BROADCAST_THEME.ink,
                  fontFamily: BROADCAST_THEME.mono,
                  fontWeight: 500,
                }}
              >
                {property.biddingDeadline ?? 'Confirm with desk'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle gold progress hairline */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 3,
          backgroundColor: 'rgba(245,242,235,0.1)',
        }}
      >
        <div
          style={{
            width: `${progress * 100}%`,
            height: '100%',
            backgroundColor: BROADCAST_THEME.gold,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
