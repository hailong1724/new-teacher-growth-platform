-- Offline only: use scripts/prepare-sqlite-upgrade.py on a stopped copy of the legacy
-- SQLite database. Do not wrap this script in another transaction: FK checks must be
-- disabled BEFORE BEGIN, otherwise DROP TABLE would cascade to existing child rows.
PRAGMA foreign_keys=OFF;
BEGIN IMMEDIATE;
CREATE TEMP TABLE "_kt_intake_guard" ("ok" INTEGER NOT NULL CHECK ("ok" = 1));
INSERT OR ROLLBACK INTO "_kt_intake_guard" SELECT
    (SELECT foreign_keys FROM pragma_foreign_keys) = 0
    AND NOT EXISTS (SELECT 1 FROM pragma_foreign_key_check)
    AND (SELECT "notnull" FROM pragma_table_info('TeacherProfile') WHERE name = 'isLocal') = 1
    AND (SELECT "notnull" FROM pragma_table_info('AssessmentRecord') WHERE name = 'gpiBaseScore') = 1;

CREATE TABLE "new_TeacherProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "candidateCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gender" TEXT NOT NULL,
    "age" INTEGER NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "hometown" TEXT NOT NULL,
    "isLocal" BOOLEAN,
    "residenceArea" TEXT NOT NULL DEFAULT '',
    "targetCampus" TEXT NOT NULL DEFAULT '',
    "university" TEXT NOT NULL,
    "schoolTag" TEXT NOT NULL,
    "education" TEXT NOT NULL,
    "isHighQualityEdu" BOOLEAN NOT NULL DEFAULT false,
    "major" TEXT NOT NULL,
    "majorCategory" TEXT NOT NULL,
    "graduationYear" INTEGER NOT NULL,
    "isUngraduated" BOOLEAN NOT NULL DEFAULT false,
    "certStatus" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "expectedSalary" TEXT NOT NULL DEFAULT '8K-10K',
    "hasCivilServicePlan" BOOLEAN,
    "priorBackground" TEXT NOT NULL DEFAULT '',
    "commStyleSummary" TEXT NOT NULL DEFAULT '',
    "stage" TEXT NOT NULL,
    "campStatus" TEXT NOT NULL DEFAULT '已报到',
    "trainingRound" INTEGER NOT NULL DEFAULT 1,
    "admissionGate" TEXT NOT NULL DEFAULT '',
    "hrVerifiedBy" TEXT NOT NULL DEFAULT '',
    "hrVerifiedAt" TEXT,
    "hrVerifyNote" TEXT NOT NULL DEFAULT '',
    "specialExamOverride" BOOLEAN NOT NULL DEFAULT false,
    "specialExamOverrideReason" TEXT NOT NULL DEFAULT '',
    "pendingTransferProject" TEXT NOT NULL DEFAULT '',
    "transferRequestedBy" TEXT NOT NULL DEFAULT '',
    "transferRequestNote" TEXT NOT NULL DEFAULT '',
    "project" TEXT NOT NULL,
    "classRole" TEXT NOT NULL DEFAULT '主班',
    "contractType" TEXT NOT NULL DEFAULT '正式',
    "mentorId" TEXT,
    "mentorName" TEXT NOT NULL DEFAULT '',
    "trainerName" TEXT NOT NULL DEFAULT '',
    "supervisorName" TEXT NOT NULL DEFAULT '',
    "poolExitDate" TEXT,
    "onboardDate" TEXT,
    "onboardWeeks" INTEGER NOT NULL DEFAULT 0,
    "isExcellent" BOOLEAN NOT NULL DEFAULT false,
    "drawGroup" TEXT NOT NULL DEFAULT '素养综合组',
    "drawOrder" INTEGER,
    "finalDecisionStatus" TEXT NOT NULL DEFAULT '待定',
    "finalDecisionBy" TEXT NOT NULL DEFAULT '',
    "finalDecisionNote" TEXT NOT NULL DEFAULT '',
    "finalDecisionAt" TEXT,
    "cohortId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TeacherProfile_mentorId_fkey" FOREIGN KEY ("mentorId") REFERENCES "MentorProfile" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "TeacherProfile_cohortId_fkey" FOREIGN KEY ("cohortId") REFERENCES "Cohort" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
