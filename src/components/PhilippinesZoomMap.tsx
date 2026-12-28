import React from 'react';
import {
  PHILIPPINES_ISLANDS,
  projectToMapBox,
  resolveCityCoord,
} from '../data/philippinesMap';

export interface PhilippinesZoomMapProps {
  city: string;
  province: string;
  region?: 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao';
  previousCity?: string;
  previousProvince?: string;
  previousRegion?: 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao';
  /** Normalized slide progress from 0 to 1 */
  progress: number;
  width?: number;
  height?: number;
  className?: string;
  zoomStrength?: number;
}

function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

function isRegionHighlighted(
  islandRegion: 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao',
  activeRegion?: 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao',
): boolean {
  if (!activeRegion) return false;
  if (activeRegion === 'Metro Manila') return islandRegion === 'Luzon';
  return islandRegion === activeRegion;
}

/**
 * Refined editorial cartography map with warm obsidian & champagne gold styling
 * and animated curved route arc from the previous city.
 */
export const PhilippinesZoomMap: React.FC<PhilippinesZoomMapProps> = ({
  city,
  province,
  region,
  previousCity,
  previousProvince,
  previousRegion,
  progress,
  width = 340,
  height = 420,
  className,
  zoomStrength = 0.85,
}) => {
  const p = Math.max(0, Math.min(1, progress));
  const targetCoord = resolveCityCoord(city, province, region);
  const pin = projectToMapBox(targetCoord, width, height);

  const hasPrevious = Boolean(previousCity && previousCity !== city);
  const prevCoord = hasPrevious
    ? resolveCityCoord(previousCity!, previousProvince ?? '', previousRegion)
    : null;
  const prevPin = prevCoord ? projectToMapBox(prevCoord, width, height) : null;

  const zoomEase = easeOutCubic(Math.min(1, p / 0.48));
  const scale = 1.0 + zoomEase * zoomStrength;

  const baseCenterX = width * 0.5;
  const baseCenterY = height * 0.5;
  const camX = baseCenterX + (pin.x - baseCenterX) * zoomEase * 0.65;
  const camY = baseCenterY + (pin.y - baseCenterY) * zoomEase * 0.65;

  const pulse = (p * 2.4) % 1;
  const invScale = 1 / Math.pow(scale, 0.72);
  const strokeScale = Math.pow(scale, 0.72);

  // Curved quadratic Bezier route arc from previous pin to active pin
  let arcPath = '';
  if (prevPin) {
    const midX = (prevPin.x + pin.x) * 0.5;
    const midY = (prevPin.y + pin.y) * 0.5;
    const dx = pin.x - prevPin.x;
    const dy = pin.y - prevPin.y;
    const dist = Math.hypot(dx, dy);
    const curveLift = Math.min(48, Math.max(14, dist * 0.35));
    const ctrlX = midX - (dy / Math.max(1, dist)) * curveLift * 0.55;
    const ctrlY = midY + (dx / Math.max(1, dist)) * curveLift * 0.3 - curveLift * 0.5;
    arcPath = `M ${prevPin.x.toFixed(1)} ${prevPin.y.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${pin.x.toFixed(1)} ${pin.y.toFixed(1)}`;
  }

  const safeId = `ed-map-${city.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'ph'}`;
  const labelShiftLeft = pin.x > width * 0.6;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid meet"
      className={className}
      style={{
        display: 'block',
        width: '100%',
        height: '100%',
        background:
          'radial-gradient(circle at 50% 42%, #1C1A17 0%, #121318 62%, #0C0D11 100%)',
      }}
      aria-label={`Location map highlighting ${city}, ${province}`}
    >
      <defs>
        <radialGradient id={`${safeId}-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(212, 175, 106, 0.5)" />
          <stop offset="55%" stopColor="rgba(212, 175, 106, 0.14)" />
          <stop offset="100%" stopColor="rgba(212, 175, 106, 0)" />
        </radialGradient>
        <pattern
          id={`${safeId}-lines`}
          width="36"
          height="36"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M 36 0 L 0 0 0 36"
            fill="none"
            stroke="rgba(232, 222, 200, 0.045)"
            strokeWidth="1"
          />
        </pattern>
      </defs>

      <rect width={width} height={height} fill={`url(#${safeId}-lines)`} />

      <g
        transform={`translate(${baseCenterX.toFixed(1)}, ${baseCenterY.toFixed(1)}) scale(${scale.toFixed(4)}) translate(${(-camX).toFixed(1)}, ${(-camY).toFixed(1)})`}
      >
        {/* Warm gold halo under active destination */}
        <circle
          cx={pin.x}
          cy={pin.y}
          r={58 * invScale}
          fill={`url(#${safeId}-glow)`}
        />

        {/* Philippine archipelago islands */}
        {PHILIPPINES_ISLANDS.map((island) => {
          const highlighted = isRegionHighlighted(island.region, region);
          const pts = island.points
            .map((pt) => {
              const projected = projectToMapBox(pt, width, height);
              return `${projected.x.toFixed(1)},${projected.y.toFixed(1)}`;
            })
            .join(' ');
          return (
            <polygon
              key={island.name}
              points={pts}
              fill={
                highlighted
                  ? 'rgba(212, 175, 106, 0.24)'
                  : 'rgba(228, 218, 198, 0.08)'
              }
              stroke={
                highlighted
                  ? 'rgba(231, 203, 145, 0.72)'
                  : 'rgba(228, 218, 198, 0.24)'
              }
              strokeWidth={(highlighted ? 1.4 : 0.9) / strokeScale}
              strokeLinejoin="round"
            />
          );
        })}

        {/* Curved flight arc connecting previous listing to active listing */}
        {prevPin && arcPath ? (
          <g>
            <path
              d={arcPath}
              fill="none"
              stroke="rgba(212, 175, 106, 0.55)"
              strokeWidth={1.3 * invScale}
              strokeDasharray={`${4 * invScale} ${3.5 * invScale}`}
              strokeLinecap="round"
            />
            <circle
              cx={prevPin.x}
              cy={prevPin.y}
              r={2.8 * invScale}
              fill="rgba(232, 222, 200, 0.65)"
            />
          </g>
        ) : null}

        {/* Subtle expanding ring around active pin */}
        <circle
          cx={pin.x}
          cy={pin.y}
          r={(6 + pulse * 30) * invScale}
          fill="none"
          stroke="#E7CB91"
          strokeWidth={1.2 * invScale}
          opacity={Math.max(0, 0.75 * (1 - pulse))}
        />

        {/* Active city marker */}
        <circle
          cx={pin.x}
          cy={pin.y}
          r={5.5 * invScale}
          fill="rgba(212, 175, 106, 0.35)"
          stroke="#E7CB91"
          strokeWidth={1.4 * invScale}
        />
        <circle
          cx={pin.x}
          cy={pin.y}
          r={2.5 * invScale}
          fill="#FFF8E7"
        />

        {/* Clean unboxed city label */}
        <text
          x={pin.x + (labelShiftLeft ? -10 : 10) * invScale}
          y={pin.y + 4 * invScale}
          textAnchor={labelShiftLeft ? 'end' : 'start'}
          fill="#F5F2EB"
          fontSize={12 * invScale}
          fontFamily="'Plus Jakarta Sans', 'DM Sans', sans-serif"
          fontWeight={600}
          letterSpacing="0.02em"
        >
          {city}
        </text>
      </g>
    </svg>
  );
};
