import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import type { OccupancyStatus, PropertyListing, PropertySource } from './types.js';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const POLITE_DELAY_MS = 1400;
const IMAGE_OUTPUT_DIR = path.resolve(process.cwd(), 'public', 'images');
const RECEIPT_OUTPUT_DIR = path.resolve(process.cwd(), 'public', 'receipts');
const SATELLITE_OUTPUT_DIR = path.resolve(process.cwd(), 'public', 'satellite');

const MIN_REAL_PHOTO_BYTES = 8 * 1024;
const MAX_GALLERY_IMAGES = 4;
const MAX_DETAIL_VISITS_PER_BANK = 10;

const geocodeCache = new Map<string, { lat: number; lon: number } | null>();
let lastNominatimRequestAt = 0;

export interface BankScraperAdapter {
  source: Exclude<PropertySource, 'Pag-IBIG'>;
  baseUrl: string;
  listUrl: string;
  extractCards(page: Page): Promise<{
    cards: RawBankCard[];
    stats: { jsonld: number; css: number; fallback: number };
  }>;
}

interface RawBankCard {
  code: string;
  propertyType: string;
  address: string;
  city?: string;
  province?: string;
  lotAreaText?: string;
  floorAreaText?: string;
  priceText: string;
  statusText?: string;
  deadlineText?: string;
  imageUrl?: string;
  sourceUrl: string;
}

function hashId(source: PropertySource, code: string): string {
  return crypto
    .createHash('sha256')
    .update(`${source}:${code.trim().toUpperCase()}`)
    .digest('hex')
    .slice(0, 16);
}

function parseNumber(raw?: string): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^\d.]/g, '');
  if (!cleaned) return null;
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parseOccupancy(raw?: string): OccupancyStatus {
  const lower = (raw ?? '').toLowerCase();
  if (lower.includes('unoccupied') || lower.includes('vacant') || lower.includes('empty')) {
    return 'Unoccupied';
  }
  if (lower.includes('occupied') || lower.includes('with occupants')) {
    return 'Occupied';
  }
  return 'Unknown';
}

function inferRegion(
  text: string,
): 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao' {
  const lower = text.toLowerCase();
  if (/(manila|quezon city|makati|taguig|pasig|mandaluyong|pasay|paranaque|para\u00f1aque|las pinas|las pi\u00f1as|muntinlupa|caloocan|marikina|san juan|valenzuela|navotas|malabon|pateros|bgc|ncr)/.test(lower)) {
    return 'Metro Manila';
  }
  if (/(cebu|iloilo|bacolod|negros|bohol|leyte|lapu-lapu|mandaue|talisay|capiz|aklan|antique|samar|dumaguete)/.test(lower)) {
    return 'Visayas';
  }
  if (/(davao|cagayan de oro|zamboanga|general santos|misamis|butuan|surigao|cotabato|bukidnon|tagum|iligan)/.test(lower)) {
    return 'Mindanao';
  }
  return 'Luzon';
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function looksLikeBadImageUrl(rawUrl: string): boolean {
  const lower = rawUrl.toLowerCase();
  return (
    lower.startsWith('data:') ||
    /(logo|icon|favicon|sprite|placeholder|no[-_]?image|default[-_]?thumb|avatar|banner[-_]?ad|loading|spinner|blank\.gif|spacer|badge|watermark|1x1)/.test(
      lower,
    ) ||
    /\.svg(\?|$)/i.test(lower)
  );
}

function resolveAbsoluteUrl(rawUrl: string | undefined, baseUrl: string): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('data:')) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  try {
    return new URL(trimmed, baseUrl).toString();
  } catch {
    return '';
  }
}

