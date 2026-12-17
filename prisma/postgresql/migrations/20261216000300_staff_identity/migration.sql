-- No account creation, no lookup or backfill from historical labels.
BEGIN;
-- CreateTable
CREATE TABLE "StaffIdentityBinding" (
    "userId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "activeUserId" TEXT,
    "activeDigest" TEXT,
    "event" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffIdentityBinding_pkey" PRIMARY KEY ("userId","revision")
);

-- CreateIndex
CREATE UNIQUE INDEX "StaffIdentityBinding_activeUserId_key" ON "StaffIdentityBinding"("activeUserId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffIdentityBinding_activeDigest_key" ON "StaffIdentityBinding"("activeDigest");

COMMIT;
