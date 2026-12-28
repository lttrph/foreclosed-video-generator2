import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { formatPhp, type PropertyListing } from '../../scraper/types';
import { BROADCAST_THEME, SOURCE_META, getDiscountPercent, getOccupancyLabel } from '../theme';

interface ComparisonSlideProps {
  listings: PropertyListing[];
  brokerageName: string;
}

export const ComparisonSlide: React.FC<ComparisonSlideProps> = ({
  listings,
  brokerageName,
}) => {
  const frame = useCurrentFrame();
  const fade = interpolate(frame, [0, 14], [0, 1], { extrapolateRight: 'clamp' });

  const sorted = [...listings]
    .sort((a, b) => a.minimumBidPrice - b.minimumBidPrice)
    .slice(0, 8);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: BROADCAST_THEME.bg,
        color: BROADCAST_THEME.ink,
        fontFamily: BROADCAST_THEME.sans,
        padding: '50px 68px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        opacity: fade,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          borderBottom: `1px solid ${BROADCAST_THEME.border}`,
          paddingBottom: 16,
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
            Quick Reference
          </div>
          <h2
            style={{
              fontFamily: BROADCAST_THEME.serif,
              fontSize: 38,
              fontWeight: 600,
              margin: 0,
              letterSpacing: '-0.02em',
            }}
          >
            Lowest Entry Bids This Week
          </h2>
        </div>
        <div style={{ fontSize: 14, color: BROADCAST_THEME.inkSubtle }}>
          {brokerageName}
        </div>
      </div>

      <div style={{ flex: 1, marginTop: 22 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '52px 1.6fr 1fr 1fr 0.7fr 1.1fr',
            padding: '10px 0',
            borderBottom: `1px solid ${BROADCAST_THEME.border}`,
            fontSize: 11,
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            color: BROADCAST_THEME.inkSubtle,
          }}
        >
          <div>No.</div>
          <div>Location</div>
          <div>Source</div>
          <div>Minimum Bid</div>
          <div>Discount</div>
          <div>Status</div>
        </div>

        {sorted.map((item, idx) => {
          const rowFade = interpolate(frame, [idx * 3, idx * 3 + 12], [0, 1], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });
          const discount = getDiscountPercent(item);
          const occ = getOccupancyLabel(item.occupancyStatus);
          const src = SOURCE_META[item.source];

          return (
            <div
              key={item.id}
              style={{
                display: 'grid',
                gridTemplateColumns: '52px 1.6fr 1fr 1fr 0.7fr 1.1fr',
                padding: '15px 0',
                borderBottom: `1px solid rgba(232,222,200,0.08)`,
                fontSize: 15,
                alignItems: 'center',
                opacity: rowFade,
              }}
            >
              <div style={{ fontFamily: BROADCAST_THEME.mono, color: BROADCAST_THEME.gold }}>
                0{idx + 1}
              </div>
              <div style={{ fontWeight: 500, color: BROADCAST_THEME.ink }}>
                {item.location.city},{' '}
                <span style={{ color: BROADCAST_THEME.inkSubtle, fontWeight: 400 }}>
                  {item.location.province}
                </span>
              </div>
              <div style={{ color: src.color, fontSize: 14 }}>{src.shortLabel}</div>
              <div
                style={{
                  fontFamily: BROADCAST_THEME.mono,
                  color: BROADCAST_THEME.goldBright,
                  fontWeight: 500,
                }}
              >
                {formatPhp(item.minimumBidPrice)}
              </div>
              <div
                style={{
                  fontFamily: BROADCAST_THEME.mono,
                  color: discount ? BROADCAST_THEME.sage : BROADCAST_THEME.inkSubtle,
                }}
              >
                {discount ? `−${discount}%` : '—'}
              </div>
              <div style={{ fontSize: 13, color: occ.color }}>{occ.label}</div>
            </div>
          );
        })}
      </div>

      <div style={{ fontSize: 12, color: BROADCAST_THEME.inkSubtle }}>
        Indicative figures only. Verify official title, occupancy, and bidding rules with the issuing institution prior to submitting offers.
      </div>
    </AbsoluteFill>
  );
};