async function downloadSingleImage(
  imageUrl: string | undefined,
  fileStem: string,
  refererUrl?: string,
): Promise<string> {
  const absUrl = resolveAbsoluteUrl(imageUrl, refererUrl || '');
  if (!absUrl || looksLikeBadImageUrl(absUrl)) {
    return '';
  }

  try {
    await fs.mkdir(IMAGE_OUTPUT_DIR, { recursive: true });
    const parsedUrl = new URL(absUrl);
    const extMatch = parsedUrl.pathname.match(/\.(jpg|jpeg|png|webp)$/i);
    const ext = extMatch ? extMatch[0].toLowerCase() : '.jpg';
    const fileName = `${fileStem}${ext}`;
    const targetPath = path.resolve(IMAGE_OUTPUT_DIR, fileName);

    if (!targetPath.startsWith(IMAGE_OUTPUT_DIR + path.sep)) {
      return '';
    }

    const headers: Record<string, string> = {
      'User-Agent': USER_AGENT,
      Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
    };
    if (refererUrl && /^https?:\/\//i.test(refererUrl)) {
      headers.Referer = refererUrl;
    }

    const res = await fetch(absUrl, {
      headers,
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return '';

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.startsWith('image/') || contentType.includes('svg')) return '';

    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.byteLength < MIN_REAL_PHOTO_BYTES || buffer.byteLength > 8 * 1024 * 1024) {
      return '';
    }

    await fs.writeFile(targetPath, buffer);
    return `/images/${fileName}`;
  } catch {
    return '';
  }
}

async function downloadPropertyGallery(
  candidateUrls: string[],
  listingId: string,
  refererUrl?: string,
): Promise<string[]> {
  const uniqueUrls: string[] = [];
  const seen = new Set<string>();
  for (const url of candidateUrls) {
    const clean = resolveAbsoluteUrl(url, refererUrl || '');
    if (!clean || seen.has(clean) || looksLikeBadImageUrl(clean)) continue;
    seen.add(clean);
    uniqueUrls.push(clean);
  }

  const saved: string[] = [];
  for (const url of uniqueUrls) {
    if (saved.length >= MAX_GALLERY_IMAGES) break;
    const rel = await downloadSingleImage(url, `${listingId}-${saved.length}`, refererUrl);
    if (rel) saved.push(rel);
  }
  return saved;
}

async function extractDetailGalleryUrls(page: Page): Promise<string[]> {
  try {
    return await page.$$eval('img, meta[property="og:image"]', (nodes) => {
      const urls: string[] = [];
      for (const el of nodes) {
        if (el.tagName.toLowerCase() === 'meta') {
          const content = el.getAttribute('content') || '';
          if (content && /^https?:\/\//i.test(content)) urls.push(content);
          continue;
        }
        const img = el as HTMLImageElement;
        const rect = img.getBoundingClientRect();
        const w = img.naturalWidth || rect.width || 0;
        const h = img.naturalHeight || rect.height || 0;
        if (w < 240 && h < 170) continue;
        if (w > 0 && h > 0 && w / h > 4.2) continue;
        const srcset = img.getAttribute('srcset') || img.getAttribute('data-srcset') || '';
        const firstSrcSet = srcset ? srcset.split(',')[0]?.trim().split(/\s+/)[0] : '';
        const src =
          img.currentSrc ||
          img.getAttribute('data-src') ||
          img.getAttribute('data-lazy-src') ||
          img.getAttribute('data-original') ||
          firstSrcSet ||
          img.src ||
          '';
        if (src) {
          try {
            urls.push(new URL(src, window.location.href).toString());
          } catch {
            // ignore
          }
        }
      }
      return urls.slice(0, 14);
    });
  } catch {
    return [];
  }
}

async function captureSourceReceipt(
  page: Page,
  listingId: string,
): Promise<string> {
  try {
    await fs.mkdir(RECEIPT_OUTPUT_DIR, { recursive: true });
    const fileName = `${listingId}.png`;
    const targetPath = path.resolve(RECEIPT_OUTPUT_DIR, fileName);
    if (!targetPath.startsWith(RECEIPT_OUTPUT_DIR + path.sep)) return '';

    const selectorCandidates = [
      '.property-details',
      '.listing-detail',
      '.property-summary',
      'main article',
      'main',
    ];

    for (const sel of selectorCandidates) {
      const locator = page.locator(sel).first();
      const count = await locator.count().catch(() => 0);
      if (count > 0) {
        const box = await locator.boundingBox().catch(() => null);
        if (box && box.width >= 300 && box.height >= 160) {
          await page.screenshot({
            path: targetPath,
            clip: {
              x: Math.max(0, box.x),
              y: Math.max(0, box.y),
              width: Math.min(1280, box.width),
              height: Math.min(820, box.height),
            },
            timeout: 12000,
          });
          return `/receipts/${fileName}`;
        }
      }
    }

    await page.screenshot({
      path: targetPath,
      clip: { x: 0, y: 0, width: 1280, height: 760 },
      timeout: 12000,
    });
    return `/receipts/${fileName}`;
  } catch {
    return '';
  }
}

function latLonToTile(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = 2 ** zoom;
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n,
  );
  return { x, y };
}

