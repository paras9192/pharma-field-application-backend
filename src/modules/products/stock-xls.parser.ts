/**
 * Parser for Marg ERP "STOCK REPORT" .xls exports (e.g. stock_81.xls).
 *
 * Shared by POST /products/import and prisma/scripts/import-stock-xls.ts so the
 * column mapping / normalisation lives in exactly one place.
 */
import * as XLSX from 'xlsx';

export interface ParsedProduct {
  productCode: string;
  name: string;
  packSize: string | null;
  unitOfMeasure: string | null;
  inventory: number;
  rate: number;
  mrp: number | null;
  marketedBy: string | null;
  manufacturer: string | null;
  dosageForm: DosageFormValue | null;

  // Raw .xls columns, kept as-is (no normalisation / clamping).
  unit: string | null;
  currentStock: number | null;
  salesSchemeDeal: number | null;
  salesSchemeFree: number | null;
  purchaseSchemeDeal: number | null;
  purchaseSchemeFree: number | null;
  costPrice: number | null;
  stockValue: number | null;
  purchasePrice: number | null;
  salesPrice: number | null;
  company: string | null;
  rackNo: string | null;
}

export interface ParseResult {
  rows: ParsedProduct[];
  reportDate: string | null;
  skipped: { noCode: number; blank: number };
  totalDataRows: number;
}

type DosageFormValue =
  | 'TABLET'
  | 'CAPSULE'
  | 'SYRUP'
  | 'SUSPENSION'
  | 'INJECTION'
  | 'OINTMENT'
  | 'CREAM'
  | 'GEL'
  | 'DROPS'
  | 'POWDER'
  | 'SACHET'
  | 'INHALER'
  | 'SPRAY';

const COMPANY_JUNK = new Set(['BLANK', 'ZZZZZZ 105', 'JIMMY COMPUTER']);

