-- AlterTable
ALTER TABLE "payments" ADD COLUMN "lat" DECIMAL(10,7),
ADD COLUMN "lng" DECIMAL(10,7),
ADD COLUMN "location_address" TEXT;