/**
 * Polite geocoding via OpenStreetMap Nominatim + static aerial tile from
 * Esri World Imagery (no Google Earth scraping, proper attribution kept on screen).
 */
export async function fetchEsriSatelliteTile(
  city: string,
  province: string,
  listingId: string,
): Promise<{ path: string; lat: number; lon: number; approx: boolean } | null> {
  const query = `${city}, ${province}, Philippines`.trim();
  const cacheKey = query.toLowerCase();

  try {
    let coord = geocodeCache.get(cacheKey);
    if (coord === undefined) {
      const waitMs = Math.max(0, 1150 - (Date.now() - lastNominatimRequestAt));
      if (waitMs > 0) await sleep(waitMs);
      lastNominatimRequestAt = Date.now();

      const geoUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ph&q=${encodeURIComponent(query)}`;
      const geoRes = await fetch(geoUrl, {
        headers: {
          'User-Agent': 'PrimeAssetRealtyPH/1.0 (https://www.youtube.com/@PrimeAssetRealtyPH)',
          'Accept-Language': 'en',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (!geoRes.ok) {
        geocodeCache.set(cacheKey, null);
        return null;
      }
      const rows = (await geoRes.json()) as Array<{ lat?: string; lon?: string }>;
      const first = rows?.[0];
      const lat = first?.lat ? Number.parseFloat(first.lat) : NaN;
      const lon = first?.lon ? Number.parseFloat(first.lon) : NaN;
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        geocodeCache.set(cacheKey, null);
        return null;
      }
      coord = { lat, lon };
      geocodeCache.set(cacheKey, coord);
    }

    if (!coord) return null;

    const zoom = 14;
    const { x, y } = latLonToTile(coord.lat, coord.lon, zoom);
    const tileUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${y}/${x}`;

    await fs.mkdir(SATELLITE_OUTPUT_DIR, { recursive: true });
    const fileName = `${listingId}.jpg`;
    const targetPath = path.resolve(SATELLITE_OUTPUT_DIR, fileName);
    if (!targetPath.startsWith(SATELLITE_OUTPUT_DIR + path.sep)) return null;

    const tileRes = await fetch(tileUrl, {
      headers: { 'User-Agent': 'PrimeAssetRealtyPH/1.0' },
      signal: AbortSignal.timeout(12000),
    });
    if (!tileRes.ok) return null;

    const buffer = Buffer.from(await tileRes.arrayBuffer());
    if (buffer.byteLength < 2048) return null;

    await fs.writeFile(targetPath, buffer);
    return {
      path: `/satellite/${fileName}`,
      lat: Number(coord.lat.toFixed(5)),
      lon: Number(coord.lon.toFixed(5)),
      approx: true,
    };
  } catch {
    return null;
  }
}

/**
 * Extracts structured listings from Schema.org JSON-LD blocks (ItemList,
 * RealEstateListing, Offer, Product) — immune to CSS class renames.
 */
async function extractJsonLdCards(
  page: Page,
  prefix: string,
  defaultType: string,
): Promise<RawBankCard[]> {
  try {
    return await page.evaluate(
      (cfg) => {
        const out: Array<{
          code: string;
          propertyType: string;
          address: string;
          city?: string;
          province?: string;
          priceText: string;
          imageUrl?: string;
          sourceUrl: string;
        }> = [];
        const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));

        const visit = (node: unknown) => {
          if (!node) return;
          if (Array.isArray(node)) {
            node.forEach(visit);
            return;
          }
          if (typeof node !== 'object') return;
          const obj = node as Record<string, unknown>;
          if (Array.isArray(obj['@graph'])) visit(obj['@graph']);
          if (Array.isArray(obj.itemListElement)) visit(obj.itemListElement);

          const candidate =
            obj.item && typeof obj.item === 'object'
              ? (obj.item as Record<string, unknown>)
              : obj;
          const offers =
            candidate.offers && typeof candidate.offers === 'object'
              ? (candidate.offers as Record<string, unknown>)
              : candidate;
          const rawPrice =
            offers.price ?? offers.lowPrice ?? candidate.price ?? '';
          const priceStr = String(rawPrice ?? '').trim();
          const hasValidPrice = /\d{5,}/.test(priceStr.replace(/[^\d]/g, ''));

          const rawImg = candidate.image ?? obj.image;
          const imageUrl = Array.isArray(rawImg)
            ? String(rawImg[0] ?? '')
            : typeof rawImg === 'object' && rawImg !== null && 'url' in rawImg
              ? String((rawImg as Record<string, unknown>).url ?? '')
              : typeof rawImg === 'string'
                ? rawImg
                : undefined;

          const addrObj =
            candidate.address && typeof candidate.address === 'object'
              ? (candidate.address as Record<string, unknown>)
              : null;
          const city = addrObj ? String(addrObj.addressLocality ?? '').trim() : '';
          const province = addrObj ? String(addrObj.addressRegion ?? '').trim() : '';
          const street = addrObj ? String(addrObj.streetAddress ?? '').trim() : '';
          const name = String(candidate.name ?? obj.name ?? '').replace(/\s+/g, ' ').trim();
          const url = String(candidate.url ?? obj.url ?? window.location.href).trim();

          if (hasValidPrice && (name || street || city) && imageUrl) {
            const fullAddr = [street, city, province].filter(Boolean).join(', ') || name;
            out.push({
              code: `${cfg.prefix}-LD-${out.length + 1}`,
              propertyType: /condo/i.test(name)
                ? 'Condominium'
                : /townhouse/i.test(name)
                  ? 'Townhouse'
                  : /lot only|vacant lot/i.test(name)
                    ? 'Residential Lot'
                    : cfg.defaultType,
              address: fullAddr,
              city: city || undefined,
              province: province || undefined,
              priceText: priceStr,
              imageUrl,
              sourceUrl: url,
            });
          }
        };

        for (const s of scripts) {
          try {
            const parsed = JSON.parse(s.textContent || 'null');
            visit(parsed);
          } catch {
            // malformed JSON-LD block
          }
        }

        return out;
      },
      { prefix, defaultType },
    );
  } catch {
    return [];
  }
}

