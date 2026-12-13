/*
  Warnings:

  - You are about to drop the `CustomerConfirmation` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the column `response` on the `WhatsAppMessage` table. All the data in the column will be lost.

*/
-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "CustomerConfirmation";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "AiRiskAnalysis" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "shipmentId" TEXT,
    "riskScore" INTEGER NOT NULL,
    "riskLevel" TEXT NOT NULL,
    "confidence" INTEGER NOT NULL,
    "deliveryOutlook" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "signals" TEXT NOT NULL DEFAULT '[]',
    "recommendations" TEXT NOT NULL DEFAULT '[]',
    "model" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "latencyMs" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiRiskAnalysis_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiRiskAnalysis_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_WhatsAppMessage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shipmentId" TEXT,
    "phone" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "metaMessageId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WhatsAppMessage_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_WhatsAppMessage" ("body", "createdAt", "direction", "id", "kind", "metaMessageId", "phone", "shipmentId") SELECT "body", "createdAt", "direction", "id", "kind", "metaMessageId", "phone", "shipmentId" FROM "WhatsAppMessage";
DROP TABLE "WhatsAppMessage";
ALTER TABLE "new_WhatsAppMessage" RENAME TO "WhatsAppMessage";
CREATE INDEX "WhatsAppMessage_phone_direction_idx" ON "WhatsAppMessage"("phone", "direction");
CREATE INDEX "WhatsAppMessage_shipmentId_createdAt_idx" ON "WhatsAppMessage"("shipmentId", "createdAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "AiRiskAnalysis_orderId_createdAt_idx" ON "AiRiskAnalysis"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "AiRiskAnalysis_shipmentId_createdAt_idx" ON "AiRiskAnalysis"("shipmentId", "createdAt");