-- Abort rather than discard an unrecognized column or copy a missing column as text.
INSERT OR ROLLBACK INTO "_kt_intake_guard" SELECT
    NOT EXISTS (SELECT name FROM pragma_table_xinfo('TeacherProfile') EXCEPT SELECT name FROM pragma_table_xinfo('new_TeacherProfile'))
    AND NOT EXISTS (SELECT name FROM pragma_table_xinfo('new_TeacherProfile') EXCEPT SELECT name FROM pragma_table_xinfo('TeacherProfile'));
INSERT INTO "new_TeacherProfile" ("admissionGate", "age", "campStatus", "candidateCode", "certStatus", "channel", "classRole", "cohortId", "commStyleSummary", "contractType", "createdAt", "drawGroup", "drawOrder", "education", "email", "expectedSalary", "finalDecisionAt", "finalDecisionBy", "finalDecisionNote", "finalDecisionStatus", "gender", "graduationYear", "hasCivilServicePlan", "hometown", "hrVerifiedAt", "hrVerifiedBy", "hrVerifyNote", "id", "isExcellent", "isHighQualityEdu", "isLocal", "isUngraduated", "major", "majorCategory", "mentorId", "mentorName", "name", "onboardDate", "onboardWeeks", "pendingTransferProject", "phone", "poolExitDate", "priorBackground", "project", "residenceArea", "schoolTag", "specialExamOverride", "specialExamOverrideReason", "stage", "supervisorName", "targetCampus", "trainerName", "trainingRound", "transferRequestNote", "transferRequestedBy", "university", "updatedAt") SELECT "admissionGate", "age", "campStatus", "candidateCode", "certStatus", "channel", "classRole", "cohortId", "commStyleSummary", "contractType", "createdAt", "drawGroup", "drawOrder", "education", "email", "expectedSalary", "finalDecisionAt", "finalDecisionBy", "finalDecisionNote", "finalDecisionStatus", "gender", "graduationYear", "hasCivilServicePlan", "hometown", "hrVerifiedAt", "hrVerifiedBy", "hrVerifyNote", "id", "isExcellent", "isHighQualityEdu", "isLocal", "isUngraduated", "major", "majorCategory", "mentorId", "mentorName", "name", "onboardDate", "onboardWeeks", "pendingTransferProject", "phone", "poolExitDate", "priorBackground", "project", "residenceArea", "schoolTag", "specialExamOverride", "specialExamOverrideReason", "stage", "supervisorName", "targetCampus", "trainerName", "trainingRound", "transferRequestNote", "transferRequestedBy", "university", "updatedAt" FROM "TeacherProfile";
INSERT OR ROLLBACK INTO "_kt_intake_guard" SELECT
    (SELECT COUNT(*) FROM "TeacherProfile") = (SELECT COUNT(*) FROM "new_TeacherProfile");
