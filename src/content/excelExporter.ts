import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import {
  estimateMonthlyAmortization,
  getDiscountPercent,
  getRealListingImagePath,
} from '../remotion/theme.js';
import {
  getPricePerSqm,
  type PropertyListing,
} from '../scraper/types.js';

const ROOT = process.cwd();
const DATA_DIR = path.resolve(ROOT, 'data');
const ALL_SCRAPED_PATH = path.join(DATA_DIR, 'all_scraped_listings.json');
const CURRENT_BATCH_PATH = path.join(DATA_DIR, 'current_batch.json');
const OUT_DIR = path.resolve(ROOT, 'out');
export const MASTER_EXCEL_PATH = path.join(OUT_DIR, 'PH-Foreclosed-Master-List.xlsx');

function hasRealPhoto(item: PropertyListing): boolean {
  if (item.hasRealPhoto && getRealListingImagePath(item.imageUrl)) return true;
  if (Array.isArray(item.galleryImages) && item.galleryImages.length > 0) {
    return item.galleryImages.some((u) => Boolean(getRealListingImagePath(u)));
  }
  return Boolean(getRealListingImagePath(item.imageUrl));
}

function styleHeaderRow(row: ExcelJS.Row): void {
  row.height = 28;
  row.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F172A' },
    };
    cell.font = {
      bold: true,
      color: { argb: 'FFFFFFFF' },
      size: 10,
      name: 'Calibri',
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      bottom: { style: 'medium', color: { argb: 'FFEF4444' } },
    };
  });
}

function addListingSheet(
  workbook: ExcelJS.Workbook,
  sheetName: string,
  items: PropertyListing[],
): void {
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  sheet.columns = [
    { header: 'Source / Bank', key: 'source', width: 16 },
    { header: 'Ref / Code', key: 'code', width: 16 },
    { header: 'Property Type', key: 'type', width: 22 },
    { header: 'Region', key: 'region', width: 15 },
    { header: 'City', key: 'city', width: 18 },
    { header: 'Province', key: 'province', width: 18 },
    { header: 'Full Address', key: 'address', width: 42 },
    { header: 'Lot Area (sqm)', key: 'lotArea', width: 14 },
    { header: 'Floor Area (sqm)', key: 'floorArea', width: 15 },
    { header: 'Min Bid (PHP)', key: 'minBid', width: 17 },
    { header: 'Est. Market (PHP)', key: 'marketVal', width: 18 },
    { header: 'Est. Discount %', key: 'discount', width: 14 },
    { header: 'Price / sqm', key: 'ppsqm', width: 15 },
    { header: 'Est. Monthly (20 yr)', key: 'monthly', width: 18 },
    { header: 'Occupancy', key: 'occupancy', width: 14 },
    { header: 'Bidding Deadline', key: 'deadline', width: 17 },
    { header: 'Real Photo?', key: 'photo', width: 12 },
    { header: 'Official Listing Link', key: 'url', width: 32 },
  ];

  styleHeaderRow(sheet.getRow(1));

  items.forEach((item, idx) => {
    const discount = getDiscountPercent(item);
    const ppsqm = getPricePerSqm(item);
    const monthly = estimateMonthlyAmortization(item.minimumBidPrice);
    const row = sheet.addRow({
      source: item.source,
      code: item.propertyCode ?? item.id,
      type: item.propertyType,
      region: item.location.region ?? 'Luzon',
      city: item.location.city,
      province: item.location.province,
      address: item.location.fullAddress,
      lotArea: item.lotAreaSqm ?? '',
      floorArea: item.floorAreaSqm ?? '',
      minBid: item.minimumBidPrice,
      marketVal: item.estimatedMarketValue ?? '',
      discount: discount !== null ? discount / 100 : '',
      ppsqm: ppsqm ?? '',
      monthly,
      occupancy: item.occupancyStatus,
      deadline: item.biddingDeadline ?? 'Confirm Cutoff',
      photo: hasRealPhoto(item) ? 'Yes' : 'No',
      url: item.sourceUrl
        ? { text: 'Open Official Page', hyperlink: item.sourceUrl }
        : '',
    });

    row.height = 20;
    const isAlt = idx % 2 === 1;
    row.eachCell((cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
      if (isAlt) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF8FAFC' },
        };
      }
      cell.alignment = { vertical: 'middle', wrapText: colNumber === 7 };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });

    row.getCell('minBid').numFmt = '₱#,##0';
    if (item.estimatedMarketValue) row.getCell('marketVal').numFmt = '₱#,##0';
    if (discount !== null) row.getCell('discount').numFmt = '0%';
    if (ppsqm) row.getCell('ppsqm').numFmt = '₱#,##0';
    row.getCell('monthly').numFmt = '₱#,##0';
    if (item.lotAreaSqm) row.getCell('lotArea').numFmt = '#,##0.0';
    if (item.floorAreaSqm) row.getCell('floorArea').numFmt = '#,##0.0';

    const occCell = row.getCell('occupancy');
    if (item.occupancyStatus === 'Unoccupied') {
      occCell.font = { bold: true, color: { argb: 'FF047857' }, size: 10 };
    } else if (item.occupancyStatus === 'Occupied') {
      occCell.font = { bold: true, color: { argb: 'FFB91C1C' }, size: 10 };
    }

    if (item.sourceUrl) {
      row.getCell('url').font = {
        color: { argb: 'FF2563EB' },
        underline: true,
        size: 10,
      };
    }
  });

  if (items.length > 0) {
    sheet.autoFilter = {
      from: 'A1',
      to: `R${items.length + 1}`,
    };
  }
}