/**
 * Class-independent fallback: walks visible repeating containers that hold
 * BOTH a real photo <img> AND a Philippine Peso price (₱ / PHP).
 */
async function extractFallbackPriceImageCards(
  page: Page,
  prefix: string,
  defaultType: string,
): Promise<RawBankCard[]> {
  try {
    return await page.evaluate(
      (cfg) => {
        const results: Array<{
          code: string;
          propertyType: string;
          address: string;
          lotAreaText?: string;
          floorAreaText?: string;
          priceText: string;
          statusText?: string;
          imageUrl?: string;
          sourceUrl: string;
        }> = [];
        const seenLinks = new Set<string>();
        const candidates = Array.from(
          document.querySelectorAll('article, li, [class*="card"], [class*="listing"], [class*="property"], [class*="item"], a'),
        );

        for (const node of candidates) {
          if (results.length >= 45) break;
          const el = node as HTMLElement;
          const txt = (el.innerText || '').replace(/\s+/g, ' ').trim();
          if (txt.length < 25 || txt.length > 900) continue;

          const priceMatch = txt.match(/(?:₱|PHP|Php|P)\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{6,})(?:\.[0-9]{1,2})?/);
          if (!priceMatch) continue;

          const img = el.querySelector('img') as HTMLImageElement | null;
          if (!img) continue;
          const srcset = img.getAttribute('srcset') || img.getAttribute('data-srcset') || '';
          const firstSrcSet = srcset ? srcset.split(',')[0]?.trim().split(/\s+/)[0] : '';
          const rawImg =
            img.getAttribute('data-src') ||
            img.getAttribute('data-lazy-src') ||
            img.getAttribute('data-original') ||
            firstSrcSet ||
            img.currentSrc ||
            img.src ||
            '';
          if (!rawImg || rawImg.startsWith('data:') || /\.svg(\?|$)/i.test(rawImg)) continue;

          const linkEl =
            el.tagName.toLowerCase() === 'a'
              ? (el as HTMLAnchorElement)
              : (el.querySelector('a[href]') as HTMLAnchorElement | null);
          const href = linkEl?.href || '';
          const dedupeKey = href || `${rawImg}-${priceMatch[1]}`;
          if (seenLinks.has(dedupeKey)) continue;
          seenLinks.add(dedupeKey);

          let absImg = rawImg;
          try {
            absImg = new URL(rawImg, window.location.href).toString();
          } catch {
            continue;
          }

          const lotMatch = txt.match(/(\d+(?:\.\d+)?)\s*(?:sqm|m²|sq\.?\s*m)/i);
          const heading =
            el.querySelector('h1, h2, h3, h4, [class*="title"], [class*="address"], [class*="location"]')?.textContent?.replace(/\s+/g, ' ').trim() ||
            txt.slice(0, 110);
          const isUnocc = /\b(unoccupied|vacant)\b/i.test(txt);
          const isOcc = /\boccupied\b/i.test(txt);

          results.push({
            code: `${cfg.prefix}-FB-${results.length + 1}`,
            propertyType: /condo/i.test(txt)
              ? 'Condominium'
              : /townhouse/i.test(txt)
                ? 'Townhouse'
                : /lot only|vacant lot/i.test(txt)
                  ? 'Residential Lot'
                  : cfg.defaultType,
            address: heading,
            lotAreaText: lotMatch ? lotMatch[1] : undefined,
            priceText: priceMatch[1],
            statusText: isOcc ? 'Occupied' : isUnocc ? 'Unoccupied' : '',
            imageUrl: absImg,
            sourceUrl: href || window.location.href,
          });
        }

        return results;
      },
      { prefix, defaultType },
    );
  } catch {
    return [];
  }
}

