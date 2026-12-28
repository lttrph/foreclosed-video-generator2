import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { PhilippinesZoomMap } from '../../components/PhilippinesZoomMap';
import {
  formatPhp,
  getPricePerSqm,
  type PropertyListing,
  type StudioSettings,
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

export interface ShortVideoProps {
  listing: PropertyListing;
  allListings: PropertyListing[];
  index: number;
  total: number;
  settings: StudioSettings;
  shortCtaAudioPath?: string | null;
  shortCtaFrames?: number;
}

const ShortMainBody: React.FC<{
  listing: PropertyListing;
  allListings: PropertyListing[];
  index: number;
  total: number;
  settings: StudioSettings;
  bodyFrames: number;
}> = ({ listing, allListings, index, total, settings, bodyFrames }) => {
  const frame = useCurrentFrame();
  const progress = Math.min(1, frame / Math.max(1, bodyFrames));
  const fade = interpolate(frame, [0, 10], [0, 1], { extrapolateRight: 'clamp' });
  const zoom = interpolate(frame, [0, Math.max(1, bodyFrames)], [1.0, 1.09], {
    extrapolateRight: 'clamp',
  });
  const barFill = interpolate(frame, [6, 30], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const pricePerSqm = getPricePerSqm(listing);
  const monthlyEst = estimateMonthlyAmortization(listing.minimumBidPrice);
  const discountPct = getDiscountPercent(listing);
  const sourceMeta = SOURCE_META[listing.source];
  const occupancy = getOccupancyLabel(listing.occupancyStatus);
  const highlight = getSmartHighlight(listing, allListings);
  const realPhotoPath = getRealListingImagePath(listing.imageUrl);
  const resolvedImageSrc = realPhotoPath
    ? /^https?:\/\//i.test(realPhotoPath)
      ? realPhotoPath
      : staticFile(realPhotoPath)
    : null;
  const activeCaption = getActiveCaption(listing.narrationScript, progress, 46);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: BROADCAST_THEME.bg,
        color: BROADCAST_THEME.ink,
        fontFamily: BROADCAST_THEME.sans,
        overflow: 'hidden',
        opacity: fade,
      }}
    >
      {listing.audioPath ? (
        <Audio src={staticFile(listing.audioPath.replace(/^\/+/, ''))} />
      ) : null}

      {/* Top Hero: Real Scraped Photo (+ map inset) OR Full Zoomed PH Map (no fake house) */}
      <div style={{ position: 'relative', height: 560, overflow: 'hidden', backgroundColor: BROADCAST_THEME.bg }}>
        {resolvedImageSrc ? (
          <>
            <Img
              src={resolvedImageSrc}
              style={{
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
                  'linear-gradient(180deg, rgba(13,15,19,0.72) 0%, rgba(13,15,19,0.12) 45%, rgba(13,15,19,0.96) 100%)',
              }}
            />
            {/* Compact Map Inset */}
            <div
              style={{
                position: 'absolute',
                bottom: 30,
                right: 40,
                width: 148,
                height: 180,
                border: `1px solid ${BROADCAST_THEME.borderGold}`,
                backgroundColor: 'rgba(13,15,19,0.9)',
                overflow: 'hidden',
              }}
            >
              <PhilippinesZoomMap
                city={listing.location.city}
                province={listing.location.province}
                region={listing.location.region}
                progress={progress}
                width={180}
                height={220}
                zoomStrength={0.7}
              />
            </div>
          </>
        ) : (
          <>
            <div style={{ position: 'absolute', inset: 0 }}>
              <PhilippinesZoomMap
                city={listing.location.city}
                province={listing.location.province}
                region={listing.location.region}
                progress={progress}
                width={720}
                height={560}
                zoomStrength={0.76}
              />
            </div>
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background:
                  'linear-gradient(180deg, rgba(13,15,19,0.68) 0%, rgba(13,15,19,0.1) 45%, rgba(13,15,19,0.92) 100%)',
                pointerEvents: 'none',
              }}
            />
          </>
        )}

        {/* Top Header Safe Zone */}
        <div
          style={{
            position: 'absolute',
            top: 56,
            left: 44,
            right: 44,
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
              color: BROADCAST_THEME.ink,
            }}
          >
            {settings.brokerageName}
          </div>
          <div
            style={{
              fontFamily: BROADCAST_THEME.mono,
              fontSize: 16,
              color: BROADCAST_THEME.goldBright,
            }}
          >
            {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
          </div>
        </div>

        {/* Highlight Kicker bottom left of hero */}
        {highlight ? (
          <div
            style={{
              position: 'absolute',
              bottom: 30,
              left: 44,
              fontSize: 14,
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
              color: BROADCAST_THEME.goldBright,
              fontWeight: 600,
            }}
          >
            {highlight}
          </div>
        ) : !resolvedImageSrc ? (
          <div
            style={{
              position: 'absolute',
              bottom: 30,
              left: 44,
              fontSize: 13,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: 'rgba(200,193,178,0.8)',
            }}
          >
            No photo published · Verify on ocular
          </div>
        ) : null}
      </div>

      {/* Bottom Editorial Details Stage (safe margins for Shorts/Reels UI) */}
      <div
        style={{
          flex: 1,
          padding: '28px 48px 132px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: BROADCAST_THEME.bg,
        }}
      >
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              fontSize: 15,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              fontWeight: 600,
            }}
          >
            <span style={{ color: sourceMeta.color }}>{sourceMeta.shortLabel}</span>
            <span style={{ color: BROADCAST_THEME.inkSubtle }}>·</span>
            <span style={{ color: occupancy.color }}>{occupancy.label}</span>
          </div>

          <h1
            style={{
              fontFamily: BROADCAST_THEME.serif,
              fontSize: 54,
              fontWeight: 600,
              lineHeight: 1.06,
              margin: '14px 0 6px',
              letterSpacing: '-0.02em',
            }}
          >
            {listing.location.city}
          </h1>

          <div style={{ fontSize: 22, color: BROADCAST_THEME.inkMuted }}>
            {listing.location.province} · {listing.propertyType}
          </div>
        </div>

        {/* Giant Champagne-Gold Minimum Bid */}
        <div
          style={{
            borderTop: `1px solid ${BROADCAST_THEME.border}`,
            borderBottom: `1px solid ${BROADCAST_THEME.border}`,
            padding: '24px 0',
          }}
        >
          <div
            style={{
              fontSize: 13,
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
              color: BROADCAST_THEME.inkSubtle,
            }}
          >
            Minimum Bid
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              marginTop: 6,
            }}
          >
            <span
              style={{
                fontFamily: BROADCAST_THEME.mono,
                fontSize: 52,
                fontWeight: 600,
                color: BROADCAST_THEME.goldBright,
                letterSpacing: '-0.02em',
              }}
            >
              {formatPhp(listing.minimumBidPrice)}
            </span>
            {discountPct ? (
              <span
                style={{
                  fontFamily: BROADCAST_THEME.mono,
                  fontSize: 22,
                  color: BROADCAST_THEME.sage,
                  fontWeight: 600,
                }}
              >
                −{discountPct}%
              </span>
            ) : null}
          </div>
          {discountPct && listing.estimatedMarketValue ? (
            <div style={{ marginTop: 14 }}>
              <div
                style={{
                  height: 5,
                  backgroundColor: 'rgba(232,222,200,0.14)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${Math.round((listing.minimumBidPrice / listing.estimatedMarketValue) * 100 * barFill)}%`,
                    backgroundColor: BROADCAST_THEME.gold,
                  }}
                />
              </div>
              <div
                style={{
                  fontSize: 14,
                  color: BROADCAST_THEME.inkSubtle,
                  marginTop: 8,
                }}
              >
                Est. Market Value {formatPhp(listing.estimatedMarketValue)}
              </div>
            </div>
          ) : null}
        </div>

        {/* Clean 2x2 Key Metrics */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '20px 28px',
          }}
        >
          <div>
            <div
              style={{
                fontSize: 12,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: BROADCAST_THEME.inkSubtle,
              }}
            >
              Lot / Floor
            </div>
            <div
              style={{
                marginTop: 4,
                fontFamily: BROADCAST_THEME.mono,
                fontSize: 22,
              }}
            >
              {listing.lotAreaSqm ? `${listing.lotAreaSqm}m²` : '—'} /{' '}
              {listing.floorAreaSqm ? `${listing.floorAreaSqm}m²` : '—'}
            </div>
          </div>
          <div>
            <div
              style={{
                fontSize: 12,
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
                fontSize: 22,
              }}
            >
              {pricePerSqm ? formatPhp(pricePerSqm) : 'Verify'}
            </div>
          </div>
          <div>
            <div
              style={{
                fontSize: 12,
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
                fontSize: 22,
                color: BROADCAST_THEME.goldBright,
              }}
            >
              ~{formatPhp(monthlyEst)}
            </div>
          </div>
          <div>
            <div
              style={{
                fontSize: 12,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: BROADCAST_THEME.inkSubtle,
              }}
            >
              Bid Cutoff
            </div>
            <div
              style={{
                marginTop: 4,
                fontFamily: BROADCAST_THEME.mono,
                fontSize: 20,
              }}
            >
              {listing.biddingDeadline ?? 'Confirm'}
            </div>
          </div>
        </div>

        {/* Crisp Synced Lower-Third Caption */}
        {activeCaption ? (
          <div
            style={{
              fontSize: 22,
              lineHeight: 1.38,
              color: BROADCAST_THEME.ink,
              textAlign: 'center',
              paddingTop: 12,
              minHeight: 62,
            }}
          >
            {activeCaption}
          </div>
        ) : null}
      </div>

      {/* Bottom Gold Progress Hairline */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 5,
          backgroundColor: 'rgba(245,242,235,0.12)',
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

const ShortCtaEndCard: React.FC<{
  settings: StudioSettings;
  total: number;
  audioPath?: string | null;
}> = ({ settings, total, audioPath }) => {
  const frame = useCurrentFrame();
  const fade = interpolate(frame, [0, 10], [0, 1], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: BROADCAST_THEME.bg,
        color: BROADCAST_THEME.ink,
        fontFamily: BROADCAST_THEME.sans,
        padding: '90px 52px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        textAlign: 'center',
        opacity: fade,
      }}
    >
      {audioPath ? <Audio src={staticFile(audioPath.replace(/^\/+/, ''))} /> : null}

      <div
        style={{
          fontSize: 15,
          letterSpacing: '0.2em',
          textTransform: 'uppercase',
          color: BROADCAST_THEME.gold,
          fontWeight: 600,
        }}
      >
        Full Weekly Briefing
      </div>
      <h2
        style={{
          fontFamily: BROADCAST_THEME.serif,
          fontSize: 52,
          lineHeight: 1.12,
          fontWeight: 600,
          margin: '20px 0 18px',
        }}
      >
        See All {total} Foreclosed Properties
      </h2>
      <div
        style={{
          width: 110,
          height: 1.5,
          backgroundColor: BROADCAST_THEME.gold,
          marginBottom: 24,
        }}
      />
      <p
        style={{
          fontSize: 22,
          color: BROADCAST_THEME.inkMuted,
          lineHeight: 1.5,
          maxWidth: 520,
          margin: 0,
        }}
      >
        Subscribe to {settings.brokerageName} for weekly foreclosed listings and official links in the description.
      </p>
      <div
        style={{
          marginTop: 42,
          fontFamily: BROADCAST_THEME.mono,
          fontSize: 20,
          color: BROADCAST_THEME.goldBright,
        }}
      >
        {settings.ctaUrl || 'https://www.youtube.com/@PrimeAssetRealtyPH'}
      </div>
    </AbsoluteFill>
  );
};

export const ShortVideo: React.FC<ShortVideoProps> = ({
  listing,
  allListings,
  index,
  total,
  settings,
  shortCtaAudioPath,
  shortCtaFrames = 78,
}) => {
  const bodyFrames = listing.durationInFrames ?? 432;
  const shouldPlayMusic = settings.includeProceduralMusic !== false;

  return (
    <AbsoluteFill style={{ backgroundColor: BROADCAST_THEME.bg }}>
      {shouldPlayMusic ? (
        <Audio
          src={staticFile('audio/ambient-original.mp3')}
          volume={settings.ambientVolume ?? 0.08}
          loop
        />
      ) : null}

      <Sequence from={0} durationInFrames={bodyFrames}>
        <ShortMainBody
          listing={listing}
          allListings={allListings}
          index={index}
          total={total}
          settings={settings}
          bodyFrames={bodyFrames}
        />
      </Sequence>

      <Sequence from={bodyFrames} durationInFrames={shortCtaFrames}>
        <ShortCtaEndCard
          settings={settings}
          total={total}
          audioPath={shortCtaAudioPath}
        />
      </Sequence>
    </AbsoluteFill>
  );
};
