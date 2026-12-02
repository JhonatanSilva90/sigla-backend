-- AlterTable
ALTER TABLE "LicenseTramitation" ADD COLUMN     "statusAnterior" "LicenseStatus",
ADD COLUMN     "statusNovo" "LicenseStatus";

-- CreateTable
CREATE TABLE "LicenseInspection" (
    "id" TEXT NOT NULL,
    "licenseId" TEXT NOT NULL,
    "analystId" TEXT NOT NULL,
    "technicalOpinionId" TEXT NOT NULL,
    "inspectionDate" DATE NOT NULL,
    "approved" BOOLEAN NOT NULL,
    "observations" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LicenseInspection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LicenseInspection_licenseId_createdAt_idx" ON "LicenseInspection"("licenseId", "createdAt");

-- CreateIndex
CREATE INDEX "LicenseInspection_analystId_createdAt_idx" ON "LicenseInspection"("analystId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LicenseInspection_technicalOpinionId_key" ON "LicenseInspection"("technicalOpinionId");

-- AddForeignKey
ALTER TABLE "LicenseInspection" ADD CONSTRAINT "LicenseInspection_licenseId_fkey" FOREIGN KEY ("licenseId") REFERENCES "License"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenseInspection" ADD CONSTRAINT "LicenseInspection_analystId_fkey" FOREIGN KEY ("analystId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenseInspection" ADD CONSTRAINT "LicenseInspection_technicalOpinionId_fkey" FOREIGN KEY ("technicalOpinionId") REFERENCES "TechnicalOpinion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
