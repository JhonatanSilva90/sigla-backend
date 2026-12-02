-- AlterTable
ALTER TABLE "License" ADD COLUMN     "assignedAnalystId" TEXT;

-- CreateIndex
CREATE INDEX "License_assignedAnalystId_idx" ON "License"("assignedAnalystId");

-- AddForeignKey
ALTER TABLE "License" ADD CONSTRAINT "License_assignedAnalystId_fkey" FOREIGN KEY ("assignedAnalystId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
