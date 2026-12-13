-- AlterTable
ALTER TABLE "Shipment" ADD COLUMN "otpChannel" TEXT;
ALTER TABLE "Shipment" ADD COLUMN "otpError" TEXT;
ALTER TABLE "Shipment" ADD COLUMN "otpSentAt" DATETIME;
