import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  formatPhp,
  getPricePerSqm,
  type PropertyListing,
  type ReelPlan,
  type StudioSettings,
} from '../../scraper/types';
import { PhilippinesZoomMap } from '../../components/PhilippinesZoomMap';
import { PHILIPPINES_ISLANDS, projectToMapBox, resolveCityCoord } from '../../data/philippinesMap';
import {
  BROADCAST_THEME,
  SOURCE_META,
  estimateMonthlyAmortization,
  getDiscountPercent,
  getRealListingImagePath,
} from '../theme';

export interface CaseFileReelProps {
  reel: ReelPlan;
  allListings: PropertyListing[];
  settings: StudioSettings;
  audioPath?: string | null;
  includeAmbient?: boolean;
  includeSfx?: boolean;
}

const CASE_THEME = {
  bg: '#0A0B0E',
  bgPanel: '#12151C',
  border: 'rgba(245, 242, 235, 0.14)',
  ink: '#F8F7F4',
  inkMuted: '#B8B5AD',
  crimson: '#EF4444',
  crimsonDeep: '#991B1B',
  crimsonGlow: 'rgba(239, 68, 68, 0.45)',
  gold: '#E7CB91',
  emerald: '#10B981',
  amber: '#F59E0B',
} as const;

function toMediaSrc(raw: string): string {
  if (/^https?:\/\//i.test(raw)) return raw;
  return staticFile(raw.replace(/^\/+/, ''));
}

function getWordChunks(text: string, wordsPerChunk = 3): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += wordsPerChunk) {
    chunks.push(words.slice(i, i + wordsPerChunk).join(' '));
  }
  if (chunks.length >= 2) {
    const last = chunks[chunks.length - 1];
    if (last.split(' ').length === 1) {
      chunks[chunks.length - 2] = `${chunks[chunks.length - 2]} ${last}`;
      chunks.pop();
    }
  }
  return chunks;
}

function getStampHex(color: ReelPlan['stampColor']): string {
  if (color === 'emerald') return CASE_THEME.emerald;
  if (color === 'amber') return CASE_THEME.amber;
  return CASE_THEME.crimson;
}

