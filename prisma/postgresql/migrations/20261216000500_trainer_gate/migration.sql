-- No backfill or implicit opt-in. Preserve history across withdrawals and changes of staff.
BEGIN;
CREATE TABLE "TrainerGatePolicy" (
    "cohortId" TEXT NOT NULL,
    "project" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrainerGatePolicy_pkey" PRIMARY KEY ("cohortId", "project", "round", "revision")
);

CREATE TABLE "TrainerGateChange" (
    "enrollmentId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "teacherId" TEXT NOT NULL,
    "cohortId" TEXT NOT NULL,
    "project" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "policyRevision" INTEGER NOT NULL,
    "ownerId" TEXT,
    "ownerName" TEXT,
    "actorUserId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrainerGateChange_pkey" PRIMARY KEY ("enrollmentId", "revision")
);
CREATE INDEX "TrainerGateChange_ownerId_enrollmentId_idx" ON "TrainerGateChange"("ownerId", "enrollmentId");
COMMIT;
