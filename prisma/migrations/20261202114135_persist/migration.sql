-- CreateEnum
CREATE TYPE "OpinionConclusion" AS ENUM ('FAVORABLE', 'UNFAVORABLE', 'CONDITIONAL');

-- CreateTable
CREATE TABLE "TechnicalOpinion" (
    "id" TEXT NOT NULL,
    "licenseId" TEXT NOT NULL,
    "analystId" TEXT NOT NULL,
    "requesterName" TEXT NOT NULL,
    "opinionDate" DATE NOT NULL,
    "conclusion" "OpinionConclusion" NOT NULL,
    "justification" TEXT NOT NULL,
    "observations" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TechnicalOpinion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LicenseTramitation" (
    "id" TEXT NOT NULL,
    "licenseId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "descricao" TEXT NOT NULL,
    "orgao" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LicenseTramitation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TechnicalOpinion_licenseId_createdAt_idx" ON "TechnicalOpinion"("licenseId", "createdAt");

-- CreateIndex
CREATE INDEX "TechnicalOpinion_analystId_createdAt_idx" ON "TechnicalOpinion"("analystId", "createdAt");

-- CreateIndex
CREATE INDEX "LicenseTramitation_licenseId_createdAt_idx" ON "LicenseTramitation"("licenseId", "createdAt");

-- CreateIndex
CREATE INDEX "LicenseTramitation_actorId_createdAt_idx" ON "LicenseTramitation"("actorId", "createdAt");

-- AddForeignKey
ALTER TABLE "TechnicalOpinion" ADD CONSTRAINT "TechnicalOpinion_licenseId_fkey" FOREIGN KEY ("licenseId") REFERENCES "License"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TechnicalOpinion" ADD CONSTRAINT "TechnicalOpinion_analystId_fkey" FOREIGN KEY ("analystId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenseTramitation" ADD CONSTRAINT "LicenseTramitation_licenseId_fkey" FOREIGN KEY ("licenseId") REFERENCES "License"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenseTramitation" ADD CONSTRAINT "LicenseTramitation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
