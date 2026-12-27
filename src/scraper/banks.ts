import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import type { OccupancyStatus, PropertyListing, PropertySource } from './types.js';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const POLITE_DELAY_MS = 1500;
const IMAGE_OUTPUT_DIR = path.resolve(process.cwd(), 'public', 'images');

export interface BankScraperAdapter {
  source: Exclude<PropertySource, 'Pag-IBIG'>;
  baseUrl: string;
  listUrl: string;
  extractCards(page: Page): Promise<RawBankCard[]>;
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
  if (/(manila|quezon city|makati|taguig|pasig|mandaluyong|pasay|paranaque|las pinas|muntinlupa|caloocan|marikina|san juan|valenzuela)/.test(lower)) {
    return 'Metro Manila';
  }
  if (/(cebu|iloilo|bacolod|negros|bohol|leyte|lapu-lapu|mandaue)/.test(lower)) {
    return 'Visayas';
  }
  if (/(davao|cagayan de oro|zamboanga|general santos|misamis|butuan)/.test(lower)) {
    return 'Mindanao';
  }
  return 'Luzon';
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function downloadPropertyImage(
  imageUrl: string | undefined,
  listingId: string,
): Promise<string> {
  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) {
    return '';
  }

  try {
    await fs.mkdir(IMAGE_OUTPUT_DIR, { recursive: true });
    const parsedUrl = new URL(imageUrl);
    const extMatch = parsedUrl.pathname.match(/\.(jpg|jpeg|png|webp)$/i);
    const ext = extMatch ? extMatch[0].toLowerCase() : '.jpg';
    const fileName = `${listingId}${ext}`;
    const targetPath = path.resolve(IMAGE_OUTPUT_DIR, fileName);

    if (!targetPath.startsWith(IMAGE_OUTPUT_DIR + path.sep)) {
      return '';
    }

    const res = await fetch(imageUrl, {
      headers: { 'User-Agent': USER_AGENT },
    });
    if (!res.ok) return '';

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.startsWith('image/')) return '';

    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.byteLength < 1024 || buffer.byteLength > 8 * 1024 * 1024) {
      return '';
    }

    await fs.writeFile(targetPath, buffer);
    return `/images/${fileName}`;
  } catch {
    return '';
  }
}

export const bdoAdapter: BankScraperAdapter = {
  source: 'BDO',
  baseUrl: 'https://www.bdo.com.ph',
  listUrl: 'https://www.bdo.com.ph/properties-for-sale',
  async extractCards(page: Page): Promise<RawBankCard[]> {
    return page.$$eval(
      '.property-card, .listing-card, article[data-property-id]',
      (nodes) =>
        nodes.map((node, index) => {
          const text = (sel: string) =>
            node.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
          const link = node.querySelector('a') as HTMLAnchorElement | null;
          const img = node.querySelector('img') as HTMLImageElement | null;

          return {
            code:
              node.getAttribute('data-property-id') ||
              text('.property-code, .ref-no') ||
              `BDO-${index + 1}`,
            propertyType:
              text('.property-type, .category, .badge') || 'House & Lot',
            address:
              text('.property-address, .location, h3, h2') || 'Metro Manila',
            lotAreaText: text('.lot-area, [data-field="lot"]'),
            floorAreaText: text('.floor-area, [data-field="floor"]'),
            priceText: text('.property-price, .price, [data-field="price"]'),
            statusText: text('.status, .occupancy'),
            deadlineText: text('.deadline, .bid-date'),
            imageUrl: img?.src || img?.getAttribute('data-src') || undefined,
            sourceUrl: link?.href || window.location.href,
          };
        }),
    );
  },
};

