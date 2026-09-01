/**
 * Bulk import of chemists from the Marg ERP "PARTIES DETAILS" (.xls) export,
 * pre-filtered to the rows that carry a Marg party `code`.
 *
 *   npx ts-node scripts/import-chemists-marg.ts [path/to/chemists_marg_full.csv]
 *
 * Rules (per the data owner):
 *   1. `code` is the unique key — upsert on Chemist.margCode, one chemist per code.
 *   2. shopName is NOT made unique — it is the raw Marg `name`, as-is.
 *   3. Every column is uploaded verbatim: no cleaning, validation, or dedup.
 *      Raw Marg values also land 1:1 in the chemists.marg_* columns.
 *   4. App-facing columns (phone/email/gstNumber/address) are filled from the
 *      obvious Marg source column, still verbatim.
 *
 * Idempotent: re-running overwrites the mapped + raw fields on matched codes.
 * territoryId / addedById are never touched, so in-app assignments survive.
 */
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const CSV_PATH = resolve(
  process.argv[2] ?? resolve(__dirname, '..', 'chemists_marg_full.csv'),
);

/** Minimal RFC-4180 CSV parser (quotes, embedded commas/newlines). */
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field); field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const header = rows.shift()!.map((h) => h.trim());
  return rows.map((r) => {
    const o: Record<string, string> = {};
    header.forEach((h, idx) => (o[h] = (r[idx] ?? '').trim()));
    return o;
  });
}

/** verbatim value, or null when the cell is empty */
const v = (s: string | undefined): string | null => {
  const t = (s ?? '').trim();
  return t === '' || t.toLowerCase() === 'nan' ? null : t;
};

async function main() {
  const records = parseCsv(readFileSync(CSV_PATH, 'utf8'));
  console.log(`Read ${records.length} rows from ${CSV_PATH}`);

  const before = new Set(
    (await prisma.chemist.findMany({
      where: { margCode: { not: null } },
      select: { margCode: true },
    })).map((c) => c.margCode!),
  );

  const seen = new Set<string>();
  let created = 0, updated = 0, skipped = 0;

  for (const r of records) {
    const margCode = v(r.code);
    const shopName = v(r.name);
    if (!margCode || !shopName) { skipped++; continue; }
    if (seen.has(margCode)) { skipped++; continue; }
    seen.add(margCode);

    const address = [v(r.address1), v(r.address2), v(r.address3)]
      .filter(Boolean)
      .join(', ') || null;

    const data = {
      shopName,
      ownerName: null as string | null,
      phone: v(r.mobile) ?? v(r.phone1),
      alternatePhone: v(r.mobile) ? v(r.phone1) : null,
      email: v(r.email),
      gstNumber: v(r.tin),
      address,
      isActive: true,

      // raw Marg columns — 1:1, verbatim
      margType: v(r.type),
      margLedger: v(r.ledger),
      margCity: v(r.city),
      margGroup: v(r.group),
      margAddress1: v(r.address1),
      margAddress2: v(r.address2),
      margAddress3: v(r.address3),
      margPin: v(r.pin),
      margContact: v(r.contact),
      margPhone1: v(r.phone1),
      margMobile: v(r.mobile),
      margResi: v(r.resi),
      margLicence: v(r.licence),
      margTin: v(r.tin),
      margStno: v(r.stno),
      margPanno: v(r.panno),
      margMr: v(r.mr),
      margArea: v(r.area),
      margRout: v(r.rout),
      margCrdays: v(r.crdays),
      margCramount: v(r.cramount),
      margLimitbill: v(r.limitbill),
      margLimitday: v(r.limitday),
      margLimittype: v(r.limittype),
      margFreez: v(r.freez),
    };

    await prisma.chemist.upsert({
      where: { margCode },
      create: { margCode, ...data },
      update: data,
    });
    if (before.has(margCode)) updated++; else created++;
  }

  console.log('\nDone.');
  console.log(`  processed : ${seen.size}`);
  console.log(`  created   : ${created}`);
  console.log(`  updated   : ${updated}`);
  console.log(`  skipped   : ${skipped}`);
  const total = await prisma.chemist.count();
  const fromMarg = await prisma.chemist.count({ where: { margCode: { not: null } } });
  console.log(`\nchemists table now: ${total} total, ${fromMarg} with margCode`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
