export interface GeoCoord {
  lon: number;
  lat: number;
}

export interface IslandPolygon {
  name: string;
  region: 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao';
  points: GeoCoord[];
}

// Detailed Philippine archipelago coastlines (lon, lat) for refined editorial cartography.
export const PHILIPPINES_ISLANDS: IslandPolygon[] = [
  {
    name: 'Luzon',
    region: 'Luzon',
    points: [
      { lon: 120.6, lat: 18.58 },
      { lon: 121.05, lat: 18.62 },
      { lon: 121.55, lat: 18.35 },
      { lon: 121.95, lat: 18.42 },
      { lon: 122.25, lat: 18.2 },
      { lon: 122.35, lat: 17.75 },
      { lon: 122.52, lat: 17.25 },
      { lon: 122.48, lat: 16.78 },
      { lon: 122.2, lat: 16.22 },
      { lon: 121.85, lat: 15.85 },
      { lon: 121.55, lat: 15.45 },
      { lon: 121.65, lat: 14.95 },
      { lon: 122.02, lat: 14.68 },
      { lon: 122.38, lat: 14.32 },
      { lon: 122.92, lat: 14.12 },
      { lon: 123.38, lat: 13.95 },
      { lon: 123.92, lat: 13.78 },
      { lon: 124.08, lat: 13.48 },
      { lon: 124.18, lat: 13.02 },
      { lon: 123.92, lat: 12.56 },
      { lon: 123.62, lat: 12.66 },
      { lon: 123.22, lat: 13.08 },
      { lon: 122.72, lat: 13.35 },
      { lon: 122.42, lat: 13.68 },
      { lon: 121.85, lat: 13.92 },
      { lon: 121.48, lat: 13.68 },
      { lon: 121.05, lat: 13.62 },
      { lon: 120.62, lat: 13.85 },
      { lon: 120.65, lat: 14.22 },
      { lon: 120.96, lat: 14.48 },
      { lon: 120.98, lat: 14.68 },
      { lon: 120.72, lat: 14.84 },
      { lon: 120.52, lat: 14.52 },
      { lon: 120.32, lat: 14.68 },
      { lon: 120.08, lat: 14.95 },
      { lon: 119.95, lat: 15.48 },
      { lon: 119.86, lat: 16.08 },
      { lon: 120.18, lat: 16.22 },
      { lon: 120.34, lat: 16.68 },
      { lon: 120.42, lat: 17.28 },
      { lon: 120.48, lat: 17.85 },
    ],
  },
  {
    name: 'Mindoro',
    region: 'Luzon',
    points: [
      { lon: 120.42, lat: 13.48 },
      { lon: 120.92, lat: 13.52 },
      { lon: 121.38, lat: 13.28 },
      { lon: 121.56, lat: 12.88 },
      { lon: 121.32, lat: 12.24 },
      { lon: 120.95, lat: 12.36 },
      { lon: 120.65, lat: 12.78 },
      { lon: 120.46, lat: 13.15 },
    ],
  },
  {
    name: 'Palawan',
    region: 'Luzon',
    points: [
      { lon: 119.52, lat: 11.42 },
      { lon: 119.64, lat: 10.75 },
      { lon: 119.22, lat: 10.12 },
      { lon: 118.88, lat: 9.72 },
      { lon: 118.32, lat: 9.18 },
      { lon: 117.78, lat: 8.68 },
      { lon: 117.28, lat: 8.32 },
      { lon: 117.12, lat: 8.68 },
      { lon: 117.58, lat: 9.15 },
      { lon: 118.08, lat: 9.62 },
      { lon: 118.68, lat: 10.22 },
      { lon: 119.16, lat: 10.88 },
    ],
  },
  {
    name: 'Masbate',
    region: 'Luzon',
    points: [
      { lon: 123.22, lat: 12.56 },
      { lon: 123.68, lat: 12.42 },
      { lon: 124.06, lat: 11.98 },
      { lon: 123.82, lat: 11.78 },
      { lon: 123.42, lat: 11.98 },
      { lon: 123.16, lat: 12.28 },
    ],
  },
  {
    name: 'Panay',
    region: 'Visayas',
    points: [
      { lon: 121.92, lat: 11.92 },
      { lon: 122.42, lat: 11.78 },
      { lon: 122.98, lat: 11.58 },
      { lon: 123.18, lat: 11.18 },
      { lon: 122.88, lat: 10.88 },
      { lon: 122.58, lat: 10.62 },
      { lon: 122.04, lat: 10.42 },
      { lon: 121.92, lat: 10.82 },
      { lon: 121.98, lat: 11.36 },
    ],
  },
  {
    name: 'Negros',
    region: 'Visayas',
    points: [
      { lon: 122.92, lat: 10.96 },
      { lon: 123.38, lat: 10.92 },
      { lon: 123.48, lat: 10.45 },
      { lon: 123.28, lat: 9.85 },
      { lon: 123.26, lat: 9.04 },
      { lon: 122.88, lat: 9.18 },
      { lon: 122.52, lat: 9.52 },
      { lon: 122.42, lat: 9.98 },
      { lon: 122.72, lat: 10.45 },
    ],
  },
  {
    name: 'Cebu',
    region: 'Visayas',
    points: [
      { lon: 123.98, lat: 11.28 },
      { lon: 124.08, lat: 10.88 },
      { lon: 124.02, lat: 10.42 },
      { lon: 123.82, lat: 9.96 },
      { lon: 123.56, lat: 9.64 },
      { lon: 123.34, lat: 9.42 },
      { lon: 123.36, lat: 9.82 },
      { lon: 123.58, lat: 10.28 },
      { lon: 123.78, lat: 10.82 },
    ],
  },
  {
    name: 'Bohol',
    region: 'Visayas',
    points: [
      { lon: 123.88, lat: 10.08 },
      { lon: 124.36, lat: 10.14 },
      { lon: 124.62, lat: 9.92 },
      { lon: 124.52, lat: 9.62 },
      { lon: 124.02, lat: 9.58 },
      { lon: 123.78, lat: 9.76 },
    ],
  },
  {
    name: 'Leyte',
    region: 'Visayas',
    points: [
      { lon: 124.32, lat: 11.52 },
      { lon: 124.78, lat: 11.42 },
      { lon: 125.06, lat: 11.12 },
      { lon: 125.18, lat: 10.62 },
      { lon: 125.12, lat: 10.18 },
      { lon: 124.84, lat: 10.08 },
      { lon: 124.68, lat: 10.52 },
      { lon: 124.48, lat: 10.95 },
    ],
  },
  {
    name: 'Samar',
    region: 'Visayas',
    points: [
      { lon: 124.32, lat: 12.56 },
      { lon: 124.98, lat: 12.62 },
      { lon: 125.48, lat: 12.35 },
      { lon: 125.68, lat: 11.78 },
      { lon: 125.72, lat: 11.15 },
      { lon: 125.24, lat: 11.24 },
      { lon: 124.88, lat: 11.68 },
      { lon: 124.52, lat: 12.14 },
    ],
  },
  {
    name: 'Mindanao',
    region: 'Mindanao',
    points: [
      { lon: 122.06, lat: 6.9 },
      { lon: 122.58, lat: 7.42 },
      { lon: 123.18, lat: 7.92 },
      { lon: 123.38, lat: 8.58 },
      { lon: 123.82, lat: 8.28 },
      { lon: 124.45, lat: 8.52 },
      { lon: 124.78, lat: 9.02 },
      { lon: 125.42, lat: 9.78 },
      { lon: 126.12, lat: 9.36 },
      { lon: 126.42, lat: 8.65 },
      { lon: 126.58, lat: 7.62 },
      { lon: 126.32, lat: 6.55 },
      { lon: 126.05, lat: 6.95 },
      { lon: 125.62, lat: 7.22 },
      { lon: 125.42, lat: 6.62 },
      { lon: 125.28, lat: 6.08 },
      { lon: 124.88, lat: 5.78 },
      { lon: 124.38, lat: 6.18 },
      { lon: 124.08, lat: 6.82 },
      { lon: 123.58, lat: 7.42 },
      { lon: 123.12, lat: 7.22 },
      { lon: 122.55, lat: 7.08 },
    ],
  },
];