function createGenericBankAdapter(opts: {
  source: Exclude<PropertySource, 'Pag-IBIG'>;
  baseUrl: string;
  listUrl: string;
  prefix: string;
  cardSelector: string;
  defaultType?: string;
}): BankScraperAdapter {
  return {
    source: opts.source,
    baseUrl: opts.baseUrl,
    listUrl: opts.listUrl,
    async extractCards(page: Page) {
      const jsonldCards = await extractJsonLdCards(
        page,
        opts.prefix,
        opts.defaultType ?? 'House & Lot',
      );

      const cssCards = await page.$$eval(
        opts.cardSelector,
        (nodes, cfg) =>
          nodes.map((node, index) => {
            const text = (sel: string) =>
              node.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
            const link = node.querySelector('a') as HTMLAnchorElement | null;
            const img = node.querySelector('img') as HTMLImageElement | null;
            const srcset = img?.getAttribute('srcset') || img?.getAttribute('data-srcset') || '';
            const firstSrcSet = srcset ? srcset.split(',')[0]?.trim().split(/\s+/)[0] : '';
            const rawImg =
              img?.getAttribute('data-src') ||
              img?.getAttribute('data-lazy-src') ||
              img?.getAttribute('data-original') ||
              firstSrcSet ||
              img?.currentSrc ||
              img?.src ||
              undefined;

            return {
              code:
                node.getAttribute('data-property-id') ||
                node.getAttribute('data-id') ||
                node.getAttribute('data-code') ||
                text('.property-code, .ref-no, .listing-code, .bm-code, .code') ||
                `${cfg.prefix}-${index + 1}`,
              propertyType:
                text('.property-type, .category, .type, .badge, .classification') ||
                cfg.defaultType,
              address:
                text('.property-address, .address, .location, .card-title, h3, h2') ||
                'Philippines',
              lotAreaText: text('.lot-area, .lot-size, [data-field="lot"]'),
              floorAreaText: text('.floor-area, .floor-size, [data-field="floor"]'),
              priceText: text(
                '.property-price, .price, .asking-price, .minimum-bid, .bm-price, [data-field="price"], .ListingCell-KeyInfo-price',
              ),
              statusText: text('.status, .occupancy, .occupancy-status, .remarks, .status-tag'),
              deadlineText: text('.deadline, .bid-date, .offer-deadline'),
              imageUrl: rawImg,
              sourceUrl: link?.href || window.location.href,
            };
          }),
        { prefix: opts.prefix, defaultType: opts.defaultType ?? 'House & Lot' },
      );

      const validCss = cssCards.filter((c) => /\d{5,}/.test((c.priceText || '').replace(/[^\d]/g, '')));
      const fallbackCards =
        jsonldCards.length < 3 && validCss.length < 3
          ? await extractFallbackPriceImageCards(
              page,
              opts.prefix,
              opts.defaultType ?? 'House & Lot',
            )
          : [];

      const merged = [...jsonldCards, ...validCss, ...fallbackCards];
      const deduped: RawBankCard[] = [];
      const seen = new Set<string>();
      for (const c of merged) {
        const key = `${c.sourceUrl}|${c.priceText}`;
        if (seen.has(key)) continue;
        seen.add(key);
        deduped.push(c);
      }

      return {
        cards: deduped,
        stats: {
          jsonld: jsonldCards.length,
          css: validCss.length,
          fallback: fallbackCards.length,
        },
      };
    },
  };
}

