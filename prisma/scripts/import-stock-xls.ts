/**
 * Parse a Marg ERP stock-report .xls and emit an idempotent bulk-upsert SQL
 * script on stdout (upsert on product_code). A summary is printed to stderr.
 *
 * Usage:
 *   npx ts-node prisma/scripts/import-stock-xls.ts stock_81.xls > import.sql
 *   psql "$DATABASE_URL" -v owner=<admin-user-id> -f import.sql
 *
 * The POST /products/import endpoint runs the same parser against a live DB;
 * this script exists so the first import can go through psql.
 */
import * as fs from 'fs';
import { parseStockXls } from '../../src/modules/products/stock-xls.parser';

const file = process.argv[2] || 'stock_81.xls';
const { rows, reportDate, skipped, totalDataRows } = parseStockXls(fs.readFileSync(file));

// De-dup within the file — last occurrence wins.
const byCode = new Map<string, (typeof rows)[number]>();
for (const r of rows) byCode.set(r.productCode, r);
const entries = [...byCode.values()];

const q = (v: string | null): string => (v === null ? 'NULL' : `'${v.replace(/'/g, "''")}'`);
const n = (v: number | null): string => (v === null ? 'NULL' : String(v));
const form = (v: string | null): string => (v === null ? 'NULL' : `'${v}'::"DosageForm"`);

const values = entries
  .map(
    (p) =>
      `(gen_random_uuid(), ${q(p.name)}, ${q(p.productCode)}, ${form(p.dosageForm)}, ${q(p.packSize)}, ` +
      `${q(p.unitOfMeasure)}, ${q(p.manufacturer)}, ${q(p.marketedBy)}, ${n(p.rate)}, ${n(p.mrp)}, ` +
      `${p.inventory}, ` +
      // raw .xls columns
      `${q(p.unit)}, ${n(p.currentStock)}, ${n(p.salesSchemeDeal)}, ${n(p.salesSchemeFree)}, ` +
      `${n(p.purchaseSchemeDeal)}, ${n(p.purchaseSchemeFree)}, ${n(p.costPrice)}, ${n(p.stockValue)}, ` +
      `${n(p.purchasePrice)}, ${n(p.salesPrice)}, ${q(p.company)}, ${q(p.rackNo)}, ` +
      `true, :'owner', now(), now())`,
  )
  .join(',\n');

process.stderr.write(
  `Parsed ${file}\n` +
    `  report date:      ${reportDate ?? 'unknown'}\n` +
    `  data rows:        ${totalDataRows}\n` +
    `  unique codes:     ${byCode.size}\n` +
    `  skipped (blank):  ${skipped.blank}\n` +
    `  skipped (nocode): ${skipped.noCode}\n`,
);

process.stdout.write(`-- Generated from ${file} (report date ${reportDate ?? 'unknown'})
-- ${byCode.size} products, upsert on product_code
INSERT INTO products (
  id, name, product_code, dosage_form, pack_size, unit_of_measure,
  manufacturer, marketed_by, rate, mrp, inventory,
  unit, current_stock, sales_scheme_deal, sales_scheme_free,
  purchase_scheme_deal, purchase_scheme_free, cost_price, stock_value,
  purchase_price, sales_price, company, rack_no,
  is_active, created_by, created_at, updated_at
) VALUES
${values}
ON CONFLICT (product_code) DO UPDATE SET
  name = EXCLUDED.name,
  dosage_form = EXCLUDED.dosage_form,
  pack_size = EXCLUDED.pack_size,
  unit_of_measure = EXCLUDED.unit_of_measure,
  marketed_by = COALESCE(EXCLUDED.marketed_by, products.marketed_by),
  manufacturer = COALESCE(EXCLUDED.manufacturer, products.manufacturer),
  rate = EXCLUDED.rate,
  mrp = COALESCE(EXCLUDED.mrp, products.mrp),
  inventory = EXCLUDED.inventory,
  unit = EXCLUDED.unit,
  current_stock = EXCLUDED.current_stock,
  sales_scheme_deal = EXCLUDED.sales_scheme_deal,
  sales_scheme_free = EXCLUDED.sales_scheme_free,
  purchase_scheme_deal = EXCLUDED.purchase_scheme_deal,
  purchase_scheme_free = EXCLUDED.purchase_scheme_free,
  cost_price = EXCLUDED.cost_price,
  stock_value = EXCLUDED.stock_value,
  purchase_price = EXCLUDED.purchase_price,
  sales_price = EXCLUDED.sales_price,
  company = COALESCE(EXCLUDED.company, products.company),
  rack_no = COALESCE(EXCLUDED.rack_no, products.rack_no),
  is_active = true,
  updated_by = :'owner',
  updated_at = now();

SELECT count(*) AS total_products FROM products;
`);
