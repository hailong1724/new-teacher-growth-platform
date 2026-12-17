-- Never infer assignments from legacy names. No cascading foreign keys: withdrawals and account deletion must preserve revisions.
BEGIN;
-- CreateTable
CREATE TABLE "PreServiceTrainerChange" (
    "enrollmentId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "teacherId" TEXT NOT NULL,
    "cohortId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "project" TEXT NOT NULL,
    "classRole" TEXT NOT NULL,
    "previousTrainerUserId" TEXT,
    "previousTrainerName" TEXT,
    "trainerUserId" TEXT,
    "trainerName" TEXT,
    "actorUserId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PreServiceTrainerChange_pkey" PRIMARY KEY ("enrollmentId","revision")
);

-- CreateIndex
CREATE INDEX "PreServiceTrainerChange_trainerUserId_enrollmentId_idx" ON "PreServiceTrainerChange"("trainerUserId", "enrollmentId");

COMMIT;
