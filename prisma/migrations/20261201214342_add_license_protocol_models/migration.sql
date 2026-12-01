-- CreateEnum
CREATE TYPE "LicenseStatus" AS ENUM ('PROTOCOLADO', 'LICENCIADA', 'VENCIDA', 'EM_ANDAMENTO', 'NOTIFICACAO_PENDENCIAS', 'VISTORIA', 'A_VENCER');

-- CreateTable
CREATE TABLE "License" (
    "id" TEXT NOT NULL,
    "processo" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "empreendimento" TEXT NOT NULL,
    "tipoLicenca" TEXT NOT NULL,
    "status" "LicenseStatus" NOT NULL DEFAULT 'PROTOCOLADO',
    "dataProtocolo" DATE NOT NULL,
    "descricao" TEXT NOT NULL DEFAULT '',
    "protocolOwnerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "License_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LicenseDocument" (
    "id" TEXT NOT NULL,
    "licenseId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LicenseDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "License_processo_key" ON "License"("processo");

-- CreateIndex
CREATE INDEX "License_protocolOwnerId_createdAt_idx" ON "License"("protocolOwnerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LicenseDocument_storageKey_key" ON "LicenseDocument"("storageKey");

-- CreateIndex
CREATE INDEX "LicenseDocument_licenseId_idx" ON "LicenseDocument"("licenseId");

-- AddForeignKey
ALTER TABLE "License" ADD CONSTRAINT "License_protocolOwnerId_fkey" FOREIGN KEY ("protocolOwnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenseDocument" ADD CONSTRAINT "LicenseDocument_licenseId_fkey" FOREIGN KEY ("licenseId") REFERENCES "License"("id") ON DELETE CASCADE ON UPDATE CASCADE;