// Photo-rich Philippine foreclosure marketplaces (always include real house photos!)
export const lamudiAdapter = createGenericBankAdapter({
  source: 'Lamudi',
  baseUrl: 'https://www.lamudi.com.ph',
  listUrl: 'https://www.lamudi.com.ph/foreclosed-house-and-lot-for-sale-in-the-philippines/',
  prefix: 'LMD',
  cardSelector: '.ListingCell-row, .ListingCell-AllInfo, [data-test="listing-card"], article',
  defaultType: 'House & Lot',
});

export const oneProperteeAdapter = createGenericBankAdapter({
  source: 'OnePropertee',
  baseUrl: 'https://onepropertee.com',
  listUrl: 'https://onepropertee.com/ph/foreclosed-properties-for-sale-philippines',
  prefix: 'OP',
  cardSelector: '[class*="listing-card"], [class*="property-card"], article',
  defaultType: 'House & Lot',
});

export const foreclosurePhAdapter = createGenericBankAdapter({
  source: 'ForeclosurePH',
  baseUrl: 'https://www.foreclosurephilippines.com',
  listUrl: 'https://www.foreclosurephilippines.com/classifieds',
  prefix: 'FPH',
  cardSelector: '.listing-item, .classified-item, .property-card, article',
  defaultType: 'House & Lot',
});

// Direct Philippine Bank Acquired Asset Portals
export const bdoAdapter = createGenericBankAdapter({
  source: 'BDO',
  baseUrl: 'https://www.bdo.com.ph',
  listUrl: 'https://www.bdo.com.ph/personal/assets-for-sale/real-estate',
  prefix: 'BDO',
  cardSelector: '.property-card, .listing-card, article[data-property-id], .search-result-item, .views-row',
  defaultType: 'House & Lot',
});

export const bpiBuenaManoAdapter = createGenericBankAdapter({
  source: 'BPI',
  baseUrl: 'https://www.buenamano.ph',
  listUrl: 'https://www.buenamano.ph/properties',
  prefix: 'BPI',
  cardSelector: '.property-item, .card-property, .bm-property-card, .property-card, article',
  defaultType: 'Residential Lot / House',
});

export const securityBankAdapter = createGenericBankAdapter({
  source: 'SecurityBank',
  baseUrl: 'https://www.securitybank.com',
  listUrl: 'https://www.securitybank.com/personal/loans/repossessed-assets/',
  prefix: 'SBC',
  cardSelector: '.foreclosed-item, .property-listing, article.property, .property-card, .card',
  defaultType: 'Condominium',
});

export const psbankAdapter = createGenericBankAdapter({
  source: 'PSBank',
  baseUrl: 'https://www.psbank.com.ph',
  listUrl: 'https://www.psbank.com.ph/properties-for-sale/',
  prefix: 'PSB',
  cardSelector: '.property-card, .property-item, .listing-card, article.property, .card',
  defaultType: 'House & Lot',
});

export const chinaBankAdapter = createGenericBankAdapter({
  source: 'ChinaBank',
  baseUrl: 'https://www.chinabank.ph',
  listUrl: 'https://www.chinabank.ph/properties-for-sale',
  prefix: 'CBC',
  cardSelector: '.property-card, .property-item, .listing-card, article.property, .card',
  defaultType: 'House & Lot',
});

