-- CreateEnum
CREATE TYPE "IncentiveSourceType" AS ENUM ('PAYMENT_COLLECTED');

-- CreateTable
CREATE TABLE "incentive_transactions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "source_type" "IncentiveSourceType" NOT NULL,
    "payment_id" TEXT NOT NULL,
    "base_amount" DECIMAL(12,2) NOT NULL,
    "rate" DECIMAL(5,2) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "month" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incentive_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "incentive_transactions_payment_id_key" ON "incentive_transactions"("payment_id");

-- CreateIndex
CREATE INDEX "incentive_transactions_user_id_year_month_idx" ON "incentive_transactions"("user_id", "year", "month");

-- AddForeignKey
ALTER TABLE "incentive_transactions" ADD CONSTRAINT "incentive_transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incentive_transactions" ADD CONSTRAINT "incentive_transactions_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
