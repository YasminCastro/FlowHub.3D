-- AlterTable
ALTER TABLE "Filament" ADD COLUMN     "spoolPercent" INTEGER NOT NULL DEFAULT 100;

-- Os carretéis já marcados ganham uma % aproximada do nível.
UPDATE "Filament" SET "spoolPercent" = 20 WHERE "spoolLevel" = 'LOW';
UPDATE "Filament" SET "spoolPercent" = 0 WHERE "spoolLevel" = 'FINISHED';
