-- CreateTable
CREATE TABLE "LicenseIssuance" (
    "id" TEXT NOT NULL,
    "licenseId" TEXT NOT NULL,
    "issuedById" TEXT NOT NULL,
    "numeroControle" TEXT NOT NULL,
    "dataEmissao" DATE NOT NULL,
    "validade" DATE NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LicenseIssuance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LicenseIssuance_licenseId_key" ON "LicenseIssuance"("licenseId");

-- CreateIndex
CREATE UNIQUE INDEX "LicenseIssuance_numeroControle_key" ON "LicenseIssuance"("numeroControle");

-- CreateIndex
CREATE UNIQUE INDEX "LicenseIssuance_storageKey_key" ON "LicenseIssuance"("storageKey");

-- CreateIndex
CREATE INDEX "LicenseIssuance_issuedById_createdAt_idx" ON "LicenseIssuance"("issuedById", "createdAt");

-- AddForeignKey
ALTER TABLE "LicenseIssuance" ADD CONSTRAINT "LicenseIssuance_licenseId_fkey" FOREIGN KEY ("licenseId") REFERENCES "License"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenseIssuance" ADD CONSTRAINT "LicenseIssuance_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