const toNum = (v: unknown): number => {
  const n = parseFloat(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
};

/** Like toNum, but keeps blank cells as null instead of coercing them to 0. */
const numOrNull = (v: unknown): number | null => {
  const s = String(v ?? '').replace(/,/g, '').trim();
  if (!s) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
};

const intOrNull = (v: unknown): number | null => {
  const n = numOrNull(v);
  return n === null ? null : Math.round(n);
};

const strOrNull = (v: unknown): string | null => {
  const s = String(v ?? '').trim();
  return s || null;
};

const normUnit = (v: unknown): string | null => {
  const u = String(v ?? '').trim().toUpperCase();
  if (!u) return null;
  if (/^\d*\s*P(?:C|E)S$/.test(u)) return 'PCS';
  return u;
};

/** Best-effort dosage form from keywords in the product name. Null when unclear. */
export const inferDosageForm = (name: string): DosageFormValue | null => {
  const n = ` ${name.toUpperCase()} `;
  if (/\bINJ\b|\bVIAL\b|\bAMP\b/.test(n)) return 'INJECTION';
  if (/\bSYRUP\b|\bSYP\b/.test(n)) return 'SYRUP';
  if (/\bSUSP\b|SUSPENSION/.test(n)) return 'SUSPENSION';
  if (/\bDRP\b|\bDROP(?:S)?\b/.test(n)) return 'DROPS';
  if (/\bTAB\b|TABLET|\bDT\b/.test(n)) return 'TABLET';
  if (/\bCAP\b|CAPSULE/.test(n)) return 'CAPSULE';
  if (/\bOINT\b|OINTMENT/.test(n)) return 'OINTMENT';
  if (/\bCREAM\b/.test(n)) return 'CREAM';
  if (/\bGEL\b/.test(n)) return 'GEL';
  if (/\bPOWDER\b|\bPWD\b/.test(n)) return 'POWDER';
  if (/\bSACHET\b/.test(n)) return 'SACHET';
  if (/\bSPRAY\b/.test(n)) return 'SPRAY';
  if (/\bINHALER\b|\bROTACAPS?\b/.test(n)) return 'INHALER';
  return null;
};

/** Pull a trailing pack token like "10*10", "3X10", "100ML", "200GM" off the name. */
const splitPackSize = (raw: string): { name: string; packSize: string | null } => {
  const m = raw.match(/\s+(\d+\s*[*xX]\s*\d+|\d+\s*(?:ML|GM|MG|GML|KG|L)\b.*)$/);
  if (m) {
    const packSize = m[1].replace(/\s+/g, '').toUpperCase();
    const name = raw.slice(0, m.index).trim();
    if (name) return { name, packSize };
  }
  return { name: raw, packSize: null };
};

export function parseStockXls(buffer: Buffer): ParseResult {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) throw new Error('Workbook has no sheets');

  const grid: string[][] = XLSX.utils
    .sheet_to_json(ws, { header: 1, raw: false, defval: '' })
    .map((r: any) => (r as any[]).map((c) => String(c ?? '').trim()));

  // Locate the header row dynamically ("Code" + "Product Name" on the same row).
  const headerIdx = grid.findIndex(
    (r) =>
      r.some((c) => c.toLowerCase() === 'code') &&
      r.some((c) => c.toLowerCase() === 'product name'),
  );
  if (headerIdx === -1) {
    throw new Error('Could not find a "Code" / "Product Name" header row — is this a Marg stock report?');
  }

  const header = grid[headerIdx].map((c) => c.toLowerCase());
  const col = (name: string) => header.indexOf(name);

  // "Sales Scheme" / "Purc.Scheme" span two merged cells each, with the
  // Deal / Free sub-labels on the row below the main header. Resolve the
  // Sales-Scheme anchor and read the four scheme columns off it in order.
  const salesSchemeCol = col('sales scheme');
  const purcSchemeCol = header.findIndex((c) => c.startsWith('purc'));
  const schemeBase = salesSchemeCol !== -1 ? salesSchemeCol : purcSchemeCol - 2;

  const idx = {
    code: col('code'),
    name: col('product name'),
    unit: col('unit'),
    stock: col('current stock'),
    salesSchemeDeal: schemeBase,
    salesSchemeFree: schemeBase + 1,
    purchaseSchemeDeal: purcSchemeCol !== -1 ? purcSchemeCol : schemeBase + 2,
    purchaseSchemeFree: (purcSchemeCol !== -1 ? purcSchemeCol : schemeBase + 2) + 1,
    costPrice: col('cost price'),
    value: col('value'),
    mrp: col('m.r.p.'),
    purchasePrice: col('purchase price'),
    salesPrice: col('sales price'),
    company: col('company'),
    manufacturer: col('manufacturer'),
    rackNo: col('rack no.'),
  };

  const reportRow = grid.slice(0, headerIdx).find((r) => /stock report as on/i.test(r[0] ?? ''));
  const reportDate = reportRow?.[0]?.match(/(\d{2}-\d{2}-\d{4})/)?.[1] ?? null;

  const rows: ParsedProduct[] = [];
  const skipped = { noCode: 0, blank: 0 };
  let totalDataRows = 0;

  for (const r of grid.slice(headerIdx + 1)) {
    const rawCode = (r[idx.code] ?? '').trim();
    const rawName = (r[idx.name] ?? '').trim();

    if (!rawCode && !rawName) {
      skipped.blank++;
      continue;
    }
    if (rawCode.toLowerCase() === 'code') continue; // repeated page header
    totalDataRows++;

    if (!rawCode) {
      skipped.noCode++;
      continue;
    }

    const cleanedName = rawName.replace(/^\*+/, '').replace(/\s{2,}/g, ' ').trim();
    const { name, packSize } = splitPackSize(cleanedName || rawCode);

    const mrpNum = toNum(r[idx.mrp]);
    const mrp = mrpNum > 0 ? mrpNum : null;
    const salesPrice = toNum(r[idx.salesPrice]);
    const rate = salesPrice > 0 ? salesPrice : (mrp ?? 0);

    const stock = Math.max(0, Math.round(toNum(r[idx.stock])));

    const companyRaw = (r[idx.company] ?? '').trim();
    const marketedBy = companyRaw && !COMPANY_JUNK.has(companyRaw.toUpperCase()) ? companyRaw : null;
    const manufacturer = (r[idx.manufacturer] ?? '').trim() || null;

    rows.push({
      productCode: rawCode,
      name,
      packSize,
      unitOfMeasure: normUnit(r[idx.unit]),
      inventory: stock,
      rate: Math.round(rate * 100) / 100,
      mrp: mrp === null ? null : Math.round(mrp * 100) / 100,
      marketedBy,
      manufacturer,
      dosageForm: inferDosageForm(name),

      // Raw .xls columns, stored verbatim.
      unit: strOrNull(r[idx.unit]),
      currentStock: intOrNull(r[idx.stock]),
      salesSchemeDeal: intOrNull(r[idx.salesSchemeDeal]),
      salesSchemeFree: intOrNull(r[idx.salesSchemeFree]),
      purchaseSchemeDeal: intOrNull(r[idx.purchaseSchemeDeal]),
      purchaseSchemeFree: intOrNull(r[idx.purchaseSchemeFree]),
      costPrice: numOrNull(r[idx.costPrice]),
      stockValue: numOrNull(r[idx.value]),
      purchasePrice: numOrNull(r[idx.purchasePrice]),
      salesPrice: numOrNull(r[idx.salesPrice]),
      company: strOrNull(r[idx.company]),
      rackNo: strOrNull(r[idx.rackNo]),
    });
  }

  return { rows, reportDate, skipped, totalDataRows };
}
