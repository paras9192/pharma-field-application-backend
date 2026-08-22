-- Reporting chain: MR/SALES_PERSON -> ASM -> ZSM
-- AlterTable
ALTER TABLE "users" ADD COLUMN "manager_id" TEXT;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_manager_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Role rows for the new manager roles (idempotent)
INSERT INTO "roles" ("name", "description") VALUES
  ('ASM', 'Area Sales Manager - field manager with MRs/Sales Persons reporting to them'),
  ('ZSM', 'Zonal Sales Manager - field manager with ASMs reporting to them')
ON CONFLICT ("name") DO NOTHING;
