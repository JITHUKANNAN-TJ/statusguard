/*
  Warnings:

  - Added the required column `pinHash` to the `Rider` table without a default value. This is not possible if the table is not empty.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Rider" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "employeeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "deviceFingerprint" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "reliabilityScore" REAL NOT NULL DEFAULT 100
);
INSERT INTO "new_Rider" ("active", "deviceFingerprint", "employeeId", "id", "name", "phone", "reliabilityScore") SELECT "active", "deviceFingerprint", "employeeId", "id", "name", "phone", "reliabilityScore" FROM "Rider";
DROP TABLE "Rider";
ALTER TABLE "new_Rider" RENAME TO "Rider";
CREATE UNIQUE INDEX "Rider_employeeId_key" ON "Rider"("employeeId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
