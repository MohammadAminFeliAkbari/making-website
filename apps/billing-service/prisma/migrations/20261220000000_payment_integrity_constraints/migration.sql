-- Provider tokens/references identify one payment within a provider. Existing
-- duplicate non-null values must be resolved before this migration is applied.
CREATE UNIQUE INDEX "Payment_provider_authority_key"
  ON "Payment"("provider", "authority");
CREATE UNIQUE INDEX "Payment_provider_providerReference_key"
  ON "Payment"("provider", "providerReference");

-- A zero-price package is a one-time claim per user, even if a caller changes
-- their idempotency key. Paid packages remain purchasable more than once.
CREATE UNIQUE INDEX "Payment_free_claim_once_key"
  ON "Payment"("userId", "packageId")
  WHERE "provider" = 'free' AND "status" = 'PAID' AND "packageId" IS NOT NULL;

-- Historical usage settlement could leave debt balances. Preserve those ledger
-- totals; application writes now use conditional debits to prevent new debt.

ALTER TABLE "CreditPackage"
  ADD CONSTRAINT "CreditPackage_creditAmount_positive_check" CHECK ("creditAmount" > 0),
  ADD CONSTRAINT "CreditPackage_price_nonnegative_check" CHECK ("price" >= 0);
ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_creditAmount_positive_check" CHECK ("creditAmount" > 0),
  ADD CONSTRAINT "Payment_amount_nonnegative_check" CHECK ("amount" >= 0);
