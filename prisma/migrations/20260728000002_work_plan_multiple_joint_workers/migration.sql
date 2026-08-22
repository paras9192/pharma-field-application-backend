-- Support multiple joint workers per work-plan entry: replace the single
-- work_plan_entries.joint_user_id with a work_plan_entry_joints join table.

-- CreateTable
CREATE TABLE "work_plan_entry_joints" (
    "id" TEXT NOT NULL,
    "work_plan_entry_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_plan_entry_joints_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "work_plan_entry_joints_work_plan_entry_id_user_id_key" ON "work_plan_entry_joints"("work_plan_entry_id", "user_id");

-- AddForeignKey
ALTER TABLE "work_plan_entry_joints" ADD CONSTRAINT "work_plan_entry_joints_work_plan_entry_id_fkey" FOREIGN KEY ("work_plan_entry_id") REFERENCES "work_plan_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_plan_entry_joints" ADD CONSTRAINT "work_plan_entry_joints_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Migrate existing single joint workers into the join table
INSERT INTO "work_plan_entry_joints" ("id", "work_plan_entry_id", "user_id")
SELECT gen_random_uuid()::text, "id", "joint_user_id"
FROM "work_plan_entries"
WHERE "joint_user_id" IS NOT NULL;

-- DropForeignKey + DropColumn (old single joint worker)
ALTER TABLE "work_plan_entries" DROP CONSTRAINT IF EXISTS "work_plan_entries_joint_user_id_fkey";
ALTER TABLE "work_plan_entries" DROP COLUMN "joint_user_id";