export const PH_CITY_COORDS: Record<string, GeoCoord> = {
  // Metro Manila
  'quezon city': { lon: 121.0437, lat: 14.676 },
  manila: { lon: 120.9842, lat: 14.5995 },
  makati: { lon: 121.0244, lat: 14.5547 },
  pasig: { lon: 121.0851, lat: 14.5764 },
  mandaluyong: { lon: 121.0359, lat: 14.5794 },
  taguig: { lon: 121.0509, lat: 14.5176 },
  paranaque: { lon: 121.0198, lat: 14.4793 },
  'las pinas': { lon: 120.9829, lat: 14.4445 },
  muntinlupa: { lon: 121.0415, lat: 14.4081 },
  marikina: { lon: 121.1029, lat: 14.6507 },
  pasay: { lon: 121.0014, lat: 14.5378 },
  caloocan: { lon: 120.983, lat: 14.6571 },
  valenzuela: { lon: 120.983, lat: 14.7011 },
  // Luzon
  imus: { lon: 120.9367, lat: 14.4297 },
  bacoor: { lon: 120.9462, lat: 14.4581 },
  dasmarinas: { lon: 120.9367, lat: 14.3294 },
  tanza: { lon: 120.854, lat: 14.3941 },
  'general trias': { lon: 120.8809, lat: 14.3863 },
  cavite: { lon: 120.9001, lat: 14.4829 },
  'santa rosa': { lon: 121.1114, lat: 14.3122 },
  calamba: { lon: 121.1653, lat: 14.2117 },
  laguna: { lon: 121.4113, lat: 14.2691 },
  malolos: { lon: 120.8114, lat: 14.8527 },
  'san jose del monte': { lon: 121.0453, lat: 14.8139 },
  bulacan: { lon: 120.9333, lat: 14.7942 },
  antipolo: { lon: 121.1762, lat: 14.5864 },
  taytay: { lon: 121.1325, lat: 14.5574 },
  rizal: { lon: 121.2134, lat: 14.6037 },
  'angeles city': { lon: 120.5887, lat: 15.145 },
  pampanga: { lon: 120.6901, lat: 15.0794 },
  lipa: { lon: 121.1627, lat: 13.9411 },
  'lipa city': { lon: 121.1627, lat: 13.9411 },
  batangas: { lon: 121.0583, lat: 13.7565 },
  'tarlac city': { lon: 120.596, lat: 15.4755 },
  tarlac: { lon: 120.596, lat: 15.4755 },
  // Visayas
  'cebu city': { lon: 123.8854, lat: 10.3157 },
  cebu: { lon: 123.8854, lat: 10.3157 },
  mandaue: { lon: 123.9422, lat: 10.3333 },
  'iloilo city': { lon: 122.5621, lat: 10.7202 },
  iloilo: { lon: 122.5621, lat: 10.7202 },
  bacolod: { lon: 122.9511, lat: 10.6765 },
  // Mindanao
  'davao city': { lon: 125.4553, lat: 7.1907 },
  davao: { lon: 125.4553, lat: 7.1907 },
  'cagayan de oro': { lon: 124.6319, lat: 8.4542 },
  zamboanga: { lon: 122.079, lat: 6.9214 },
  'general santos': { lon: 125.1716, lat: 6.1164 },
};

