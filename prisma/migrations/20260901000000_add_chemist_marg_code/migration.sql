-- Chemist: support bulk import from the Marg ERP "PARTIES DETAILS" (.xls) export.
-- The Marg party `code` becomes the unique idempotency key so re-imports update
-- existing rows instead of duplicating. `phone` and `owner_name` are not present
-- in that export for most parties, so they are relaxed to nullable.

ALTER TABLE "chemists" ADD COLUMN "marg_code" TEXT;

ALTER TABLE "chemists" ALTER COLUMN "owner_name" DROP NOT NULL;
ALTER TABLE "chemists" ALTER COLUMN "phone" DROP NOT NULL;

CREATE UNIQUE INDEX "chemists_marg_code_key" ON "chemists"("marg_code");
