-- CreateTable
CREATE TABLE "incentive_payouts" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "payment_mode" "PaymentMode" NOT NULL,
    "reference_number" TEXT,
    "notes" TEXT,
    "paid_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incentive_payouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "incentive_payouts_user_id_idx" ON "incentive_payouts"("user_id");

-- AddForeignKey
ALTER TABLE "incentive_payouts" ADD CONSTRAINT "incentive_payouts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incentive_payouts" ADD CONSTRAINT "incentive_payouts_paid_by_fkey" FOREIGN KEY ("paid_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