export const rcbcAdapter = createGenericBankAdapter({
  source: 'RCBC',
  baseUrl: 'https://www.rcbc.com',
  listUrl: 'https://www.rcbc.com/properties-for-sale',
  prefix: 'RCBC',
  cardSelector: '.property-card, .listing-item, .card-property, article.property',
  defaultType: 'House & Lot',
});

export const metrobankAdapter = createGenericBankAdapter({
  source: 'Metrobank',
  baseUrl: 'https://www.metrobank.com.ph',
  listUrl: 'https://www.metrobank.com.ph/articles/acquired-assets',
  prefix: 'MBTC',
  cardSelector: '.property-card, .asset-card, .listing-card, article',
  defaultType: 'House & Lot',
});

export const unionBankAdapter = createGenericBankAdapter({
  source: 'UnionBank',
  baseUrl: 'https://www.unionbankph.com',
  listUrl: 'https://www.unionbankph.com/foreclosed-properties',
  prefix: 'UBP',
  cardSelector: '.property-card, .foreclosed-card, .listing-card, article.property',
  defaultType: 'House & Lot',
});

export const pnbAdapter = createGenericBankAdapter({
  source: 'PNB',
  baseUrl: 'https://www.pnb.com.ph',
  listUrl: 'https://www.pnb.com.ph/index.php/acquired-assets',
  prefix: 'PNB',
  cardSelector: '.property-card, .asset-item, .listing-card, tr.property-row',
  defaultType: 'Residential Lot / House',
});

export const eastWestAdapter = createGenericBankAdapter({
  source: 'EastWest',
  baseUrl: 'https://www.eastwestbanker.com',
  listUrl: 'https://www.eastwestbanker.com/properties-for-sale',
  prefix: 'EWB',
  cardSelector: '.property-card, .listing-card, .card-property, article.property',
  defaultType: 'House & Lot',
});

export const BANK_ADAPTERS: BankScraperAdapter[] = [
  lamudiAdapter,
  oneProperteeAdapter,
  foreclosurePhAdapter,
  bdoAdapter,
  bpiBuenaManoAdapter,
  psbankAdapter,
  unionBankAdapter,
  securityBankAdapter,
  chinaBankAdapter,
  rcbcAdapter,
  metrobankAdapter,
  pnbAdapter,
  eastWestAdapter,
];

