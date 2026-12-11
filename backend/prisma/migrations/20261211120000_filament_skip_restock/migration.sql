-- AlterTable
ALTER TABLE "Filament" ADD COLUMN     "skipRestock" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "skipRestockAt" TIMESTAMP(3);