async function readMasterListings(): Promise<PropertyListing[]> {
  try {
    const rawAll = await fs.readFile(ALL_SCRAPED_PATH, 'utf-8');
    const parsedAll = JSON.parse(rawAll) as PropertyListing[];
    if (Array.isArray(parsedAll) && parsedAll.length > 0) return parsedAll;
  } catch {
    // Fallback to current_batch.json
  }
  const rawBatch = await fs.readFile(CURRENT_BATCH_PATH, 'utf-8');
  return JSON.parse(rawBatch) as PropertyListing[];
}

export async function generateMasterExcel(
  outputPath = MASTER_EXCEL_PATH,
): Promise<{ path: string; totalCount: number; underOneM: number; unoccupied: number }> {
  const listings = await readMasterListings();
  await fs.mkdir(path.dirname(outputPath), { recursive: true });

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Prime Asset Realty PH';
  workbook.created = new Date();
  workbook.modified = new Date();

  const sortedAll = [...listings].sort((a, b) => a.minimumBidPrice - b.minimumBidPrice);
  const underOneM = sortedAll.filter((x) => x.minimumBidPrice <= 1_000_000);
  const unoccupied = sortedAll.filter((x) => x.occupancyStatus === 'Unoccupied');

  addListingSheet(workbook, 'All Listings', sortedAll);
  addListingSheet(workbook, 'Under P1M Deals', underOneM);
  addListingSheet(workbook, 'Unoccupied Only', unoccupied);

  // Sheet 4: Summary by Region
  const summarySheet = workbook.addWorksheet('Summary by Region', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  summarySheet.columns = [
    { header: 'Region', key: 'region', width: 22 },
    { header: 'Total Listings', key: 'count', width: 16 },
    { header: 'Unoccupied', key: 'unocc', width: 14 },
    { header: 'With Real Photo', key: 'photos', width: 16 },
    { header: 'Lowest Min Bid', key: 'minBid', width: 18 },
    { header: 'Average Min Bid', key: 'avgBid', width: 18 },
  ];
  styleHeaderRow(summarySheet.getRow(1));

  const regions: Array<'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao'> = [
    'Metro Manila',
    'Luzon',
    'Visayas',
    'Mindanao',
  ];
  regions.forEach((region) => {
    const group = sortedAll.filter((x) => (x.location.region ?? 'Luzon') === region);
    const minBid = group.length > 0 ? Math.min(...group.map((x) => x.minimumBidPrice)) : 0;
    const avgBid =
      group.length > 0
        ? Math.round(group.reduce((s, x) => s + x.minimumBidPrice, 0) / group.length)
        : 0;
    const r = summarySheet.addRow({
      region,
      count: group.length,
      unocc: group.filter((x) => x.occupancyStatus === 'Unoccupied').length,
      photos: group.filter(hasRealPhoto).length,
      minBid,
      avgBid,
    });
    r.getCell('minBid').numFmt = '₱#,##0';
    r.getCell('avgBid').numFmt = '₱#,##0';
    r.height = 22;
  });

  // Sheet 5: Due-Diligence Checklist & Disclaimer
  const guideSheet = workbook.addWorksheet('Checklist & Disclaimer');
  guideSheet.columns = [
    { header: 'Item', key: 'item', width: 8 },
    { header: 'Due-Diligence Step Before Bidding', key: 'step', width: 72 },
    { header: 'Done?', key: 'done', width: 12 },
  ];
  styleHeaderRow(guideSheet.getRow(1));

  const steps = [
    'Confirm listing availability and exact bidding deadline on the official bank/Pag-IBIG portal.',
    'Verify Transfer Certificate of Title (TCT / CCT) at the Registry of Deeds for liens or encumbrances.',
    'Check Real Property Tax (RPT / Amilyar) arrears at the City/Municipal Assessor & Treasurer.',
    'Check unpaid HOA / Condo dues and utility bills (electricity, water) with the admin office.',
    'Perform an ocular site inspection (exterior, neighborhood, flood history, road right-of-way).',
    'Confirm actual occupancy status (Unoccupied vs. Occupied) with neighbors and barangay.',
    'Estimate repair/renovation budget and add 15–20% contingency ("As-Is, Where-Is" basis).',
    'Factor in taxes and transfer costs (Capital Gains/Withholding Tax, DST, transfer fee, registration).',
    'Verify pre-approval capacity for bank financing or Pag-IBIG housing loan (20% down payment rule).',
    'Submit sealed bid / offer directly through the issuing bank or Pag-IBIG branch only.',
  ];
  steps.forEach((step, idx) => {
    const r = guideSheet.addRow({ item: idx + 1, step, done: '[ ]' });
    r.height = 24;
    r.getCell('step').alignment = { wrapText: true, vertical: 'middle' };
    r.getCell('item').alignment = { horizontal: 'center', vertical: 'middle' };
    r.getCell('done').alignment = { horizontal: 'center', vertical: 'middle' };
  });

  guideSheet.addRow({});
  const brandRow = guideSheet.addRow({
    item: 'INFO',
    step: `Prepared by Prime Asset Realty PH (${new Date().toISOString().slice(0, 10)}) · https://www.youtube.com/@PrimeAssetRealtyPH`,
  });
  brandRow.getCell('step').font = { bold: true, color: { argb: 'FF0F172A' } };
  const discRow = guideSheet.addRow({
    item: 'NOTE',
    step: 'Disclaimer: Compiled from publicly available Philippine bank and Pag-IBIG foreclosure listings for research convenience. Properties are sold "As-Is, Where-Is". Prices, monthly estimates, and market values are indicative only — verify all details directly with the issuing institution before bidding.',
  });
  discRow.height = 38;
  discRow.getCell('step').alignment = { wrapText: true, vertical: 'middle' };
  discRow.getCell('step').font = { italic: true, color: { argb: 'FF64748B' }, size: 9 };

  await workbook.xlsx.writeFile(outputPath);
  console.log(
    `[Excel] Generated 5-sheet workbook -> ${outputPath} (${sortedAll.length} total listings, ${underOneM.length} under P1M, ${unoccupied.length} unoccupied)`,
  );

  return {
    path: outputPath,
    totalCount: sortedAll.length,
    underOneM: underOneM.length,
    unoccupied: unoccupied.length,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  generateMasterExcel().catch((err) => {
    console.error('[Excel] Failed to generate workbook:', err);
    process.exit(1);
  });
}