const TiltedPhFunnelMap: React.FC<{
  allListings: PropertyListing[];
  target: PropertyListing;
  progress: number;
  funnel: ReelPlan['funnelCounts'];
}> = ({ allListings, target, progress, funnel }) => {
  const w = 640;
  const h = 540;
  const targetCoord = resolveCityCoord(
    target.location.city,
    target.location.province,
    target.location.region,
  );
  const targetPin = projectToMapBox(targetCoord, w, h);

  const countDisplay =
    progress < 0.45
      ? Math.max(
          funnel.photoVerified,
          Math.round(
            funnel.totalScanned -
              (funnel.totalScanned - funnel.photoVerified) * (progress / 0.45),
          ),
        )
      : progress < 0.78
        ? Math.max(
            1,
            Math.round(
              funnel.photoVerified -
                (funnel.photoVerified - 1) * ((progress - 0.45) / 0.33),
            ),
          )
        : 1;

  const tiltDeg = interpolate(progress, [0, 1], [52, 34]);
  const mapScale = interpolate(progress, [0, 1], [0.95, 1.18]);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        perspective: 920,
      }}
    >
      <div
        style={{
          width: w,
          height: h,
          transform: `rotateX(${tiltDeg.toFixed(1)}deg) scale(${mapScale.toFixed(3)})`,
          transformStyle: 'preserve-3d',
          position: 'relative',
        }}
      >
        <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} style={{ display: 'block' }}>
          <defs>
            <pattern id="cf-grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path
                d="M 32 0 L 0 0 0 32"
                fill="none"
                stroke="rgba(239,68,68,0.16)"
                strokeWidth="1"
              />
            </pattern>
            <radialGradient id="cf-target-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(239,68,68,0.72)" />
              <stop offset="55%" stopColor="rgba(239,68,68,0.18)" />
              <stop offset="100%" stopColor="rgba(239,68,68,0)" />
            </radialGradient>
          </defs>
          <rect width={w} height={h} fill="url(#cf-grid)" rx={20} />

          {PHILIPPINES_ISLANDS.map((island) => {
            const pts = island.points
              .map((pt) => {
                const p = projectToMapBox(pt, w, h);
                return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
              })
              .join(' ');
            return (
              <polygon
                key={island.name}
                points={pts}
                fill="rgba(245,242,235,0.06)"
                stroke="rgba(245,242,235,0.34)"
                strokeWidth={1.2}
              />
            );
          })}

          {allListings.slice(0, 28).map((item, idx) => {
            const c = resolveCityCoord(
              item.location.city,
              item.location.province,
              item.location.region,
            );
            const pin = projectToMapBox(c, w, h);
            const isTarget = item.id === target.id;
            const fadeOut = isTarget
              ? 1
              : interpolate(progress, [0.35 + (idx % 6) * 0.06, 0.72], [0.8, 0.08], {
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                });
            const spikeH = isTarget
              ? interpolate(progress, [0.2, 0.8], [32, 92], { extrapolateRight: 'clamp' })
              : 18 + (idx % 4) * 11;
            return (
              <g key={item.id} opacity={fadeOut}>
                <line
                  x1={pin.x}
                  y1={pin.y}
                  x2={pin.x}
                  y2={pin.y - spikeH}
                  stroke={isTarget ? CASE_THEME.crimson : 'rgba(231,203,145,0.75)'}
                  strokeWidth={isTarget ? 4.5 : 2}
                  strokeLinecap="round"
                />
                <circle
                  cx={pin.x}
                  cy={pin.y}
                  r={isTarget ? 8 : 3.2}
                  fill={isTarget ? CASE_THEME.crimson : CASE_THEME.gold}
                />
                <circle
                  cx={pin.x}
                  cy={pin.y - spikeH}
                  r={isTarget ? 5.5 : 2.2}
                  fill={isTarget ? '#FFFFFF' : CASE_THEME.gold}
                />
              </g>
            );
          })}

          <circle cx={targetPin.x} cy={targetPin.y} r={76} fill="url(#cf-target-glow)" />
        </svg>
      </div>

      {/* Live Countdown Funnel Counter */}
      <div
        style={{
          position: 'absolute',
          top: 96,
          left: 0,
          right: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            fontSize: 18,
            letterSpacing: '0.26em',
            textTransform: 'uppercase',
            color: CASE_THEME.crimson,
            fontWeight: 800,
          }}
        >
          {progress < 0.45
            ? 'SCANNING ALL DEALS'
            : progress < 0.78
              ? 'FILTERING REAL PHOTOS'
              : 'TODAY’S CASE FILE'}
        </div>
        <div
          style={{
            marginTop: 8,
            fontSize: 132,
            lineHeight: 0.95,
            fontWeight: 900,
            fontFamily: BROADCAST_THEME.mono,
            color: progress >= 0.78 ? CASE_THEME.crimson : CASE_THEME.ink,
            textShadow: '0 10px 44px rgba(239,68,68,0.4)',
          }}
        >
          {countDisplay}
        </div>
        <div
          style={{
            marginTop: 10,
            fontSize: 24,
            color: CASE_THEME.inkMuted,
            fontWeight: 600,
          }}
        >
          {funnel.totalScanned} scanned → {funnel.photoVerified} photo-verified → 1 spotlight
        </div>
      </div>
    </div>
  );
};

