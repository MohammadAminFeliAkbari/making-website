CREATE TYPE "CreditTransactionType" AS ENUM ('SIGNUP_BONUS', 'GENERATION_USAGE', 'ADMIN_ADJUSTMENT');

CREATE TYPE "AIUsageStatus" AS ENUM ('PENDING', 'COMPLETED', 'FAILED');

CREATE TABLE "Wallet" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "balance" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Wallet_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CreditTransaction" (
    "idempotencyKey" TEXT NOT NULL,
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "generationId" UUID,
    "amount" INTEGER NOT NULL,
    "type" "CreditTransactionType" NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditTransaction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AIUsage" (
    "id" UUID NOT NULL,
    "generationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL,
    "outputTokens" INTEGER NOT NULL,
    "cachedInputTokens" INTEGER NOT NULL DEFAULT 0,
    "totalTokens" INTEGER NOT NULL,
    "costUsd" DECIMAL(18,8) NOT NULL,
    "chargedCredits" INTEGER NOT NULL,
    "pricingVersion" TEXT NOT NULL,
    "status" "AIUsageStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIUsage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ModelPricing" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokenPrice" DECIMAL(18,10) NOT NULL,
    "outputTokenPrice" DECIMAL(18,10) NOT NULL,
    "cachedInputTokenPrice" DECIMAL(18,10) NOT NULL,
    "creditConversionRate" DECIMAL(18,8) NOT NULL,
    "pricingVersion" TEXT NOT NULL,

    CONSTRAINT "ModelPricing_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Wallet_userId_key" ON "Wallet"("userId");
CREATE UNIQUE INDEX "CreditTransaction_idempotencyKey_key" ON "CreditTransaction"("idempotencyKey");
CREATE UNIQUE INDEX "AIUsage_generationId_key" ON "AIUsage"("generationId");
CREATE UNIQUE INDEX "ModelPricing_provider_model_pricingVersion_key" ON "ModelPricing"("provider", "model", "pricingVersion");

CREATE INDEX "Wallet_userId_idx" ON "Wallet"("userId");
CREATE INDEX "CreditTransaction_userId_createdAt_idx" ON "CreditTransaction"("userId", "createdAt");
CREATE INDEX "CreditTransaction_generationId_idx" ON "CreditTransaction"("generationId");
CREATE INDEX "CreditTransaction_type_createdAt_idx" ON "CreditTransaction"("type", "createdAt");
CREATE INDEX "AIUsage_userId_createdAt_idx" ON "AIUsage"("userId", "createdAt");
CREATE INDEX "AIUsage_provider_model_pricingVersion_idx" ON "AIUsage"("provider", "model", "pricingVersion");
CREATE INDEX "AIUsage_status_createdAt_idx" ON "AIUsage"("status", "createdAt");
CREATE INDEX "ModelPricing_provider_model_idx" ON "ModelPricing"("provider", "model");
