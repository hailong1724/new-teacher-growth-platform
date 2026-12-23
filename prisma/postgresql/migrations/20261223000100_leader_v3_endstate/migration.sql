-- Additive end-state fields. Existing records keep their original scores and stay valid.
BEGIN;
ALTER TABLE "MentorshipLog" ADD COLUMN "unitTopic" TEXT NOT NULL DEFAULT '';
ALTER TABLE "MentorshipLog" ADD COLUMN "rubricScoresJson" TEXT NOT NULL DEFAULT '';
ALTER TABLE "MentorshipLog" ADD COLUMN "studyReflection" TEXT NOT NULL DEFAULT '';

ALTER TABLE "TeachingMetrics" ADD COLUMN "classCount" INTEGER;
ALTER TABLE "TeachingMetrics" ADD COLUMN "campusCount" INTEGER;
ALTER TABLE "TeachingMetrics" ADD COLUMN "commuteCampuses" TEXT NOT NULL DEFAULT '';
ALTER TABLE "TeachingMetrics" ADD COLUMN "longRenewalRate" DOUBLE PRECISION;
ALTER TABLE "TeachingMetrics" ADD COLUMN "shortToLongRate" DOUBLE PRECISION;

CREATE TABLE "ProjectAnnualTarget" (
    "id" TEXT NOT NULL,
    "project" TEXT NOT NULL,
    "fiscalYear" INTEGER NOT NULL,
    "hiringTargetCount" INTEGER NOT NULL DEFAULT 0,
    "currentStagePlanPct" INTEGER NOT NULL DEFAULT 50,
    "targetOnboardRate" DOUBLE PRECISION,
    "targetRetention90" DOUBLE PRECISION,
    "targetChurnRate" DOUBLE PRECISION,
    "yoyOnboardCount" INTEGER,
    "yoyRetention90" DOUBLE PRECISION,
    "yoyRenewalRate" DOUBLE PRECISION,
    "prevMonthRetention90" DOUBLE PRECISION,
    "prevPeriodLabel" TEXT NOT NULL DEFAULT '',
    "updatedBy" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectAnnualTarget_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProjectAnnualTarget_project_fiscalYear_key" ON "ProjectAnnualTarget"("project", "fiscalYear");
CREATE INDEX "ProjectAnnualTarget_fiscalYear_idx" ON "ProjectAnnualTarget"("fiscalYear");
COMMIT;