export const CaseFileReel: React.FC<CaseFileReelProps> = ({
  reel,
  allListings,
  settings,
  audioPath,
  includeAmbient = true,
  includeSfx = true,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const p = frame / Math.max(1, durationInFrames);

  const listing = reel.listing;
  const srcMeta = SOURCE_META[listing.source] ?? {
    label: listing.source,
    shortLabel: listing.source,
    color: CASE_THEME.gold,
  };

  // Real photos only — zero fake/mockup houses!
  const verifiedPhotos: string[] = [];
  if (Array.isArray(listing.galleryImages)) {
    for (const img of listing.galleryImages) {
      const safe = getRealListingImagePath(img);
      if (safe && !verifiedPhotos.includes(safe)) verifiedPhotos.push(safe);
    }
  }
  const primarySafe = getRealListingImagePath(listing.imageUrl);
  if (primarySafe && !verifiedPhotos.includes(primarySafe)) {
    verifiedPhotos.unshift(primarySafe);
  }
  const hasRealPhoto = verifiedPhotos.length > 0;
  const hasSatellite = Boolean(listing.satelliteImagePath);
  const hasReceipt = Boolean(listing.receiptImagePath);

  const discount = getDiscountPercent(listing);
  const ppsqm = getPricePerSqm(listing);
  const monthly = estimateMonthlyAmortization(listing.minimumBidPrice);
  const stampHex = getStampHex(reel.stampColor);

  // Scene frame boundaries
  const s1End = Math.floor(durationInFrames * 0.14);
  const s2End = Math.floor(durationInFrames * 0.30);
  const s3End = Math.floor(durationInFrames * 0.56);
  const s4End = Math.floor(durationInFrames * 0.80);

  const activeScene =
    frame < s1End ? 1 : frame < s2End ? 2 : frame < s3End ? 3 : frame < s4End ? 4 : 5;

  const sceneProgress =
    activeScene === 1
      ? frame / Math.max(1, s1End)
      : activeScene === 2
        ? (frame - s1End) / Math.max(1, s2End - s1End)
        : activeScene === 3
          ? (frame - s2End) / Math.max(1, s3End - s2End)
          : activeScene === 4
            ? (frame - s3End) / Math.max(1, s4End - s3End)
            : (frame - s4End) / Math.max(1, durationInFrames - s4End);

  // Word-by-word punchy captions
  const captionChunks = getWordChunks(reel.narrationScript, 3);
  const activeCaption =
    captionChunks[
      Math.min(captionChunks.length - 1, Math.floor(p * captionChunks.length))
    ] ?? '';

  const stampSpring = spring({
    frame: Math.max(0, activeScene === 3 ? frame - s2End - 18 : activeScene === 5 ? frame - s4End - 6 : 0),
    fps,
    config: { damping: 11, stiffness: 220, mass: 0.7 },
  });

  const activePhotoIdx =
    verifiedPhotos.length > 0
      ? Math.min(verifiedPhotos.length - 1, Math.floor(sceneProgress * verifiedPhotos.length))
      : 0;
  const activePhoto = verifiedPhotos[activePhotoIdx];

  const resolvedAudio = audioPath || reel.audioPath || null;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: CASE_THEME.bg,
        color: CASE_THEME.ink,
        fontFamily: BROADCAST_THEME.sans,
        overflow: 'hidden',
      }}
    >
      {/* Master Voiceover */}
      {resolvedAudio ? <Audio src={toMediaSrc(resolvedAudio)} volume={1.0} /> : null}

      {/* Procedural dark tension music bed */}
      {includeAmbient ? (
        <Audio src={staticFile('audio/ambient-tension.mp3')} volume={0.09} loop />
      ) : null}

      {/* Synced Procedural SFX (0 copyright risk) */}
      {includeSfx ? (
        <>
          <Sequence from={6} durationInFrames={12}>
            <Audio src={staticFile('audio/sfx-tick.wav')} volume={0.35} />
          </Sequence>
          <Sequence from={20} durationInFrames={12}>
            <Audio src={staticFile('audio/sfx-tick.wav')} volume={0.35} />
          </Sequence>
          <Sequence from={34} durationInFrames={12}>
            <Audio src={staticFile('audio/sfx-tick.wav')} volume={0.35} />
          </Sequence>
          <Sequence from={Math.max(0, s1End - 4)} durationInFrames={18}>
            <Audio src={staticFile('audio/sfx-whoosh.wav')} volume={0.5} />
          </Sequence>
          <Sequence from={Math.max(0, s2End - 2)} durationInFrames={12}>
            <Audio src={staticFile('audio/sfx-swipe.wav')} volume={0.45} />
          </Sequence>
          <Sequence from={Math.max(0, s2End + 18)} durationInFrames={18}>
            <Audio src={staticFile('audio/sfx-slam.wav')} volume={0.55} />
          </Sequence>
          <Sequence from={Math.max(0, s4End + 6)} durationInFrames={18}>
            <Audio src={staticFile('audio/sfx-slam.wav')} volume={0.6} />
          </Sequence>
        </>
      ) : null}

      {/* Subtle dark atmospheric vignette */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(circle at 50% 24%, rgba(239,68,68,0.14) 0%, rgba(10,11,14,0.92) 60%, #07080B 100%)',
        }}
      />

      {/* Top Series Masthead */}
      <div
        style={{
          position: 'absolute',
          top: 38,
          left: 34,
          right: 34,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          zIndex: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              backgroundColor: CASE_THEME.crimson,
              color: '#FFFFFF',
              padding: '6px 12px',
              fontSize: 16,
              fontWeight: 900,
              letterSpacing: '0.14em',
              borderRadius: 4,
            }}
          >
            {reel.dayLabel}
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: '0.08em' }}>
            BILI O <span style={{ color: CASE_THEME.crimson }}>PASS?</span>
          </div>
        </div>
        <div
          style={{
            fontSize: 15,
            fontWeight: 700,
            letterSpacing: '0.12em',
            color: CASE_THEME.gold,
          }}
        >
          {srcMeta.shortLabel.toUpperCase()}
        </div>
      </div>

      {/* Top Progress Bar */}
      <div
        style={{
          position: 'absolute',
          top: 20,
          left: 34,
          right: 34,
          height: 4,
          borderRadius: 4,
          backgroundColor: 'rgba(255,255,255,0.14)',
          overflow: 'hidden',
          zIndex: 25,
        }}
      >
        <div
          style={{
            width: `${Math.min(100, p * 100)}%`,
            height: '100%',
            backgroundColor: CASE_THEME.crimson,
          }}
        />
      </div>

      {/* SCENE 1: Tilted 3D Perspective PH Map + Data Funnel */}
      {activeScene === 1 ? (
        <div style={{ position: 'absolute', inset: '90px 24px 230px' }}>
          <TiltedPhFunnelMap
            allListings={allListings}
            target={listing}
            progress={sceneProgress}
            funnel={reel.funnelCounts}
          />
          <div
            style={{
              position: 'absolute',
              bottom: 0,
              left: 14,
              right: 14,
              textAlign: 'center',
              fontSize: 28,
              fontWeight: 800,
              lineHeight: 1.25,
              color: CASE_THEME.ink,
            }}
          >
            {reel.hookLine}
          </div>
        </div>
      ) : null}

      {/* SCENE 2: Location Aerial Dive + Real Property Gallery (ZERO Fake Houses!) */}
      {activeScene === 2 ? (
        <div
          style={{
            position: 'absolute',
            inset: '110px 30px 240px',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
          }}
        >
          <div style={{ textAlign: 'center' }}>
            <div
              style={{
                fontSize: 16,
                letterSpacing: '0.2em',
                color: CASE_THEME.crimson,
                fontWeight: 800,
              }}
            >
              {reel.angleTitle}
            </div>
            <div
              style={{
                fontSize: 44,
                fontWeight: 800,
                fontFamily: BROADCAST_THEME.serif,
                lineHeight: 1.08,
                marginTop: 6,
              }}
            >
              {listing.location.city}, {listing.location.province}
            </div>
          </div>

          <div
            style={{
              flex: 1,
              position: 'relative',
              borderRadius: 16,
              overflow: 'hidden',
              border: `2px solid ${CASE_THEME.crimson}`,
              backgroundColor: '#111318',
            }}
          >
            {hasRealPhoto && activePhoto && sceneProgress > 0.25 ? (
              <>
                <Img
                  src={toMediaSrc(activePhoto)}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    transform: `scale(${interpolate(sceneProgress, [0.25, 1], [1.02, 1.1]).toFixed(3)})`,
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    top: 16,
                    left: 16,
                    backgroundColor: 'rgba(10,11,14,0.82)',
                    border: '1px solid rgba(16,185,129,0.7)',
                    color: CASE_THEME.emerald,
                    padding: '6px 12px',
                    borderRadius: 6,
                    fontSize: 14,
                    fontWeight: 800,
                    letterSpacing: '0.1em',
                  }}
                >
                  ACTUAL LISTING PHOTO ({activePhotoIdx + 1}/{verifiedPhotos.length})
                </div>
              </>
            ) : hasSatellite && listing.satelliteImagePath ? (
              <>
                <Img
                  src={toMediaSrc(listing.satelliteImagePath)}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    transform: `scale(${interpolate(sceneProgress, [0, 1], [1.05, 1.24]).toFixed(3)})`,
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <div
                    style={{
                      width: 118,
                      height: 118,
                      border: `3px solid ${CASE_THEME.crimson}`,
                      boxShadow: `0 0 28px ${CASE_THEME.crimsonGlow}`,
                    }}
                  />
                </div>
                <div
                  style={{
                    position: 'absolute',
                    bottom: 14,
                    left: 14,
                    backgroundColor: 'rgba(10,11,14,0.84)',
                    padding: '5px 10px',
                    borderRadius: 5,
                    fontSize: 13,
                    color: CASE_THEME.inkMuted,
                  }}
                >
                  Approx. area · Esri World Imagery
                </div>
              </>
            ) : (
              <>
                <PhilippinesZoomMap
                  city={listing.location.city}
                  province={listing.location.province}
                  region={listing.location.region}
                  progress={sceneProgress}
                  width={660}
                  height={720}
                  zoomStrength={1.15}
                />
                <div
                  style={{
                    position: 'absolute',
                    bottom: 14,
                    left: 14,
                    backgroundColor: 'rgba(10,11,14,0.86)',
                    padding: '6px 12px',
                    borderRadius: 6,
                    fontSize: 14,
                    color: CASE_THEME.gold,
                    fontWeight: 700,
                  }}
                >
                  No photo published by source · Verified map location
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}

      {/* SCENE 3: "THE RECEIPTS" + Highlight Sweep + Rubber Stamp Slam */}
      {activeScene === 3 ? (
        <div
          style={{
            position: 'absolute',
            inset: '110px 30px 240px',
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div
              style={{
                fontSize: 20,
                fontWeight: 900,
                letterSpacing: '0.16em',
                color: CASE_THEME.crimson,
              }}
            >
              OFFICIAL RECEIPT
            </div>
            <div style={{ fontSize: 15, color: CASE_THEME.inkMuted }}>{listing.propertyType}</div>
          </div>

          <div
            style={{
              flex: 1,
              position: 'relative',
              backgroundColor: hasReceipt ? '#F4F1EA' : CASE_THEME.bgPanel,
              borderRadius: 14,
              overflow: 'hidden',
              border: `1.5px solid ${CASE_THEME.border}`,
              padding: hasReceipt ? 0 : 28,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            {hasReceipt && listing.receiptImagePath ? (
              <>
                <Img
                  src={toMediaSrc(listing.receiptImagePath)}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    filter: 'contrast(1.04)',
                  }}
                />
                {/* Animated crimson highlight sweep */}
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: '44%',
                    height: 54,
                    width: `${interpolate(sceneProgress, [0.1, 0.55], [0, 100], {
                      extrapolateLeft: 'clamp',
                      extrapolateRight: 'clamp',
                    })}%`,
                    backgroundColor: 'rgba(239,68,68,0.28)',
                    borderTop: `2px solid ${CASE_THEME.crimson}`,
                    borderBottom: `2px solid ${CASE_THEME.crimson}`,
                  }}
                />
              </>
            ) : (
              <>
                <div>
                  <div
                    style={{
                      fontSize: 14,
                      letterSpacing: '0.18em',
                      color: CASE_THEME.gold,
                      textTransform: 'uppercase',
                      fontWeight: 700,
                    }}
                  >
                    {srcMeta.label} · Public Foreclosure Record
                  </div>
                  <div
                    style={{
                      marginTop: 12,
                      fontSize: 28,
                      fontWeight: 700,
                      lineHeight: 1.25,
                    }}
                  >
                    {listing.location.fullAddress}
                  </div>
                </div>

                <div
                  style={{
                    position: 'relative',
                    backgroundColor: 'rgba(239,68,68,0.14)',
                    borderLeft: `5px solid ${CASE_THEME.crimson}`,
                    padding: '20px 22px',
                    borderRadius: 6,
                  }}
                >
                  <div style={{ fontSize: 14, color: CASE_THEME.inkMuted, letterSpacing: '0.14em' }}>
                    MINIMUM BID PRICE
                  </div>
                  <div
                    style={{
                      fontSize: 54,
                      fontWeight: 900,
                      fontFamily: BROADCAST_THEME.mono,
                      color: CASE_THEME.gold,
                      marginTop: 4,
                    }}
                  >
                    {formatPhp(listing.minimumBidPrice)}
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 18,
                    fontSize: 20,
                  }}
                >
                  <div style={{ borderTop: `1px solid ${CASE_THEME.border}`, paddingTop: 12 }}>
                    <div style={{ fontSize: 13, color: CASE_THEME.inkMuted }}>LOT / FLOOR AREA</div>
                    <div style={{ fontWeight: 700, marginTop: 4, fontFamily: BROADCAST_THEME.mono }}>
                      {listing.lotAreaSqm ? `${listing.lotAreaSqm} sqm lot` : '—'}
                      {listing.floorAreaSqm ? ` · ${listing.floorAreaSqm} sqm flr` : ''}
                    </div>
                  </div>
                  <div style={{ borderTop: `1px solid ${CASE_THEME.border}`, paddingTop: 12 }}>
                    <div style={{ fontSize: 13, color: CASE_THEME.inkMuted }}>DEADLINE</div>
                    <div style={{ fontWeight: 700, marginTop: 4, fontFamily: BROADCAST_THEME.mono }}>
                      {listing.biddingDeadline ?? 'Verify Cutoff'}
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* Heavy Slammed Rubber Stamp */}
            <div
              style={{
                position: 'absolute',
                bottom: 28,
                right: 24,
                transform: `rotate(-8deg) scale(${interpolate(stampSpring, [0, 1], [2.4, 1]).toFixed(3)})`,
                opacity: interpolate(stampSpring, [0, 0.25, 1], [0, 1, 1]),
                border: `5px solid ${stampHex}`,
                color: stampHex,
                backgroundColor: 'rgba(10,11,14,0.88)',
                padding: '10px 20px',
                borderRadius: 6,
                fontSize: 28,
                fontWeight: 900,
                letterSpacing: '0.1em',
                boxShadow: `0 12px 34px rgba(0,0,0,0.65)`,
              }}
            >
              {reel.stampLabel}
            </div>
          </div>
        </div>
      ) : null}

      {/* SCENE 4: Reality-Check Math */}
      {activeScene === 4 ? (
        <div
          style={{
            position: 'absolute',
            inset: '115px 34px 240px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 28,
          }}
        >
          <div>
            <div
              style={{
                fontSize: 16,
                letterSpacing: '0.2em',
                color: CASE_THEME.crimson,
                fontWeight: 800,
              }}
            >
              REALITY-CHECK MATH
            </div>
            <div
              style={{
                fontSize: 40,
                fontWeight: 800,
                fontFamily: BROADCAST_THEME.serif,
                marginTop: 6,
              }}
            >
              Sulit Ba Talaga?
            </div>
          </div>

          <div
            style={{
              backgroundColor: CASE_THEME.bgPanel,
              border: `1px solid ${CASE_THEME.border}`,
              borderRadius: 14,
              padding: 26,
              display: 'flex',
              flexDirection: 'column',
              gap: 20,
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 18 }}>
                <span style={{ color: CASE_THEME.inkMuted }}>Minimum Bid</span>
                <span style={{ fontFamily: BROADCAST_THEME.mono, fontWeight: 800, color: CASE_THEME.gold }}>
                  {formatPhp(listing.minimumBidPrice)}
                </span>
              </div>
              <div style={{ height: 22, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 6, marginTop: 8, overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${interpolate(sceneProgress, [0, 0.35], [0, listing.estimatedMarketValue ? Math.min(100, (listing.minimumBidPrice / listing.estimatedMarketValue) * 100) : 78], { extrapolateRight: 'clamp' })}%`,
                    backgroundColor: CASE_THEME.crimson,
                  }}
                />
              </div>
            </div>

            {listing.estimatedMarketValue ? (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 18 }}>
                  <span style={{ color: CASE_THEME.inkMuted }}>Est. Market Value</span>
                  <span style={{ fontFamily: BROADCAST_THEME.mono, fontWeight: 700 }}>
                    {formatPhp(listing.estimatedMarketValue)}
                  </span>
                </div>
                <div style={{ height: 22, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 6, marginTop: 8, overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${interpolate(sceneProgress, [0.1, 0.45], [0, 100], { extrapolateRight: 'clamp' })}%`,
                      backgroundColor: CASE_THEME.emerald,
                    }}
                  />
                </div>
                {discount ? (
                  <div style={{ marginTop: 8, fontSize: 20, fontWeight: 800, color: CASE_THEME.emerald }}>
                    Est. {discount}% Below Market Value
                  </div>
                ) : null}
              </div>
            ) : null}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 16,
                borderTop: `1px solid ${CASE_THEME.border}`,
                paddingTop: 18,
              }}
            >
              <div>
                <div style={{ fontSize: 13, color: CASE_THEME.inkMuted, letterSpacing: '0.1em' }}>
                  PRICE / SQM
                </div>
                <div style={{ fontSize: 26, fontWeight: 800, fontFamily: BROADCAST_THEME.mono, marginTop: 4 }}>
                  {ppsqm ? formatPhp(ppsqm) : '—'}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 13, color: CASE_THEME.inkMuted, letterSpacing: '0.1em' }}>
                  EST. MONTHLY (20 YR)
                </div>
                <div style={{ fontSize: 26, fontWeight: 800, fontFamily: BROADCAST_THEME.mono, color: CASE_THEME.gold, marginTop: 4 }}>
                  ~{formatPhp(monthly)}
                </div>
              </div>
            </div>
          </div>

          {/* Honest Catch Box */}
          <div
            style={{
              backgroundColor: 'rgba(239,68,68,0.12)',
              border: `1.5px solid ${CASE_THEME.crimson}`,
              borderRadius: 12,
              padding: '18px 22px',
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 900, letterSpacing: '0.16em', color: CASE_THEME.crimson }}>
              THE HONEST CATCH
            </div>
            <div style={{ fontSize: 21, lineHeight: 1.35, marginTop: 6, color: CASE_THEME.ink }}>
              {reel.honestCatch}
            </div>
          </div>
        </div>
      ) : null}

      {/* SCENE 5: Verdict Stamp + Prime Asset Realty PH CTA */}
      {activeScene === 5 ? (
        <div
          style={{
            position: 'absolute',
            inset: '115px 34px 230px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            gap: 28,
          }}
        >
          <div
            style={{
              transform: `rotate(-6deg) scale(${interpolate(stampSpring, [0, 1], [2.2, 1]).toFixed(3)})`,
              border: `7px solid ${CASE_THEME.crimson}`,
              padding: '22px 38px',
              borderRadius: 10,
              boxShadow: `0 0 54px ${CASE_THEME.crimsonGlow}`,
              backgroundColor: 'rgba(10,11,14,0.88)',
            }}
          >
            <div
              style={{
                fontSize: 64,
                fontWeight: 900,
                letterSpacing: '0.06em',
                color: CASE_THEME.crimson,
                lineHeight: 1,
              }}
            >
              BILI O PASS?
            </div>
          </div>

          <div style={{ fontSize: 32, fontWeight: 800, maxWidth: 560, lineHeight: 1.25 }}>
            {reel.verdictQuestion}
          </div>
          <div style={{ fontSize: 24, color: CASE_THEME.gold, fontWeight: 700 }}>
            {formatPhp(listing.minimumBidPrice)} · {srcMeta.shortLabel}
          </div>

          <div
            style={{
              marginTop: 12,
              backgroundColor: CASE_THEME.bgPanel,
              border: `1px solid ${CASE_THEME.border}`,
              borderRadius: 14,
              padding: '20px 30px',
              width: '100%',
            }}
          >
            <div
              style={{
                fontSize: 28,
                fontWeight: 800,
                fontFamily: BROADCAST_THEME.serif,
                color: CASE_THEME.ink,
              }}
            >
              {settings.brokerageName}
            </div>
            <div style={{ fontSize: 16, color: CASE_THEME.gold, marginTop: 6, fontFamily: BROADCAST_THEME.mono }}>
              {settings.ctaUrl || 'https://www.youtube.com/@PrimeAssetRealtyPH'}
            </div>
            <div
              style={{
                marginTop: 16,
                display: 'flex',
                justifyContent: 'center',
                gap: 14,
                fontSize: 16,
                fontWeight: 800,
                letterSpacing: '0.08em',
              }}
            >
              <span style={{ padding: '8px 16px', backgroundColor: CASE_THEME.crimson, borderRadius: 6 }}>
                COMMENT BILI / PASS
              </span>
              <span style={{ padding: '8px 16px', backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 6 }}>
                FOLLOW
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {/* Word-by-Word Punchy Taglish Captions */}
      <div
        style={{
          position: 'absolute',
          left: 34,
          right: 34,
          bottom: 84,
          display: 'flex',
          justifyContent: 'center',
          pointerEvents: 'none',
          zIndex: 30,
        }}
      >
        <div
          style={{
            backgroundColor: 'rgba(7, 8, 11, 0.88)',
            border: '1px solid rgba(255,255,255,0.18)',
            padding: '12px 24px',
            borderRadius: 10,
            fontSize: 34,
            fontWeight: 900,
            lineHeight: 1.15,
            textAlign: 'center',
            textTransform: 'uppercase',
            letterSpacing: '0.02em',
            color: '#FFFFFF',
            textShadow: '0 3px 12px rgba(0,0,0,0.85)',
          }}
        >
          {activeCaption}
        </div>
      </div>

      {/* Subtle channel watermark footer */}
      <div
        style={{
          position: 'absolute',
          bottom: 28,
          left: 34,
          right: 34,
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 14,
          color: 'rgba(248,247,244,0.52)',
          letterSpacing: '0.08em',
          zIndex: 25,
        }}
      >
        <span>{settings.brokerageName.toUpperCase()}</span>
        <span>VERIFY DIRECTLY WITH {srcMeta.shortLabel.toUpperCase()}</span>
      </div>
    </AbsoluteFill>
  );
};
