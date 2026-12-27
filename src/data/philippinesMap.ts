export interface GeoCoord {
  lon: number;
  lat: number;
}

export interface IslandPolygon {
  name: string;
  region: 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao';
  points: GeoCoord[];
}

// Simplified, 100% original copyright-free geographic outlines (lon, lat)
// covering the major Philippine islands for crisp animated 720p map zooms.
export const PHILIPPINES_ISLANDS: IslandPolygon[] = [
  {
    name: 'Luzon',
    region: 'Luzon',
    points: [
      { lon: 120.7, lat: 18.55 },
      { lon: 121.6, lat: 18.5 },
      { lon: 122.2, lat: 18.25 },
      { lon: 122.5, lat: 17.2 },
      { lon: 122.4, lat: 16.4 },
      { lon: 121.6, lat: 15.6 },
      { lon: 122.3, lat: 14.3 },
      { lon: 123.5, lat: 13.85 },
      { lon: 124.15, lat: 13.1 },
      { lon: 123.85, lat: 12.55 },
      { lon: 123.0, lat: 13.1 },
      { lon: 122.25, lat: 13.3 },
      { lon: 121.45, lat: 13.7 },
      { lon: 120.6, lat: 13.85 },
      { lon: 120.95, lat: 14.55 },
      { lon: 120.6, lat: 14.85 },
      { lon: 120.1, lat: 14.8 },
      { lon: 119.85, lat: 15.85 },
      { lon: 120.3, lat: 16.65 },
      { lon: 120.4, lat: 17.65 },
    ],
  },
  {
    name: 'Mindoro',
    region: 'Luzon',
    points: [
      { lon: 120.4, lat: 13.45 },
      { lon: 121.05, lat: 13.4 },
      { lon: 121.55, lat: 12.95 },
      { lon: 121.35, lat: 12.25 },
      { lon: 120.75, lat: 12.45 },
    ],
  },
  {
    name: 'Palawan',
    region: 'Luzon',
    points: [
      { lon: 119.5, lat: 11.45 },
      { lon: 119.6, lat: 10.7 },
      { lon: 118.85, lat: 9.75 },
      { lon: 118.0, lat: 9.0 },
      { lon: 117.15, lat: 8.35 },
      { lon: 117.0, lat: 8.75 },
      { lon: 117.85, lat: 9.55 },
      { lon: 118.75, lat: 10.45 },
    ],
  },
  {
    name: 'Panay',
    region: 'Visayas',
    points: [
      { lon: 121.9, lat: 11.9 },
      { lon: 122.95, lat: 11.6 },
      { lon: 123.15, lat: 11.15 },
      { lon: 122.6, lat: 10.6 },
      { lon: 122.0, lat: 10.45 },
      { lon: 121.95, lat: 11.1 },
    ],
  },
  {
    name: 'Negros',
    region: 'Visayas',
    points: [
      { lon: 122.95, lat: 10.95 },
      { lon: 123.5, lat: 10.75 },
      { lon: 123.35, lat: 9.9 },
      { lon: 123.25, lat: 9.05 },
      { lon: 122.6, lat: 9.55 },
      { lon: 122.45, lat: 10.15 },
    ],
  },
  {
    name: 'Cebu',
    region: 'Visayas',
    points: [
      { lon: 123.95, lat: 11.3 },
      { lon: 124.08, lat: 10.9 },
      { lon: 124.0, lat: 10.35 },
      { lon: 123.62, lat: 9.8 },
      { lon: 123.33, lat: 9.42 },
      { lon: 123.38, lat: 9.95 },
      { lon: 123.75, lat: 10.6 },
    ],
  },
  {
    name: 'Bohol',
    region: 'Visayas',
    points: [
      { lon: 123.85, lat: 10.1 },
      { lon: 124.55, lat: 10.05 },
      { lon: 124.55, lat: 9.65 },
      { lon: 123.82, lat: 9.62 },
    ],
  },
  {
    name: 'Leyte',
    region: 'Visayas',
    points: [
      { lon: 124.3, lat: 11.55 },
      { lon: 125.05, lat: 11.2 },
      { lon: 125.18, lat: 10.35 },
      { lon: 124.85, lat: 10.1 },
      { lon: 124.75, lat: 10.75 },
      { lon: 124.4, lat: 11.1 },
    ],
  },
  {
    name: 'Samar',
    region: 'Visayas',
    points: [
      { lon: 124.4, lat: 12.6 },
      { lon: 125.5, lat: 12.45 },
      { lon: 125.75, lat: 11.2 },
      { lon: 125.15, lat: 11.3 },
      { lon: 124.75, lat: 12.0 },
    ],
  },
  {
    name: 'Mindanao',
    region: 'Mindanao',
    points: [
      { lon: 122.05, lat: 6.9 },
      { lon: 123.35, lat: 7.45 },
      { lon: 123.6, lat: 8.6 },
      { lon: 124.7, lat: 8.55 },
      { lon: 125.45, lat: 9.75 },
      { lon: 126.35, lat: 9.0 },
      { lon: 126.55, lat: 7.5 },
      { lon: 126.25, lat: 6.4 },
      { lon: 125.55, lat: 7.1 },
      { lon: 125.25, lat: 6.05 },
      { lon: 124.65, lat: 5.8 },
      { lon: 124.0, lat: 6.65 },
      { lon: 123.25, lat: 6.85 },
      { lon: 122.4, lat: 7.2 },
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
  const cKey = city.trim().toLowerCase();
  if (PH_CITY_COORDS[cKey]) return PH_CITY_COORDS[cKey];
  const pKey = province.trim().toLowerCase();
  if (PH_CITY_COORDS[pKey]) return PH_CITY_COORDS[pKey];
  return REGION_FALLBACK_COORDS[region ?? 'Luzon'];
}

export function formatCoordLabel(coord: GeoCoord): string {
  const latStr = `${Math.abs(coord.lat).toFixed(4)}° ${coord.lat >= 0 ? 'N' : 'S'}`;
  const lonStr = `${Math.abs(coord.lon).toFixed(4)}° ${coord.lon >= 0 ? 'E' : 'W'}`;
  return `${latStr}, ${lonStr}`;
}

// Base equirectangular projection for the Philippines (lon 116..128, lat 4.8..19.4)
const LON_MIN = 116;
const LON_MAX = 128;
const LAT_MIN = 4.8;
const LAT_MAX = 19.4;

export function projectToMapBox(
  coord: GeoCoord,
  width = 1280,
  height = 720,
): { x: number; y: number } {
  const lonSpan = LON_MAX - LON_MIN;
  const latSpan = LAT_MAX - LAT_MIN;
  const scale = Math.min((width * 0.62) / lonSpan, (height * 0.88) / latSpan);
  const mapWidth = lonSpan * scale;
  const mapHeight = latSpan * scale;
  const offsetX = (width - mapWidth) * 0.54;
  const offsetY = (height - mapHeight) * 0.5;

  return {
    x: offsetX + (coord.lon - LON_MIN) * scale,
    y: offsetY + (LAT_MAX - coord.lat) * scale,
  };
}
