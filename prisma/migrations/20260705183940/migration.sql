-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE', 'OTHER');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "RoleName" ADD VALUE 'ASM';
ALTER TYPE "RoleName" ADD VALUE 'ZSM';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "aadhaar_url" TEXT,
ADD COLUMN     "address" TEXT,
ADD COLUMN     "bio" TEXT,
ADD COLUMN     "blood_group" TEXT,
ADD COLUMN     "date_of_birth" DATE,
ADD COLUMN     "emergency_contact_name" TEXT,
ADD COLUMN     "emergency_contact_phone" TEXT,
ADD COLUMN     "gender" "Gender",
ADD COLUMN     "pan_url" TEXT,
ADD COLUMN     "tenth_marksheet_url" TEXT;
