-- User profile / KYC fields.
--
-- These columns have existed in schema.prisma since the "User profile improved"
-- commit but no migration ever created them -- they reached production through
-- `prisma db push`. A database built purely from migrations was therefore
-- missing them, and the seed died with P2022 on users.date_of_birth.
--
-- Written idempotently so it is a no-op against production (which already has
-- every one of these) and still correct on a fresh database.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'Gender') THEN
    CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE', 'OTHER');
  END IF;
END $$;

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "date_of_birth"           DATE,
  ADD COLUMN IF NOT EXISTS "gender"                  "Gender",
  ADD COLUMN IF NOT EXISTS "blood_group"             TEXT,
  ADD COLUMN IF NOT EXISTS "address"                 TEXT,
  ADD COLUMN IF NOT EXISTS "bio"                     TEXT,
  ADD COLUMN IF NOT EXISTS "emergency_contact_name"  TEXT,
  ADD COLUMN IF NOT EXISTS "emergency_contact_phone" TEXT,
  ADD COLUMN IF NOT EXISTS "aadhaar_url"             TEXT,
  ADD COLUMN IF NOT EXISTS "pan_url"                 TEXT,
  ADD COLUMN IF NOT EXISTS "tenth_marksheet_url"     TEXT;