const REGION_FALLBACK_COORDS: Record<
  'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao',
  GeoCoord
> = {
  'Metro Manila': { lon: 121.0244, lat: 14.5995 },
  Luzon: { lon: 121.1, lat: 15.2 },
  Visayas: { lon: 123.8854, lat: 10.3157 },
  Mindanao: { lon: 125.4553, lat: 7.1907 },
};

export function resolveCityCoord(
  city: string,
  province: string,
  region?: 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao',
): GeoCoord {
  const cKey = city
    .trim()
    .toLowerCase()
    .replace(/ñ/g, 'n');
  if (PH_CITY_COORDS[cKey]) return PH_CITY_COORDS[cKey];
  const pKey = province
    .trim()
    .toLowerCase()
    .replace(/ñ/g, 'n');
  if (PH_CITY_COORDS[pKey]) return PH_CITY_COORDS[pKey];
  return REGION_FALLBACK_COORDS[region ?? 'Luzon'];
}

export function formatCoordLabel(coord: GeoCoord): string {
  const latStr = `${Math.abs(coord.lat).toFixed(2)}°${coord.lat >= 0 ? 'N' : 'S'}`;
  const lonStr = `${Math.abs(coord.lon).toFixed(2)}°${coord.lon >= 0 ? 'E' : 'W'}`;
  return `${latStr} · ${lonStr}`;
}

// Base equirectangular projection for the Philippines (lon 116.5..127.2, lat 5.2..19.1)
const LON_MIN = 116.5;
const LON_MAX = 127.2;
const LAT_MIN = 5.2;
const LAT_MAX = 19.1;

export function projectToMapBox(
  coord: GeoCoord,
  width = 480,
  height = 560,
): { x: number; y: number } {
  const lonSpan = LON_MAX - LON_MIN;
  const latSpan = LAT_MAX - LAT_MIN;
  const scale = Math.min((width * 0.84) / lonSpan, (height * 0.86) / latSpan);
  const mapWidth = lonSpan * scale;
  const mapHeight = latSpan * scale;
  const offsetX = (width - mapWidth) * 0.5;
  const offsetY = (height - mapHeight) * 0.5;

  return {
    x: offsetX + (coord.lon - LON_MIN) * scale,
    y: offsetY + (LAT_MAX - coord.lat) * scale,
  };
}
