-- Work Plans: forward-looking tour programs (daily/monthly) with joint working,
-- manager approval, and per-participant post-completion reports.

-- CreateEnum
CREATE TYPE "WorkPlanType" AS ENUM ('DAILY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "WorkPlanStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "WorkPlanReportStatus" AS ENUM ('PENDING', 'SUBMITTED');

-- CreateTable
CREATE TABLE "work_plans" (
    "id" TEXT NOT NULL,
    "title" TEXT,
    "plan_type" "WorkPlanType" NOT NULL,
    "owner_id" TEXT NOT NULL,
    "plan_month" INTEGER,
    "plan_year" INTEGER,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "status" "WorkPlanStatus" NOT NULL DEFAULT 'DRAFT',
    "approver_id" TEXT,
    "submitted_for_approval_at" TIMESTAMP(3),
    "approved_at" TIMESTAMP(3),
    "approval_remarks" TEXT,
    "report_due_date" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_plan_entries" (
    "id" TEXT NOT NULL,
    "work_plan_id" TEXT NOT NULL,
    "plan_date" DATE NOT NULL,
    "territory_id" INTEGER,
    "location_name" TEXT,
    "address" TEXT,
    "lat" DECIMAL(10,7),
    "lng" DECIMAL(10,7),
    "purpose" TEXT,
    "objective" TEXT,
    "joint_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_plan_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_plan_reports" (
    "id" TEXT NOT NULL,
    "work_plan_id" TEXT NOT NULL,
    "submitted_by" TEXT NOT NULL,
    "summary" TEXT,
    "outcomes" TEXT,
    "challenges" TEXT,
    "status" "WorkPlanReportStatus" NOT NULL DEFAULT 'PENDING',
    "submitted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_plan_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "work_plans_owner_id_status_idx" ON "work_plans"("owner_id", "status");

-- CreateIndex
CREATE INDEX "work_plans_approver_id_status_idx" ON "work_plans"("approver_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "work_plan_reports_work_plan_id_submitted_by_key" ON "work_plan_reports"("work_plan_id", "submitted_by");

-- AddForeignKey
ALTER TABLE "work_plans" ADD CONSTRAINT "work_plans_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_plans" ADD CONSTRAINT "work_plans_approver_id_fkey" FOREIGN KEY ("approver_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_plan_entries" ADD CONSTRAINT "work_plan_entries_work_plan_id_fkey" FOREIGN KEY ("work_plan_id") REFERENCES "work_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_plan_entries" ADD CONSTRAINT "work_plan_entries_territory_id_fkey" FOREIGN KEY ("territory_id") REFERENCES "territories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_plan_entries" ADD CONSTRAINT "work_plan_entries_joint_user_id_fkey" FOREIGN KEY ("joint_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_plan_reports" ADD CONSTRAINT "work_plan_reports_work_plan_id_fkey" FOREIGN KEY ("work_plan_id") REFERENCES "work_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_plan_reports" ADD CONSTRAINT "work_plan_reports_submitted_by_fkey" FOREIGN KEY ("submitted_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
