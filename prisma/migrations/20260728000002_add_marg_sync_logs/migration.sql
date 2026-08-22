-- Marg ERP sync: audit trail for every data pull from Marg software
-- (bills, doctors, chemists…). One row per entity-sync run.

-- CreateEnum
CREATE TYPE "MargSyncStatus" AS ENUM ('RUNNING', 'SUCCESS', 'FAILED');

-- CreateTable
CREATE TABLE "marg_sync_logs" (
    "id" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "status" "MargSyncStatus" NOT NULL DEFAULT 'RUNNING',
    "trigger" TEXT NOT NULL DEFAULT 'cron',
    "triggered_by" TEXT,
    "records_read" INTEGER NOT NULL DEFAULT 0,
    "records_created" INTEGER NOT NULL DEFAULT 0,
    "records_updated" INTEGER NOT NULL DEFAULT 0,
    "records_failed" INTEGER NOT NULL DEFAULT 0,
    "cursor" TEXT,
    "error" TEXT,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "marg_sync_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "marg_sync_logs_entity_started_at_idx" ON "marg_sync_logs"("entity", "started_at");

-- AddForeignKey
ALTER TABLE "marg_sync_logs" ADD CONSTRAINT "marg_sync_logs_triggered_by_fkey" FOREIGN KEY ("triggered_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
