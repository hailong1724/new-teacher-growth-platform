-- V4 overhaul additive migration (PostgreSQL).
-- Existing records remain untouched and valid. New tables stay empty until runtime/seed initialization.
BEGIN;

CREATE TABLE "RubricTemplateFamily" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "scene" TEXT NOT NULL,
    "project" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RubricTemplateFamily_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RubricTemplateFamily_code_key" ON "RubricTemplateFamily"("code");

CREATE TABLE "RubricTemplateVersion" (
    "id" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "itemsJson" TEXT NOT NULL,
    "sectionsJson" TEXT NOT NULL,
    "gradeMode" TEXT NOT NULL DEFAULT 'pct',
    "gradeBandsJson" TEXT NOT NULL,
    "alertThresholdPct" DOUBLE PRECISION NOT NULL DEFAULT 60,
    "publicMode" TEXT NOT NULL DEFAULT 'band_and_focus',
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "createdBy" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RubricTemplateVersion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RubricTemplateVersion_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "RubricTemplateFamily" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RubricTemplateVersion_familyId_version_key" ON "RubricTemplateVersion"("familyId", "version");

CREATE TABLE "RubricDefaultBinding" (
    "id" TEXT NOT NULL,
    "scene" TEXT NOT NULL,
    "project" TEXT NOT NULL DEFAULT '',
    "courseLevel" TEXT NOT NULL DEFAULT '',
    "templateVersionId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RubricDefaultBinding_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RubricDefaultBinding_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "RubricTemplateVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RubricDefaultBinding_scene_project_courseLevel_key" ON "RubricDefaultBinding"("scene", "project", "courseLevel");

CREATE TABLE "RehearsalEvaluationSession" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sessionDate" TEXT NOT NULL,
    "project" TEXT NOT NULL DEFAULT '',
    "reviewerName" TEXT NOT NULL DEFAULT '',
    "importedBy" TEXT NOT NULL DEFAULT '',
    "templateVersionId" TEXT,
    "sessionReflection" TEXT NOT NULL DEFAULT '',
    "sourceFileHash" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RehearsalEvaluationSession_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RehearsalEvaluationSession_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "RubricTemplateVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "QualityInspectionSession" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "inspectionDate" TEXT NOT NULL,
    "campus" TEXT NOT NULL DEFAULT '',
    "venue" TEXT NOT NULL DEFAULT '',
    "scene" TEXT NOT NULL DEFAULT 'inspection',
    "templateVersionId" TEXT,
    "organizerName" TEXT NOT NULL DEFAULT '',
    "importedBy" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT '已导入',
    "sourceFileHash" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "QualityInspectionSession_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "QualityInspectionSession_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "RubricTemplateVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "QualityInspectionRecord" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "judgeName" TEXT NOT NULL DEFAULT '',
    "judgeId" TEXT,
    "project" TEXT NOT NULL DEFAULT '',
    "stageLabel" TEXT NOT NULL DEFAULT '',
    "rowStatus" TEXT NOT NULL DEFAULT 'scored',
    "hasServiceSection" BOOLEAN NOT NULL DEFAULT false,
    "classroomScore" DOUBLE PRECISION,
    "classroomMax" DOUBLE PRECISION,
    "serviceScore" DOUBLE PRECISION,
    "serviceMax" DOUBLE PRECISION,
    "totalScore" DOUBLE PRECISION,
    "effectiveMaxScore" DOUBLE PRECISION,
    "scorePct" DOUBLE PRECISION,
    "itemScoresJson" TEXT NOT NULL DEFAULT '{}',
    "classroomStrengths" TEXT NOT NULL DEFAULT '',
    "classroomImprovements" TEXT NOT NULL DEFAULT '',
    "serviceStrengths" TEXT NOT NULL DEFAULT '',
    "serviceImprovements" TEXT NOT NULL DEFAULT '',
    "conclusion" TEXT NOT NULL DEFAULT '',
    "isPotentialModel" BOOLEAN NOT NULL DEFAULT false,
    "mentorSummaryFeedback" TEXT NOT NULL DEFAULT '',
    "feedbackPushedAt" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "QualityInspectionRecord_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "QualityInspectionRecord_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "QualityInspectionSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "QualityInspectionRecord_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "QualityInspectionRecord_sessionId_teacherId_idx" ON "QualityInspectionRecord"("sessionId", "teacherId");
CREATE INDEX "QualityInspectionRecord_teacherId_idx" ON "QualityInspectionRecord"("teacherId");

CREATE TABLE "OnboardingDailyRecord" (
    "id" TEXT NOT NULL,
    "campId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "trainingDate" TEXT NOT NULL,
    "attendanceStatus" TEXT NOT NULL DEFAULT '出勤',
    "dailyComment" TEXT NOT NULL DEFAULT '',
    "recordedBy" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "OnboardingDailyRecord_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OnboardingDailyRecord_campId_fkey" FOREIGN KEY ("campId") REFERENCES "OnboardingCamp" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OnboardingDailyRecord_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "OnboardingDailyRecord_campId_teacherId_trainingDate_key" ON "OnboardingDailyRecord"("campId", "teacherId", "trainingDate");

ALTER TABLE "PreServiceEnrollment" ADD COLUMN "actualArrivalDate" TEXT;
ALTER TABLE "PreServiceEnrollment" ADD COLUMN "arrivalSource" TEXT NOT NULL DEFAULT '';

ALTER TABLE "MentorshipLog" ADD COLUMN "sectionScoresJson" TEXT NOT NULL DEFAULT '';
ALTER TABLE "MentorshipLog" ADD COLUMN "templateVersionId" TEXT REFERENCES "RubricTemplateVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MentorshipLog" ADD COLUMN "sessionId" TEXT REFERENCES "RehearsalEvaluationSession" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MentorshipLog" ADD COLUMN "scorePct" DOUBLE PRECISION;
ALTER TABLE "MentorshipLog" ADD COLUMN "isHistoricalImport" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "TeachingMetrics" ADD COLUMN "qualitySource" TEXT NOT NULL DEFAULT '';

COMMIT;
