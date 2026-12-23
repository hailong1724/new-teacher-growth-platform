-- intake_unknown: missing input stays unknown
ALTER TABLE "TeacherProfile" ALTER COLUMN "isLocal" DROP NOT NULL, ALTER COLUMN "isLocal" DROP DEFAULT;
ALTER TABLE "TeacherProfile" ALTER COLUMN "hasCivilServicePlan" DROP NOT NULL, ALTER COLUMN "hasCivilServicePlan" DROP DEFAULT;
ALTER TABLE "AssessmentRecord" ALTER COLUMN "firstSubjectPass" DROP NOT NULL, ALTER COLUMN "firstSubjectPass" DROP DEFAULT;
ALTER TABLE "AssessmentRecord" ALTER COLUMN "firstLearningPass" DROP NOT NULL, ALTER COLUMN "firstLearningPass" DROP DEFAULT;
ALTER TABLE "AssessmentRecord" ALTER COLUMN "firstPersonalityPass" DROP NOT NULL, ALTER COLUMN "firstPersonalityPass" DROP DEFAULT;
ALTER TABLE "AssessmentRecord" ALTER COLUMN "firstExpressionPass" DROP NOT NULL, ALTER COLUMN "firstExpressionPass" DROP DEFAULT;
ALTER TABLE "AssessmentRecord" ALTER COLUMN "firstCulturePass" DROP NOT NULL, ALTER COLUMN "firstCulturePass" DROP DEFAULT;
ALTER TABLE "AssessmentRecord" ALTER COLUMN "firstServicePass" DROP NOT NULL, ALTER COLUMN "firstServicePass" DROP DEFAULT;
ALTER TABLE "AssessmentRecord" ALTER COLUMN "gpiBaseScore" DROP NOT NULL;
ALTER TABLE "AssessmentRecord" ALTER COLUMN "gpiStressScore" DROP NOT NULL;
ALTER TABLE "AssessmentRecord" ALTER COLUMN "gpiWillpowerScore" DROP NOT NULL;
ALTER TABLE "AssessmentRecord" ALTER COLUMN "gpiEmpathyScore" DROP NOT NULL;
ALTER TABLE "AssessmentRecord" ALTER COLUMN "gpiLearningScore" DROP NOT NULL;
ALTER TABLE "AssessmentRecord" ALTER COLUMN "secondContent" SET DEFAULT '';
ALTER TABLE "AssessmentRecord" ALTER COLUMN "secondForm" SET DEFAULT '';
ALTER TABLE "AssessmentRecord" ALTER COLUMN "secondState" SET DEFAULT '';
-- judge_binding
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='FinalExamRecord' AND column_name='judgeId') THEN ALTER TABLE "FinalExamRecord" ADD COLUMN "judgeId" TEXT; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='FinalExamRecord' AND column_name='cohortId') THEN ALTER TABLE "FinalExamRecord" ADD COLUMN "cohortId" TEXT; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='ContestScore' AND column_name='judgeId') THEN ALTER TABLE "ContestScore" ADD COLUMN "judgeId" TEXT; END IF; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "FinalExamRecord_teacherId_cohortId_round_judgeId_key" ON "FinalExamRecord"("teacherId","cohortId","round","judgeId");
CREATE UNIQUE INDEX IF NOT EXISTS "ContestScore_campId_teacherId_judgeId_key" ON "ContestScore"("campId","teacherId","judgeId");
DROP INDEX IF EXISTS "ContestScore_campId_teacherId_judgeName_key";
-- preservice_trainer
CREATE TABLE IF NOT EXISTS "PreServiceTrainerChange" ("enrollmentId" TEXT NOT NULL,"revision" INTEGER NOT NULL,"teacherId" TEXT NOT NULL,"cohortId" TEXT NOT NULL,"round" INTEGER NOT NULL,"project" TEXT NOT NULL,"classRole" TEXT NOT NULL,"previousTrainerUserId" TEXT,"previousTrainerName" TEXT,"trainerUserId" TEXT,"trainerName" TEXT,"actorUserId" TEXT NOT NULL,"actorName" TEXT NOT NULL,"reason" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "PreServiceTrainerChange_pkey" PRIMARY KEY ("enrollmentId","revision"));
CREATE INDEX IF NOT EXISTS "PreServiceTrainerChange_trainerUserId_enrollmentId_idx" ON "PreServiceTrainerChange"("trainerUserId","enrollmentId");
-- staff_identity
CREATE TABLE IF NOT EXISTS "StaffIdentityBinding" ("userId" TEXT NOT NULL,"revision" INTEGER NOT NULL,"activeUserId" TEXT,"activeDigest" TEXT,"event" TEXT NOT NULL,"actorUserId" TEXT NOT NULL,"actorName" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "StaffIdentityBinding_pkey" PRIMARY KEY ("userId","revision"));
CREATE UNIQUE INDEX IF NOT EXISTS "StaffIdentityBinding_activeUserId_key" ON "StaffIdentityBinding"("activeUserId");
CREATE UNIQUE INDEX IF NOT EXISTS "StaffIdentityBinding_activeDigest_key" ON "StaffIdentityBinding"("activeDigest");
-- role_projects
CREATE TABLE IF NOT EXISTS "RoleProjectPolicy" ("userId" TEXT NOT NULL,"roleProjectsJson" TEXT NOT NULL,CONSTRAINT "RoleProjectPolicy_pkey" PRIMARY KEY ("userId"));
-- trainer_gate
CREATE TABLE IF NOT EXISTS "TrainerGatePolicy" ("cohortId" TEXT NOT NULL,"project" TEXT NOT NULL,"round" INTEGER NOT NULL,"revision" INTEGER NOT NULL,"enabled" BOOLEAN NOT NULL,"actorUserId" TEXT NOT NULL,"actorName" TEXT NOT NULL,"reason" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "TrainerGatePolicy_pkey" PRIMARY KEY ("cohortId","project","round","revision"));
CREATE TABLE IF NOT EXISTS "TrainerGateChange" ("enrollmentId" TEXT NOT NULL,"revision" INTEGER NOT NULL,"teacherId" TEXT NOT NULL,"cohortId" TEXT NOT NULL,"project" TEXT NOT NULL,"round" INTEGER NOT NULL,"policyRevision" INTEGER NOT NULL,"ownerId" TEXT,"ownerName" TEXT,"actorUserId" TEXT NOT NULL,"actorName" TEXT NOT NULL,"reason" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "TrainerGateChange_pkey" PRIMARY KEY ("enrollmentId","revision"));
CREATE INDEX IF NOT EXISTS "TrainerGateChange_ownerId_enrollmentId_idx" ON "TrainerGateChange"("ownerId","enrollmentId");
