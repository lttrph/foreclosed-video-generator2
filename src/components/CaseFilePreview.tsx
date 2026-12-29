import React from 'react';
import {
  formatPhp,
  getPricePerSqm,
  type PropertyListing,
  type ReelPlan,
  type StudioSettings,
} from '../scraper/types';
import { PhilippinesZoomMap } from './PhilippinesZoomMap';
import { PHILIPPINES_ISLANDS, projectToMapBox, resolveCityCoord } from '../data/philippinesMap';
import {
  BROADCAST_THEME,
  SOURCE_META,
  estimateMonthlyAmortization,
  getDiscountPercent,
  getRealListingImagePath,
} from '../remotion/theme';

interface CaseFilePreviewProps {
  reel: ReelPlan;
  allListings: PropertyListing[];
  settings: StudioSettings;
  progress: number;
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

function stampColorHex(color: ReelPlan['stampColor']): string {
  if (color === 'emerald') return '#10B981';
  if (color === 'amber') return '#F59E0B';
  return '#EF4444';
}

export const CaseFilePreview: React.FC<CaseFilePreviewProps> = ({
  reel,
  allListings,
  settings,
  progress,
}) => {
  const p = Math.max(0, Math.min(1, progress));
  const listing = reel.listing;
  const srcMeta = SOURCE_META[listing.source] ?? {
    label: listing.source,
    shortLabel: listing.source,
    color: '#E7CB91',
  };

  const activeScene = p < 0.14 ? 1 : p < 0.3 ? 2 : p < 0.56 ? 3 : p < 0.8 ? 4 : 5;
  const sp =
    activeScene === 1
      ? p / 0.14
      : activeScene === 2
        ? (p - 0.14) / 0.16
        : activeScene === 3
          ? (p - 0.3) / 0.26
          : activeScene === 4
            ? (p - 0.56) / 0.24
            : (p - 0.8) / 0.2;

  const verifiedPhotos = [
    ...(listing.galleryImages ?? []),
    listing.imageUrl,
  ].filter((u): u is string => Boolean(getRealListingImagePath(u)));
  const uniquePhotos = Array.from(new Set(verifiedPhotos));
  const activePhoto = uniquePhotos[Math.min(Math.max(0, uniquePhotos.length - 1), Math.floor(sp * uniquePhotos.length))];
  const discount = getDiscountPercent(listing);
  const ppsqm = getPricePerSqm(listing);
  const monthly = estimateMonthlyAmortization(listing.minimumBidPrice);
  const stampHex = stampColorHex(reel.stampColor);
  const chunks = getWordChunks(reel.narrationScript, 3);
  const activeCaption = chunks[Math.min(chunks.length - 1, Math.floor(p * chunks.length))] ?? '';

  const funnelCount =
    sp < 0.45
      ? Math.max(
          reel.funnelCounts.photoVerified,
          Math.round(
            reel.funnelCounts.totalScanned -
              (reel.funnelCounts.totalScanned - reel.funnelCounts.photoVerified) * (sp / 0.45),
          ),
        )
      : sp < 0.78
        ? Math.max(
            1,
            Math.round(
              reel.funnelCounts.photoVerified -
                (reel.funnelCounts.photoVerified - 1) * ((sp - 0.45) / 0.33),
            ),
          )
        : 1;

  const mapW = 300;
  const mapH = 260;
  const targetPin = projectToMapBox(
    resolveCityCoord(listing.location.city, listing.location.province, listing.location.region),
    mapW,
    mapH,
  );

  return (
    <div
      className="relative w-full h-full overflow-hidden text-[#F8F7F4]"
      style={{
        backgroundColor: '#0A0B0E',
        backgroundImage:
          'radial-gradient(circle at 50% 24%, rgba(239,68,68,0.16) 0%, rgba(10,11,14,0.92) 60%, #07080B 100%)',
        fontFamily: BROADCAST_THEME.sans,
      }}
    >
      {/* Top progress bar */}
      <div className="absolute top-2.5 left-4 right-4 h-1 rounded bg-white/15 overflow-hidden z-20">
        <div className="h-full bg-red-500" style={{ width: `${p * 100}%` }} />
      </div>

      {/* Masthead */}
      <div className="absolute top-5 left-4 right-4 flex items-center justify-between z-20">
        <div className="flex items-center gap-1.5">
          <span className="px-1.5 py-0.5 bg-red-500 text-white text-[10px] font-black tracking-widest rounded">
            {reel.dayLabel}
          </span>
          <span className="text-[11px] font-extrabold tracking-wider">
            BILI O <span className="text-red-500">PASS?</span>
          </span>
        </div>
        <span className="text-[10px] font-bold tracking-wider" style={{ color: '#E7CB91' }}>
          {srcMeta.shortLabel.toUpperCase()}
        </span>
      </div>

      {/* Scene 1: Tilted PH Funnel Map */}
      {activeScene === 1 ? (
        <div className="absolute inset-x-3 top-14 bottom-24 flex flex-col items-center justify-between">
          <div className="text-center">
            <div className="text-[9px] font-extrabold tracking-[0.22em] text-red-500 uppercase">
              {sp < 0.45 ? 'Scanning Deals' : sp < 0.78 ? 'Filtering Real Photos' : 'Today’s Case File'}
            </div>
            <div
              className="text-6xl font-black font-mono tabular-nums leading-none mt-1"
              style={{ color: sp >= 0.78 ? '#EF4444' : '#F8F7F4' }}
            >
              {funnelCount}
            </div>
            <div className="text-[10px] text-neutral-400 mt-1">
              {reel.funnelCounts.totalScanned} scanned → {reel.funnelCounts.photoVerified} photo-verified → 1
            </div>
          </div>

          <div
            className="w-full flex items-center justify-center"
            style={{ perspective: '520px' }}
          >
            <svg
              viewBox={`0 0 ${mapW} ${mapH}`}
              className="w-[250px] h-[215px]"
              style={{
                transform: `rotateX(${50 - sp * 14}deg) scale(${0.95 + sp * 0.14})`,
              }}
            >
              <defs>
                <pattern id="prev-cf-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                  <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(239,68,68,0.18)" strokeWidth="0.8" />
                </pattern>
              </defs>
              <rect width={mapW} height={mapH} fill="url(#prev-cf-grid)" rx={10} />
              {PHILIPPINES_ISLANDS.map((island) => (
                <polygon
                  key={island.name}
                  points={island.points
                    .map((pt) => {
                      const pr = projectToMapBox(pt, mapW, mapH);
                      return `${pr.x.toFixed(1)},${pr.y.toFixed(1)}`;
                    })
                    .join(' ')}
                  fill="rgba(245,242,235,0.08)"
                  stroke="rgba(245,242,235,0.34)"
                  strokeWidth="0.9"
                />
              ))}
              {allListings.slice(0, 22).map((item, idx) => {
                const pin = projectToMapBox(
                  resolveCityCoord(item.location.city, item.location.province, item.location.region),
                  mapW,
                  mapH,
                );
                const isTarget = item.id === listing.id;
                return (
                  <g key={item.id} opacity={isTarget ? 1 : Math.max(0.15, 0.75 - sp * 0.6)}>
                    <line
                      x1={pin.x}
                      y1={pin.y}
                      x2={pin.x}
                      y2={pin.y - (isTarget ? 44 : 14 + (idx % 3) * 6)}
                      stroke={isTarget ? '#EF4444' : '#E7CB91'}
                      strokeWidth={isTarget ? 2.8 : 1.2}
                    />
                    <circle cx={pin.x} cy={pin.y} r={isTarget ? 4.5 : 1.8} fill={isTarget ? '#EF4444' : '#E7CB91'} />
                  </g>
                );
              })}
              <circle cx={targetPin.x} cy={targetPin.y} r={24} fill="rgba(239,68,68,0.22)" />
            </svg>
          </div>

          <div className="text-center text-xs font-extrabold leading-snug px-2">
            {reel.hookLine}
          </div>
        </div>
      ) : null}

      {/* Scene 2: Real Photo or Satellite / Map Dive */}
      {activeScene === 2 ? (
        <div className="absolute inset-x-3.5 top-14 bottom-24 flex flex-col gap-2.5">
          <div className="text-center">
            <div className="text-[9px] font-extrabold tracking-[0.2em] text-red-500">
              {reel.angleTitle}
            </div>
            <div className="text-xl font-bold leading-tight mt-0.5" style={{ fontFamily: BROADCAST_THEME.serif }}>
              {listing.location.city}, {listing.location.province}
            </div>
          </div>
          <div className="relative flex-1 rounded-lg overflow-hidden border-2 border-red-500 bg-[#111318]">
            {activePhoto ? (
              <>
                <img
                  src={activePhoto.startsWith('http') ? activePhoto : `/${activePhoto.replace(/^\/+/, '')}`}
                  alt={listing.location.city}
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-2 left-2 px-1.5 py-0.5 text-[9px] font-extrabold bg-black/80 text-emerald-400 border border-emerald-400/60 rounded">
                  ACTUAL LISTING PHOTO
                </span>
              </>
            ) : listing.satelliteImagePath ? (
              <>
                <img
                  src={`/${listing.satelliteImagePath.replace(/^\/+/, '')}`}
                  alt={listing.location.city}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-16 h-16 border-2 border-red-500 shadow-[0_0_16px_rgba(239,68,68,0.5)]" />
                </div>
                <span className="absolute bottom-2 left-2 px-1.5 py-0.5 text-[8px] bg-black/80 text-neutral-300 rounded">
                  Approx. area · Esri World Imagery
                </span>
              </>
            ) : (
              <>
                <PhilippinesZoomMap
                  city={listing.location.city}
                  province={listing.location.province}
                  region={listing.location.region}
                  progress={sp}
                  width={310}
                  height={350}
                  zoomStrength={1.1}
                />
                <span className="absolute bottom-2 left-2 px-1.5 py-0.5 text-[8px] font-semibold bg-black/85 text-amber-200 rounded">
                  No photo published · Verified map location
                </span>
              </>
            )}
          </div>
        </div>
      ) : null}

      {/* Scene 3: Official Receipt + Stamp */}
      {activeScene === 3 ? (
        <div className="absolute inset-x-3.5 top-14 bottom-24 flex flex-col gap-2.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-black tracking-[0.16em] text-red-500">OFFICIAL RECEIPT</span>
            <span className="text-neutral-400 truncate max-w-[140px]">{listing.propertyType}</span>
          </div>
          <div className="relative flex-1 rounded-lg border border-white/15 bg-[#12151C] p-4 flex flex-col justify-between overflow-hidden">
            {listing.receiptImagePath ? (
              <img
                src={`/${listing.receiptImagePath.replace(/^\/+/, '')}`}
                alt="Official listing receipt"
                className="w-full h-full object-cover absolute inset-0"
              />
            ) : (
              <>
                <div>
                  <div className="text-[9px] uppercase tracking-[0.15em] font-bold" style={{ color: '#E7CB91' }}>
                    {srcMeta.label}
                  </div>
                  <div className="text-xs font-semibold mt-1 leading-snug">
                    {listing.location.fullAddress}
                  </div>
                </div>
                <div className="bg-red-500/15 border-l-4 border-red-500 p-2.5 rounded">
                  <div className="text-[8px] text-neutral-300 tracking-[0.12em]">MINIMUM BID PRICE</div>
                  <div className="text-2xl font-black font-mono mt-0.5" style={{ color: '#E7CB91' }}>
                    {formatPhp(listing.minimumBidPrice)}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[10px] border-t border-white/10 pt-2">
                  <div>
                    <div className="text-[8px] text-neutral-400">AREA</div>
                    <div className="font-mono font-bold">
                      {listing.lotAreaSqm ? `${listing.lotAreaSqm} sqm` : listing.floorAreaSqm ? `${listing.floorAreaSqm} sqm` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[8px] text-neutral-400">DEADLINE</div>
                    <div className="font-mono font-bold truncate">
                      {listing.biddingDeadline ?? 'Confirm'}
                    </div>
                  </div>
                </div>
              </>
            )}

            <div
              className="absolute bottom-3 right-3 px-2.5 py-1 rounded text-[11px] font-black tracking-wider border-2 bg-black/90"
              style={{
                borderColor: stampHex,
                color: stampHex,
                transform: 'rotate(-8deg)',
              }}
            >
              {reel.stampLabel}
            </div>
          </div>
        </div>
      ) : null}

      {/* Scene 4: Reality-Check Math */}
      {activeScene === 4 ? (
        <div className="absolute inset-x-3.5 top-14 bottom-24 flex flex-col justify-center gap-3">
          <div>
            <div className="text-[9px] font-extrabold tracking-[0.18em] text-red-500">
              REALITY-CHECK MATH
            </div>
            <div className="text-xl font-bold mt-0.5" style={{ fontFamily: BROADCAST_THEME.serif }}>
              Sulit Ba Talaga?
            </div>
          </div>

          <div className="bg-[#12151C] border border-white/15 rounded-lg p-3 space-y-2.5">
            <div>
              <div className="flex justify-between text-[10px]">
                <span className="text-neutral-400">Min Bid</span>
                <span className="font-mono font-bold" style={{ color: '#E7CB91' }}>
                  {formatPhp(listing.minimumBidPrice)}
                </span>
              </div>
              <div className="h-2.5 bg-white/10 rounded mt-1 overflow-hidden">
                <div
                  className="h-full bg-red-500"
                  style={{
                    width: `${listing.estimatedMarketValue ? Math.min(100, (listing.minimumBidPrice / listing.estimatedMarketValue) * 100) : 78}%`,
                  }}
                />
              </div>
            </div>
            {listing.estimatedMarketValue ? (
              <div>
                <div className="flex justify-between text-[10px]">
                  <span className="text-neutral-400">Est. Market</span>
                  <span className="font-mono font-bold">{formatPhp(listing.estimatedMarketValue)}</span>
                </div>
                <div className="h-2.5 bg-white/10 rounded mt-1 overflow-hidden">
                  <div className="h-full bg-emerald-500 w-full" />
                </div>
                {discount ? (
                  <div className="text-[10px] font-bold text-emerald-400 mt-1">
                    Est. {discount}% Below Market Value
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-2">
              <div>
                <div className="text-[8px] text-neutral-400">PRICE / SQM</div>
                <div className="font-mono font-bold text-xs">{ppsqm ? formatPhp(ppsqm) : '—'}</div>
              </div>
              <div>
                <div className="text-[8px] text-neutral-400">EST. MONTHLY</div>
                <div className="font-mono font-bold text-xs" style={{ color: '#E7CB91' }}>
                  ~{formatPhp(monthly)}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-red-500/15 border border-red-500 rounded-lg p-2.5">
            <div className="text-[8px] font-black tracking-[0.14em] text-red-400">
              THE HONEST CATCH
            </div>
            <div className="text-[10px] leading-snug mt-0.5 text-neutral-100">
              {reel.honestCatch}
            </div>
          </div>
        </div>
      ) : null}

      {/* Scene 5: Verdict Stamp + Channel CTA */}
      {activeScene === 5 ? (
        <div className="absolute inset-x-3.5 top-14 bottom-24 flex flex-col items-center justify-center text-center gap-3">
          <div
            className="border-4 border-red-500 px-4 py-2 rounded-md bg-black/85 shadow-[0_0_24px_rgba(239,68,68,0.45)]"
            style={{ transform: 'rotate(-6deg)' }}
          >
            <div className="text-2xl font-black tracking-wider text-red-500">
              BILI O PASS?
            </div>
          </div>
          <div className="text-sm font-bold leading-snug px-2">
            {reel.verdictQuestion}
          </div>
          <div className="text-xs font-mono font-semibold" style={{ color: '#E7CB91' }}>
            {formatPhp(listing.minimumBidPrice)} · {srcMeta.shortLabel}
          </div>
          <div className="w-full bg-[#12151C] border border-white/15 rounded-lg p-3 mt-1">
            <div className="text-xs font-bold" style={{ fontFamily: BROADCAST_THEME.serif }}>
              {settings.brokerageName}
            </div>
            <div className="text-[8px] font-mono mt-0.5 truncate" style={{ color: '#E7CB91' }}>
              {settings.ctaUrl || 'https://www.youtube.com/@PrimeAssetRealtyPH'}
            </div>
            <div className="flex justify-center gap-1.5 mt-2 text-[9px] font-extrabold">
              <span className="px-2 py-0.5 bg-red-500 rounded">COMMENT BILI / PASS</span>
              <span className="px-2 py-0.5 bg-white/15 rounded">FOLLOW</span>
            </div>
          </div>
        </div>
      ) : null}

      {/* Bold synced caption chunk */}
      <div className="absolute left-3 right-3 bottom-9 flex justify-center z-30 pointer-events-none">
        <div className="bg-black/90 border border-white/15 px-3 py-1.5 rounded-md text-xs font-black uppercase tracking-wide text-center leading-tight">
          {activeCaption}
        </div>
      </div>

      {/* Footer attribution */}
      <div className="absolute bottom-2.5 left-4 right-4 flex justify-between text-[8px] text-white/50 tracking-wider">
        <span>{settings.brokerageName.toUpperCase()}</span>
        <span>VERIFY WITH {srcMeta.shortLabel.toUpperCase()}</span>
      </div>
    </div>
  );
};
