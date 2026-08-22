-- AlterTable
ALTER TABLE "fcm_tokens" ADD COLUMN "device_info" TEXT;
ALTER TABLE "fcm_tokens" ADD COLUMN "last_used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
