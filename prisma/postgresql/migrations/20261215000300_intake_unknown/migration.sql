-- Missing input stays unknown on new records; never infer the meaning of old values.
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