DROP TABLE "TeacherProfile";
ALTER TABLE "new_TeacherProfile" RENAME TO "TeacherProfile";
CREATE UNIQUE INDEX "TeacherProfile_candidateCode_key" ON "TeacherProfile"("candidateCode");
CREATE TABLE "new_AssessmentRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teacherId" TEXT NOT NULL,
    "firstInterviewer" TEXT NOT NULL,
    "firstInterviewDate" TEXT NOT NULL,
    "firstSubjectPass" BOOLEAN,
    "firstLearningPass" BOOLEAN,
    "firstPersonalityPass" BOOLEAN,
    "firstExpressionPass" BOOLEAN,
    "firstCulturePass" BOOLEAN,
    "firstServicePass" BOOLEAN,
    "firstInterviewNotes" TEXT NOT NULL DEFAULT '',
    "interviewPdfName" TEXT NOT NULL DEFAULT '',
    "interviewPdfKey" TEXT NOT NULL DEFAULT '',
    "secondInterviewer" TEXT NOT NULL,
    "secondInterviewDate" TEXT NOT NULL,
    "secondContent" TEXT NOT NULL DEFAULT '',
    "secondForm" TEXT NOT NULL DEFAULT '',
    "secondState" TEXT NOT NULL DEFAULT '',
    "gpiPdfName" TEXT NOT NULL DEFAULT '',
    "gpiPdfKey" TEXT NOT NULL DEFAULT '',
    "gpiRecommendation" TEXT NOT NULL,
    "gpiRiskLevel" TEXT NOT NULL,
    "gpiBaseScore" REAL,
    "gpiStressScore" REAL,
    "gpiWillpowerScore" REAL,
    "gpiEmpathyScore" REAL,
    "gpiLearningScore" REAL,
    "gpiRiskDetailsJson" TEXT NOT NULL,
    "gpiCompetencyJson" TEXT NOT NULL,
    "gpiValuesJson" TEXT NOT NULL,
    CONSTRAINT "AssessmentRecord_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
-- Abort rather than discard an unrecognized column or copy a missing column as text.
INSERT OR ROLLBACK INTO "_kt_intake_guard" SELECT
    NOT EXISTS (SELECT name FROM pragma_table_xinfo('AssessmentRecord') EXCEPT SELECT name FROM pragma_table_xinfo('new_AssessmentRecord'))
    AND NOT EXISTS (SELECT name FROM pragma_table_xinfo('new_AssessmentRecord') EXCEPT SELECT name FROM pragma_table_xinfo('AssessmentRecord'));
INSERT INTO "new_AssessmentRecord" ("firstCulturePass", "firstExpressionPass", "firstInterviewDate", "firstInterviewNotes", "firstInterviewer", "firstLearningPass", "firstPersonalityPass", "firstServicePass", "firstSubjectPass", "gpiBaseScore", "gpiCompetencyJson", "gpiEmpathyScore", "gpiLearningScore", "gpiPdfKey", "gpiPdfName", "gpiRecommendation", "gpiRiskDetailsJson", "gpiRiskLevel", "gpiStressScore", "gpiValuesJson", "gpiWillpowerScore", "id", "interviewPdfKey", "interviewPdfName", "secondContent", "secondForm", "secondInterviewDate", "secondInterviewer", "secondState", "teacherId") SELECT "firstCulturePass", "firstExpressionPass", "firstInterviewDate", "firstInterviewNotes", "firstInterviewer", "firstLearningPass", "firstPersonalityPass", "firstServicePass", "firstSubjectPass", "gpiBaseScore", "gpiCompetencyJson", "gpiEmpathyScore", "gpiLearningScore", "gpiPdfKey", "gpiPdfName", "gpiRecommendation", "gpiRiskDetailsJson", "gpiRiskLevel", "gpiStressScore", "gpiValuesJson", "gpiWillpowerScore", "id", "interviewPdfKey", "interviewPdfName", "secondContent", "secondForm", "secondInterviewDate", "secondInterviewer", "secondState", "teacherId" FROM "AssessmentRecord";
INSERT OR ROLLBACK INTO "_kt_intake_guard" SELECT
    (SELECT COUNT(*) FROM "AssessmentRecord") = (SELECT COUNT(*) FROM "new_AssessmentRecord");
DROP TABLE "AssessmentRecord";
ALTER TABLE "new_AssessmentRecord" RENAME TO "AssessmentRecord";
CREATE UNIQUE INDEX "AssessmentRecord_teacherId_key" ON "AssessmentRecord"("teacherId");

INSERT OR ROLLBACK INTO "_kt_intake_guard" SELECT NOT EXISTS (SELECT 1 FROM pragma_foreign_key_check);
DROP TABLE temp."_kt_intake_guard";
COMMIT;
PRAGMA foreign_keys=ON;
