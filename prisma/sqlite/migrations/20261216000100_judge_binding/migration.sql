-- Existing names are historical labels, not verified account identities. Never backfill from names.
BEGIN;
ALTER TABLE "FinalExamRecord" ADD COLUMN "judgeId" TEXT;
ALTER TABLE "FinalExamRecord" ADD COLUMN "cohortId" TEXT;
ALTER TABLE "ContestScore" ADD COLUMN "judgeId" TEXT;
CREATE UNIQUE INDEX "FinalExamRecord_teacherId_cohortId_round_judgeId_key"
    ON "FinalExamRecord"("teacherId", "cohortId", "round", "judgeId");
CREATE UNIQUE INDEX "ContestScore_campId_teacherId_judgeId_key"
    ON "ContestScore"("campId", "teacherId", "judgeId");
DROP INDEX "ContestScore_campId_teacherId_judgeName_key";
COMMIT;
