import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { chromium, type Browser } from 'playwright';
import type { OccupancyStatus, PropertyListing } from './types.js';

const require = createRequire(import.meta.url);

async function parsePdfBuffer(buffer: Buffer): Promise<{ text: string }> {
  // Load lib/pdf-parse.js directly to avoid pdf-parse@1.1.1 index.js ENOENT bug under ESM/tsx.
  const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
    dataBuffer: Buffer,
  ) => Promise<{ text: string }>;
  return pdfParse(buffer);
}

const PAGIBIG_PORTAL_URL =
  'https://www.pagibigfundservices.com/virtualpagibig/AcquiredAssets.aspx';

const REGION_KEYWORDS: Record<
  'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao',
  string[]
> = {
  'Metro Manila': [
    'quezon city',
    'manila',
    'makati',
    'taguig',
    'pasig',
    'mandaluyong',
    'paranaque',
    'las pinas',
    'muntinlupa',
    'caloocan',
    'marikina',
    'valenzuela',
    'pasay',
    'ncr',
  ],
  Luzon: [
    'cavite',
    'laguna',
    'batangas',
    'rizal',
    'bulacan',
    'pampanga',
    'tarlac',
    'nueva ecija',
    'pangasinan',
    'zambales',
    'albay',
  ],
  Visayas: ['cebu', 'iloilo', 'bacolod', 'negros', 'leyte', 'bohol', 'samar'],
  Mindanao: ['davao', 'cagayan de oro', 'misamis', 'zamboanga', 'general santos'],
};

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export interface PagibigScraperOptions {
  regions?: Array<'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao'>;
  maxTranches?: number;
  maxListings?: number;
  delayMs?: number;
}

function makeListingId(source: string, code: string): string {
  return crypto
    .createHash('sha256')
    .update(`${source}:${code.trim().toUpperCase()}`)
    .digest('hex')
    .slice(0, 16);
}

function detectRegion(
  address: string,
): 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao' {
  const lower = address.toLowerCase();
  for (const [region, keywords] of Object.entries(REGION_KEYWORDS) as Array<
    ['Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao', string[]]
  >) {
    if (keywords.some((kw) => lower.includes(kw))) {
      return region;
    }
  }
  return 'Luzon';
}

function parseOccupancy(raw: string): OccupancyStatus {
  const lower = raw.toLowerCase();
  if (lower.includes('unoccupied') || lower.includes('vacant')) {
    return 'Unoccupied';
  }
  if (lower.includes('occupied')) {
    return 'Occupied';
  }
  return 'Unknown';
}

function parseNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^\d.]/g, '');
  if (!cleaned) return null;
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parsePdfTrancheText(
  text: string,
  sourceUrl: string,
  defaultDeadline: string | null,
): PropertyListing[] {
  const listings: PropertyListing[] = [];
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  // Typical Pag-IBIG PDF row includes an 8-12 digit property number, address, property type,
  // TCT/CCT number, lot/floor area, minimum bid price, and remarks (Occupied/Unoccupied).
  const rowPattern =
    /^(\d{8,13})\s+(.+?)\s+(House\s*&?\s*Lot|Townhouse|Rowhouse|Condominium|Condo|Lot\s*Only|Single\s*Detached|Single\s*Attached|Duplex)\s+(.+)$/i;

  for (const line of lines) {
    const match = rowPattern.exec(line);
    if (!match) continue;

    const propertyCode = match[1];
    const addressChunk = match[2].trim();
    const propertyType = match[3].replace(/\s+/g, ' ').trim();
    const tail = match[4];

    const priceMatch = tail.match(/(?:PHP|₱)?\s*([\d,]{4,}(?:\.\d{2})?)/);
    const minimumBidPrice = parseNumber(priceMatch?.[1]) ?? 0;
    if (minimumBidPrice < 100000) continue;

    const areaMatches = [...tail.matchAll(/\b(\d{1,4}(?:\.\d{1,2})?)\s*(?:sq\.?\s*m\.?|sqm)?\b/gi)];
    const lotAreaSqm = areaMatches[0] ? parseNumber(areaMatches[0][1]) : null;
    const floorAreaSqm = areaMatches[1] ? parseNumber(areaMatches[1][1]) : null;

    const addressParts = addressChunk.split(',').map((part) => part.trim());
    const province =
      addressParts.length >= 1
        ? addressParts[addressParts.length - 1]
        : 'Metro Manila';
    const city =
      addressParts.length >= 2
        ? addressParts[addressParts.length - 2]
        : province;

    const deadlineMatch = tail.match(
      /(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4})/i,
    );

    listings.push({
      id: makeListingId('Pag-IBIG', propertyCode),
      source: 'Pag-IBIG',
      propertyCode,
      propertyType,
      location: {
        city,
        province,
        region: detectRegion(addressChunk),
        fullAddress: addressChunk,
      },
      lotAreaSqm,
      floorAreaSqm,
      minimumBidPrice,
      occupancyStatus: parseOccupancy(tail),
      biddingDeadline: deadlineMatch?.[1] ?? defaultDeadline,
      imageUrl: '',
      sourceUrl,
      scrapedAt: new Date().toISOString(),
    });
  }

  return listings;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function downloadPdfBuffer(url: string): Promise<Buffer> {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
  });
  if (!response.ok) {
    throw new Error(`Failed to download Pag-IBIG PDF ${url}: ${response.status}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

async function scrapeDomTableFallback(
  browser: Browser,
  portalUrl: string,
): Promise<PropertyListing[]> {
  const page = await browser.newPage({ userAgent: USER_AGENT });
  try {
    await page.goto(portalUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await sleep(1500);

    const rows = await page.$$eval('table tr', (trs) =>
      trs
        .map((tr) =>
          Array.from(tr.querySelectorAll('td')).map((td) =>
            (td.textContent ?? '').replace(/\s+/g, ' ').trim(),
          ),
        )
        .filter((cells) => cells.length >= 6),
    );

    const parsed: PropertyListing[] = [];
    for (const cells of rows) {
      const code = cells[0];
      const fullAddress = cells[1];
      const propertyType = cells[2] || 'House & Lot';
      const lotAreaSqm = parseNumber(cells[3]);
      const floorAreaSqm = parseNumber(cells[4]);
      const minimumBidPrice = parseNumber(cells[5]);
      const statusRaw = cells.slice(6).join(' ');

      if (!code || !fullAddress || !minimumBidPrice) continue;
      const parts = fullAddress.split(',').map((s) => s.trim());

      parsed.push({
        id: makeListingId('Pag-IBIG', code),
        source: 'Pag-IBIG',
        propertyCode: code,
        propertyType,
        location: {
          city: parts.length >= 2 ? parts[parts.length - 2] : parts[0],
          province: parts[parts.length - 1] || 'NCR',
          region: detectRegion(fullAddress),
          fullAddress,
        },
        lotAreaSqm,
        floorAreaSqm,
        minimumBidPrice,
        occupancyStatus: parseOccupancy(statusRaw),
        biddingDeadline: null,
        imageUrl: '',
        sourceUrl: portalUrl,
        scrapedAt: new Date().toISOString(),
      });
    }
    return parsed;
  } finally {
    await page.close();
  }
}

export async function scrapePagibig(
  options: PagibigScraperOptions = {},
): Promise<PropertyListing[]> {
  const {
    regions = ['Metro Manila', 'Luzon', 'Visayas', 'Mindanao'],
    maxTranches = 4,
    maxListings = 80,
    delayMs = 1500,
  } = options;

  const browser = await chromium.launch({ headless: true });
  const results: PropertyListing[] = [];

  try {
    const context = await browser.newContext({
      userAgent: USER_AGENT,
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();

    await page.goto(PAGIBIG_PORTAL_URL, {
      waitUntil: 'domcontentloaded',
      timeout: 45000,
    });
    await sleep(delayMs);

    // Collect published tranche PDF links from the Acquired Assets portal.
    const trancheLinks = await page.$$eval('a[href$=".pdf"], a[href*="pdf"]', (anchors) =>
      anchors
        .map((a) => ({
          href: (a as HTMLAnchorElement).href,
          label: (a.textContent ?? '').replace(/\s+/g, ' ').trim(),
        }))
        .filter((link) => link.href.startsWith('http')),
    );

    const prioritizedLinks = trancheLinks
      .filter((link) => {
        const hay = `${link.label} ${link.href}`.toLowerCase();
        return regions.some((r) => hay.includes(r.toLowerCase()) || hay.includes('ncr'));
      })
      .slice(0, maxTranches);

    const linksToProcess =
      prioritizedLinks.length > 0
        ? prioritizedLinks
        : trancheLinks.slice(0, maxTranches);

    const tempDir = path.resolve(process.cwd(), 'data', 'tranches');
    await fs.mkdir(tempDir, { recursive: true });

    for (const link of linksToProcess) {
      try {
        const pdfBuffer = await downloadPdfBuffer(link.href);
        const pdfData = await parsePdfBuffer(pdfBuffer);
        const deadlineMatch = link.label.match(
          /((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4})/i,
        );
        const parsed = parsePdfTrancheText(
          pdfData.text,
          link.href,
          deadlineMatch?.[1] ?? null,
        );
        results.push(...parsed);
        await sleep(delayMs);
      } catch (err) {
        console.warn(`[Pag-IBIG] Skipping tranche ${link.href}:`, err);
      }

      if (results.length >= maxListings) break;
    }

    if (results.length === 0) {
      const domFallback = await scrapeDomTableFallback(browser, PAGIBIG_PORTAL_URL);
      results.push(...domFallback);
    }

    await context.close();
  } finally {
    await browser.close();
  }

  return results
    .filter((item) =>
      regions.includes(item.location.region ?? 'Luzon'),
    )
    .slice(0, maxListings);
}