async function runAdapter(
  browser: Browser,
  adapter: BankScraperAdapter,
  maxPerBank: number,
): Promise<PropertyListing[]> {
  const context = await browser.newContext({
    userAgent: USER_AGENT,
    extraHTTPHeaders: {
      'Accept-Language': 'en-PH,en-US;q=0.9,en;q=0.8',
    },
    viewport: { width: 1440, height: 900 },
  });
  // Fix esbuild/tsx keepNames helper (__name is not defined inside Chromium evaluate context)
  await context.addInitScript('window.__name = (fn) => fn; globalThis.__name = (fn) => fn;');
  const page = await context.newPage();
  const normalized: PropertyListing[] = [];
  let detailVisits = 0;

  try {
    const resp = await page.goto(adapter.listUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 35000,
    });
    const status = resp?.status() ?? 0;
    // Wait briefly for JS hydration and scroll gently to trigger lazy-loaded house images.
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    await page.evaluate('window.scrollBy(0, 900)').catch(() => {});
    await sleep(POLITE_DELAY_MS);
    await page.evaluate('window.scrollBy(0, 900)').catch(() => {});
    await sleep(700);

    const { cards, stats } = await adapter.extractCards(page);
    if (cards.length === 0) {
      const diag = await page
        .evaluate('({ title: document.title, imgs: document.images.length, links: document.links.length })')
        .catch(() => ({ title: '?', imgs: 0, links: 0 }));
      console.log(
        `[Banks] ${adapter.source}: status=${status} jsonld=${stats.jsonld} css=${stats.css} fallback=${stats.fallback} parsed=0 photos=0 (title=${JSON.stringify((diag as { title: string }).title)}, imgs=${(diag as { imgs: number }).imgs}, links=${(diag as { links: number }).links})`,
      );
      return normalized;
    }
    const rawCards = cards.slice(0, maxPerBank);

    for (const card of rawCards) {
      const minimumBidPrice = parseNumber(card.priceText);
      if (!minimumBidPrice || minimumBidPrice < 100000) continue;

      const id = hashId(adapter.source, `${card.code}:${card.sourceUrl}`);
      const parts = card.address.split(',').map((s) => s.trim()).filter(Boolean);
      const province =
        card.province || (parts.length >= 1 ? parts[parts.length - 1] : 'Metro Manila');
      const city =
        card.city || (parts.length >= 2 ? parts[parts.length - 2] : province);

      const candidateImages: string[] = [];
      if (card.imageUrl) candidateImages.push(card.imageUrl);

      let receiptImagePath = '';
      const hasDistinctDetailUrl =
        Boolean(card.sourceUrl) &&
        /^https?:\/\//i.test(card.sourceUrl) &&
        card.sourceUrl.replace(/\/+$/, '') !== adapter.listUrl.replace(/\/+$/, '');

      if (hasDistinctDetailUrl && detailVisits < MAX_DETAIL_VISITS_PER_BANK) {
        detailVisits += 1;
        const detailPage = await context.newPage();
        try {
          await detailPage.goto(card.sourceUrl, {
            waitUntil: 'domcontentloaded',
            timeout: 22000,
          });
          await sleep(1000);
          const detailImgs = await extractDetailGalleryUrls(detailPage);
          candidateImages.push(...detailImgs);
          receiptImagePath = await captureSourceReceipt(detailPage, id);
        } catch {
          // Non-fatal: continue with thumbnail if detail page blocks/times out.
        } finally {
          await detailPage.close().catch(() => {});
        }
      }

      const galleryImages = await downloadPropertyGallery(
        candidateImages,
        id,
        card.sourceUrl || adapter.baseUrl,
      );
      const primaryImage = galleryImages[0] ?? '';

      let satelliteImagePath: string | undefined;
      let satelliteCoords: PropertyListing['satelliteCoords'];
      if (galleryImages.length > 0 && normalized.length < 12) {
        const sat = await fetchEsriSatelliteTile(city, province, id);
        if (sat) {
          satelliteImagePath = sat.path;
          satelliteCoords = { lat: sat.lat, lon: sat.lon, approx: sat.approx };
        }
      }

      normalized.push({
        id,
        source: adapter.source,
        propertyCode: card.code,
        propertyType: card.propertyType,
        location: {
          city,
          province,
          region: inferRegion(card.address),
          fullAddress: card.address,
        },
        lotAreaSqm: parseNumber(card.lotAreaText),
        floorAreaSqm: parseNumber(card.floorAreaText),
        minimumBidPrice,
        occupancyStatus: parseOccupancy(card.statusText),
        biddingDeadline: card.deadlineText || null,
        imageUrl: primaryImage,
        galleryImages,
        receiptImagePath: receiptImagePath || undefined,
        satelliteImagePath,
        satelliteCoords,
        hasRealPhoto: galleryImages.length > 0,
        sourceUrl: card.sourceUrl || adapter.baseUrl,
        scrapedAt: new Date().toISOString(),
      });

      await sleep(250);
    }

    const photoCount = normalized.filter((x) => x.hasRealPhoto).length;
    console.log(
      `[Banks] ${adapter.source}: status=${status} jsonld=${stats.jsonld} css=${stats.css} fallback=${stats.fallback} parsed=${normalized.length} photos=${photoCount}`,
    );
  } catch (err) {
    console.warn(`[${adapter.source}] Scraper failed cleanly:`, err);
  } finally {
    await context.close();
  }

  return normalized;
}

export async function scrapeBanks(
  maxPerBank = 25,
): Promise<PropertyListing[]> {
  const browser = await chromium.launch({ headless: true });
  const allListings: PropertyListing[] = [];

  try {
    for (const adapter of BANK_ADAPTERS) {
      const bankListings = await runAdapter(browser, adapter, maxPerBank);
      allListings.push(...bankListings);
      await sleep(POLITE_DELAY_MS);
    }
    const totalPhotos = allListings.filter((x) => x.hasRealPhoto).length;
    console.log(
      `[Banks] TOTAL: ${allListings.length} listings across ${BANK_ADAPTERS.length} sources (${totalPhotos} with downloaded real house photos).`,
    );
  } finally {
    await browser.close();
  }

  return allListings;
}