export const bpiBuenaManoAdapter: BankScraperAdapter = {
  source: 'BPI',
  baseUrl: 'https://www.buenamano.ph',
  listUrl: 'https://www.buenamano.ph/properties',
  async extractCards(page: Page): Promise<RawBankCard[]> {
    return page.$$eval(
      '.property-item, .card-property, .bm-property-card',
      (nodes) =>
        nodes.map((node, index) => {
          const text = (sel: string) =>
            node.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
          const link = node.querySelector('a') as HTMLAnchorElement | null;
          const img = node.querySelector('img') as HTMLImageElement | null;

          return {
            code:
              node.getAttribute('data-id') ||
              text('.bm-code, .property-ref') ||
              `BPI-${index + 1}`,
            propertyType: text('.property-type, .type') || 'Residential Lot / House',
            address: text('.address, .location, .card-title') || 'Luzon',
            lotAreaText: text('.lot-size, .lot-area'),
            floorAreaText: text('.floor-size, .floor-area'),
            priceText: text('.price, .asking-price, .bm-price'),
            statusText: text('.classification, .occupancy, .status-tag'),
            deadlineText: text('.offer-deadline, .deadline'),
            imageUrl: img?.src || img?.getAttribute('data-lazy-src') || undefined,
            sourceUrl: link?.href || window.location.href,
          };
        }),
    );
  },
};

export const securityBankAdapter: BankScraperAdapter = {
  source: 'SecurityBank',
  baseUrl: 'https://www.securitybank.com',
  listUrl: 'https://www.securitybank.com/foreclosed-properties/',
  async extractCards(page: Page): Promise<RawBankCard[]> {
    return page.$$eval(
      '.foreclosed-item, .property-listing, article.property',
      (nodes) =>
        nodes.map((node, index) => {
          const text = (sel: string) =>
            node.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
          const link = node.querySelector('a') as HTMLAnchorElement | null;
          const img = node.querySelector('img') as HTMLImageElement | null;

          return {
            code:
              node.getAttribute('data-code') ||
              text('.listing-code, .id') ||
              `SBC-${index + 1}`,
            propertyType: text('.type, .property-type') || 'Condominium',
            address: text('.address, .location, h3') || 'Metro Manila',
            lotAreaText: text('.lot-area'),
            floorAreaText: text('.floor-area'),
            priceText: text('.price, .minimum-bid'),
            statusText: text('.occupancy-status, .remarks'),
            deadlineText: text('.deadline'),
            imageUrl: img?.src || undefined,
            sourceUrl: link?.href || window.location.href,
          };
        }),
    );
  },
};

export const BANK_ADAPTERS: BankScraperAdapter[] = [
  bdoAdapter,
  bpiBuenaManoAdapter,
  securityBankAdapter,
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
  const page = await context.newPage();
  const normalized: PropertyListing[] = [];

  try {
    await page.goto(adapter.listUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 45000,
    });
    await sleep(POLITE_DELAY_MS);

    const rawCards = (await adapter.extractCards(page)).slice(0, maxPerBank);

    for (const card of rawCards) {
      const minimumBidPrice = parseNumber(card.priceText);
      if (!minimumBidPrice || minimumBidPrice < 100000) continue;

      const id = hashId(adapter.source, card.code);
      const localImage = await downloadPropertyImage(card.imageUrl, id);
      const parts = card.address.split(',').map((s) => s.trim()).filter(Boolean);
      const province =
        card.province || (parts.length >= 1 ? parts[parts.length - 1] : 'Metro Manila');
      const city =
        card.city || (parts.length >= 2 ? parts[parts.length - 2] : province);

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
        imageUrl: localImage,
        sourceUrl: card.sourceUrl || adapter.baseUrl,
        scrapedAt: new Date().toISOString(),
      });

      await sleep(300);
    }
  } catch (err) {
    console.warn(`[${adapter.source}] Scraper failed cleanly:`, err);
  } finally {
    await context.close();
  }

  return normalized;
}

export async function scrapeBanks(
  maxPerBank = 20,
): Promise<PropertyListing[]> {
  const browser = await chromium.launch({ headless: true });
  const allListings: PropertyListing[] = [];

  try {
    for (const adapter of BANK_ADAPTERS) {
      const bankListings = await runAdapter(browser, adapter, maxPerBank);
      console.log(`[Banks] ${adapter.source}: collected ${bankListings.length} listings`);
      allListings.push(...bankListings);
      await sleep(POLITE_DELAY_MS);
    }
  } finally {
    await browser.close();
  }

  return allListings;
}
