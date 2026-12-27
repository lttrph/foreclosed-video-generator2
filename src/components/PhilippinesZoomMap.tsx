import React from 'react';
import {
  PHILIPPINES_ISLANDS,
  formatCoordLabel,
  projectToMapBox,
  resolveCityCoord,
} from '../data/philippinesMap';

export interface PhilippinesZoomMapProps {
  city: string;
  province: string;
  region?: 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao';
  /** Normalized slide progress from 0 to 1 */
  progress: number;
  width?: number;
  height?: number;
  className?: string;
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
 * 100% free, offline, copyright-safe animated Philippines vector map.
 * Shared directly by both the Remotion 720p video renderer and the browser Studio preview.
 */
export const PhilippinesZoomMap: React.FC<PhilippinesZoomMapProps> = ({
  city,
  province,
  region,
  progress,
  width = 1280,
  height = 720,
  className,
}) => {
  const p = Math.max(0, Math.min(1, progress));
  const targetCoord = resolveCityCoord(city, province, region);
  const pin = projectToMapBox(targetCoord, width, height);

  // Smooth zoom sweep over the first 60% of the slide, followed by gentle continuous drift.
  const zoomEase = easeOutCubic(p / 0.6);
  const scale = 1.0 + zoomEase * 3.15;

  const baseCenterX = width * 0.5;
  const baseCenterY = height * 0.5;

  // Bias final viewport so the glowing pin stays clearly visible while text & card remain unobstructed.
  const targetOffsetX = width * 0.02;
  const targetOffsetY = -height * 0.02;

  const driftX = Math.sin(p * Math.PI * 1.4) * 16;
  const driftY = Math.cos(p * Math.PI * 1.1) * 10;

  const camX = baseCenterX + (pin.x - baseCenterX) * zoomEase + driftX;
  const camY = baseCenterY + (pin.y - baseCenterY) * zoomEase + driftY;

  const viewportAnchorX = width * 0.5 + targetOffsetX * zoomEase;
  const viewportAnchorY = height * 0.5 + targetOffsetY * zoomEase;

  // Repeating radar pulse rings around the pinned city.
  const pulseA = (p * 3.2) % 1;
  const pulseB = (p * 3.2 + 0.5) % 1;

  // Inverse scale factors so lines, pin dot, and labels stay crisp as the camera zooms in.
  const strokeScale = Math.pow(scale, 0.72);
  const markerScale = 1 / Math.pow(scale, 0.78);

  const regionLabel = region ?? 'Philippines';
  const coordText = formatCoordLabel(targetCoord);
  const gridSpacing = 64;

  // Subtle background reference dots for major hubs so viewers keep geographic context during zoom.
  const hubLabels: Array<{ name: string; lon: number; lat: number }> = [
    { name: 'Manila', lon: 120.9842, lat: 14.5995 },
    { name: 'Cebu', lon: 123.8854, lat: 10.3157 },
    { name: 'Davao', lon: 125.4553, lat: 7.1907 },
  ];

  const activeIsSameHub = (name: string) =>
    city.toLowerCase().includes(name.toLowerCase());

  const safePatternId = `ph-map-grid-${city.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'ph'}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      style={{
        display: 'block',
        width: '100%',
        height: '100%',
        background:
          'radial-gradient(circle at 60% 42%, #112A36 0%, #0B1526 55%, #070E1A 100%)',
      }}
      aria-label={`Animated map zooming to ${city}, ${province}`}
    >
      <defs>
        <pattern
          id={safePatternId}
          width={gridSpacing}
          height={gridSpacing}
          patternUnits="userSpaceOnUse"
        >
          <path
            d={`M ${gridSpacing} 0 L 0 0 0 ${gridSpacing}`}
            fill="none"
            stroke="rgba(148, 163, 184, 0.12)"
            strokeWidth={1}
          />
        </pattern>
        <radialGradient id={`${safePatternId}-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(16, 185, 129, 0.45)" />
          <stop offset="60%" stopColor="rgba(16, 185, 129, 0.12)" />
          <stop offset="100%" stopColor="rgba(16, 185, 129, 0)" />
        </radialGradient>
      </defs>

      {/* Static subtle ocean graticule */}
      <rect width={width} height={height} fill={`url(#${safePatternId})`} />

      {/* Camera-transformed Philippines archipelago */}
      <g
        transform={`translate(${viewportAnchorX.toFixed(2)}, ${viewportAnchorY.toFixed(2)}) scale(${scale.toFixed(4)}) translate(${(-camX).toFixed(2)}, ${(-camY).toFixed(2)})`}
      >
        {/* Subtle compass latitude/longitude rings centered on target */}
        <circle
          cx={pin.x}
          cy={pin.y}
          r={140 / strokeScale}
          fill="none"
          stroke="rgba(52, 211, 153, 0.16)"
          strokeWidth={1.2 / strokeScale}
          strokeDasharray={`${6 / strokeScale} ${6 / strokeScale}`}
        />
        <circle
          cx={pin.x}
          cy={pin.y}
          r={240 / strokeScale}
          fill="none"
          stroke="rgba(148, 163, 184, 0.12)"
          strokeWidth={1 / strokeScale}
        />

        {/* Soft halo glow under the target city */}
        <circle
          cx={pin.x}
          cy={pin.y}
          r={115 * markerScale}
          fill={`url(#${safePatternId}-glow)`}
        />

        {/* Simplified copyright-free island polygons */}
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
                  ? 'rgba(16, 185, 129, 0.34)'
                  : 'rgba(148, 163, 184, 0.18)'
              }
              stroke={
                highlighted
                  ? 'rgba(110, 231, 183, 0.9)'
                  : 'rgba(148, 163, 184, 0.48)'
              }
              strokeWidth={(highlighted ? 2.6 : 1.5) / strokeScale}
              strokeLinejoin="round"
            />
          );
        })}

        {/* Quiet reference hub markers for geographic orientation */}
        {hubLabels.map((hub) => {
          if (activeIsSameHub(hub.name)) return null;
          const pt = projectToMapBox({ lon: hub.lon, lat: hub.lat }, width, height);
          return (
            <g key={hub.name} opacity={0.55}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={3.5 * markerScale}
                fill="#CBD5E1"
              />
              <text
                x={pt.x + 8 * markerScale}
                y={pt.y + 4 * markerScale}
                fill="#CBD5E1"
                fontSize={12 * markerScale}
                fontFamily="JetBrains Mono, monospace"
                fontWeight={500}
              >
                {hub.name}
              </text>
            </g>
          );
        })}

        {/* Animated expanding radar rings */}
        <circle
          cx={pin.x}
          cy={pin.y}
          r={(12 + pulseA * 76) * markerScale}
          fill="none"
          stroke="#34D399"
          strokeWidth={2 * markerScale}
          opacity={Math.max(0, 0.85 * (1 - pulseA))}
        />
        <circle
          cx={pin.x}
          cy={pin.y}
          r={(12 + pulseB * 76) * markerScale}
          fill="none"
          stroke="#6EE7B7"
          strokeWidth={1.6 * markerScale}
          opacity={Math.max(0, 0.65 * (1 - pulseB))}
        />

        {/* Target city pin marker */}
        <circle
          cx={pin.x}
          cy={pin.y}
          r={11 * markerScale}
          fill="rgba(16, 185, 129, 0.28)"
          stroke="#6EE7B7"
          strokeWidth={2 * markerScale}
        />
        <circle
          cx={pin.x}
          cy={pin.y}
          r={4.5 * markerScale}
          fill="#ECFDF5"
        />

        {/* Pin callout label */}
        <g
          transform={`translate(${(pin.x + 16 * markerScale).toFixed(2)}, ${(pin.y - 10 * markerScale).toFixed(2)})`}
        >
          <rect
            x={0}
            y={-18 * markerScale}
            width={Math.max(128, city.length * 8.8 + 26) * markerScale}
            height={28 * markerScale}
            rx={6 * markerScale}
            fill="rgba(7, 14, 26, 0.82)"
            stroke="rgba(110, 231, 183, 0.55)"
            strokeWidth={1.2 * markerScale}
          />
          <text
            x={12 * markerScale}
            y={1 * markerScale}
            fill="#A7F3D0"
            fontSize={13 * markerScale}
            fontFamily="Plus Jakarta Sans, DM Sans, sans-serif"
            fontWeight={700}
          >
            {city.toUpperCase()}
          </text>
        </g>
      </g>

      {/* Subtle corner map telemetry label (coordinate & region indicator) */}
      <g transform={`translate(${width - 24}, ${height - 24})`}>
        <text
          x={0}
          y={0}
          textAnchor="end"
          fill="rgba(167, 243, 208, 0.78)"
          fontSize={13}
          fontFamily="JetBrains Mono, monospace"
          fontWeight={500}
        >
          {coordText} · {regionLabel}
        </text>
      </g>
    </svg>
  );
};
