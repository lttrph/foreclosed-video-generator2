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
import { formatPhp, type PropertyListing } from '../../scraper/types';
import {
  BROADCAST_THEME,
  SOURCE_META,
  getDiscountPercent,
  getRealListingImagePath,
} from '../theme';

interface TopDealsSlideProps {
  deals: PropertyListing[];
  brokerageName: string;
  audioPath?: string | null;
  durationInFrames: number;
}

export const TopDealsSlide: React.FC<TopDealsSlideProps> = ({
  deals,
  brokerageName,
  audioPath,
  durationInFrames,
}) => {
  const frame = useCurrentFrame();
  const fade = interpolate(frame, [0, 14], [0, 1], { extrapolateRight: 'clamp' });
  const zoom = interpolate(frame, [0, Math.max(1, durationInFrames)], [1.0, 1.05], {
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: BROADCAST_THEME.bg,
        color: BROADCAST_THEME.ink,
        fontFamily: BROADCAST_THEME.sans,
        padding: '50px 64px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        opacity: fade,
      }}
    >
      {audioPath ? <Audio src={staticFile(audioPath.replace(/^\/+/, ''))} /> : null}

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          borderBottom: `1px solid ${BROADCAST_THEME.border}`,
          paddingBottom: 18,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 12,
              letterSpacing: '0.18em',
              textTransform: 'uppercase',
              color: BROADCAST_THEME.gold,
              fontWeight: 600,
              marginBottom: 8,
            }}
          >
            Standout Opportunities
          </div>
          <h2
            style={{
              fontFamily: BROADCAST_THEME.serif,
              fontSize: 40,
              fontWeight: 600,
              margin: 0,
              letterSpacing: '-0.02em',
            }}
          >
            Top Three Deals This Week
          </h2>
        </div>
        <div style={{ fontSize: 14, color: BROADCAST_THEME.inkSubtle }}>
          {brokerageName}
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 28,
          flex: 1,
          alignItems: 'stretch',
          marginTop: 32,
          marginBottom: 12,
        }}
      >
        {deals.slice(0, 3).map((deal, idx) => {
          const itemFade = interpolate(
            frame,
            [idx * 6, idx * 6 + 18],
            [0, 1],
            { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
          );
          const itemLift = interpolate(
            frame,
            [idx * 6, idx * 6 + 20],
            [18, 0],
            { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
          );
          const discount = getDiscountPercent(deal);
          const source = SOURCE_META[deal.source];
          const realPhotoPath = getRealListingImagePath(deal.imageUrl);
          const imgSrc = realPhotoPath
            ? /^https?:\/\//i.test(realPhotoPath)
              ? realPhotoPath
              : staticFile(realPhotoPath)
            : null;
          const progress = Math.min(1, frame / Math.max(1, durationInFrames));

          return (
            <div
              key={deal.id}
              style={{
                display: 'flex',
                flexDirection: 'column',
                border: `1px solid ${BROADCAST_THEME.border}`,
                backgroundColor: BROADCAST_THEME.bgElevated,
                overflow: 'hidden',
                opacity: itemFade,
                transform: `translateY(${itemLift}px)`,
              }}
            >
              <div style={{ position: 'relative', height: 225, overflow: 'hidden', backgroundColor: BROADCAST_THEME.bg }}>
                {imgSrc ? (
                  <Img
                    src={imgSrc}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      transform: `scale(${zoom})`,
                    }}
                  />
                ) : (
                  <PhilippinesZoomMap
                    city={deal.location.city}
                    province={deal.location.province}
                    region={deal.location.region}
                    progress={progress}
                    width={360}
                    height={225}
                    zoomStrength={0.68}
                  />
                )}
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background:
                      'linear-gradient(180deg, rgba(13,15,19,0.22) 0%, rgba(13,15,19,0.58) 100%)',
                    pointerEvents: 'none',
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    top: 16,
                    left: 18,
                    fontFamily: BROADCAST_THEME.serif,
                    fontSize: 22,
                    color: BROADCAST_THEME.goldBright,
                    fontWeight: 600,
                  }}
                >
                  0{idx + 1}
                </div>
              </div>

              <div
                style={{
                  padding: '22px 24px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  flex: 1,
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: 12,
                      color: source.color,
                      letterSpacing: '0.1em',
                      textTransform: 'uppercase',
                      fontWeight: 600,
                    }}
                  >
                    {source.shortLabel} · {deal.propertyType}
                  </div>
                  <h3
                    style={{
                      fontFamily: BROADCAST_THEME.serif,
                      fontSize: 26,
                      fontWeight: 600,
                      margin: '8px 0 4px',
                      lineHeight: 1.15,
                    }}
                  >
                    {deal.location.city}
                  </h3>
                  <div style={{ fontSize: 14, color: BROADCAST_THEME.inkSubtle }}>
                    {deal.location.province}
                  </div>
                </div>

                <div
                  style={{
                    borderTop: `1px solid ${BROADCAST_THEME.border}`,
                    paddingTop: 16,
                    marginTop: 18,
                  }}
                >
                  <div
                    style={{
                      fontSize: 11,
                      letterSpacing: '0.12em',
                      textTransform: 'uppercase',
                      color: BROADCAST_THEME.inkSubtle,
                    }}
                  >
                    Minimum Bid
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'baseline',
                      marginTop: 4,
                    }}
                  >
                    <span
                      style={{
                        fontFamily: BROADCAST_THEME.mono,
                        fontSize: 24,
                        fontWeight: 600,
                        color: BROADCAST_THEME.goldBright,
                      }}
                    >
                      {formatPhp(deal.minimumBidPrice)}
                    </span>
                    {discount ? (
                      <span
                        style={{
                          fontFamily: BROADCAST_THEME.mono,
                          fontSize: 13,
                          color: BROADCAST_THEME.sage,
                        }}
                      >
                        −{discount}% est.
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
