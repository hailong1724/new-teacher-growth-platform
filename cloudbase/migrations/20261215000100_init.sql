-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "rolesJson" TEXT NOT NULL DEFAULT '[]',
    "project" TEXT NOT NULL DEFAULT '',
    "projectsJson" TEXT NOT NULL DEFAULT '[]',
    "employeeCode" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "department" TEXT NOT NULL DEFAULT '',
    "teacherProfileId" TEXT,
    "mentorProfileId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MentorProfile" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "project" TEXT NOT NULL,
    "campus" TEXT NOT NULL DEFAULT '',
    "level" TEXT NOT NULL DEFAULT '认证导师',
    "specialty" TEXT NOT NULL DEFAULT '',
    "maxCapacity" INTEGER NOT NULL DEFAULT 3,
    "status" TEXT NOT NULL DEFAULT '可带教',
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MentorProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MentorAssignmentLog" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "fromMentor" TEXT NOT NULL DEFAULT '',
    "toMentorId" TEXT,
    "toMentorName" TEXT NOT NULL,
    "assignedBy" TEXT NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '新师初始分配',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MentorAssignmentLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PreServiceTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "hasOpening" BOOLEAN NOT NULL DEFAULT true,
    "passMode" TEXT NOT NULL DEFAULT 'points',
    "pointsThreshold" INTEGER NOT NULL DEFAULT 50,
    "itemsJson" TEXT NOT NULL DEFAULT '[]',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdBy" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PreServiceTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cohort" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "businessLine" TEXT NOT NULL DEFAULT '素养+素质',
    "startDate" TEXT NOT NULL,
    "endDate" TEXT NOT NULL,
    "pointsThreshold" INTEGER NOT NULL DEFAULT 50,
    "status" TEXT NOT NULL DEFAULT '进行中',
    "mode" TEXT NOT NULL DEFAULT 'multi',
    "projectsJson" TEXT NOT NULL DEFAULT '[]',
    "opsOwnerName" TEXT NOT NULL DEFAULT '',
    "leadTrainersJson" TEXT NOT NULL DEFAULT '[]',
    "templateId" TEXT,
    "drawLocked" BOOLEAN NOT NULL DEFAULT false,
    "drawLockedAt" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Cohort_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeacherProfile" (
    "id" TEXT NOT NULL,
    "candidateCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gender" TEXT NOT NULL,
    "age" INTEGER NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "hometown" TEXT NOT NULL,
    "isLocal" BOOLEAN NOT NULL DEFAULT true,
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
    "hasCivilServicePlan" BOOLEAN NOT NULL DEFAULT false,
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
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeacherProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssessmentRecord" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "firstInterviewer" TEXT NOT NULL,
    "firstInterviewDate" TEXT NOT NULL,
    "firstSubjectPass" BOOLEAN NOT NULL DEFAULT true,
    "firstLearningPass" BOOLEAN NOT NULL DEFAULT true,
    "firstPersonalityPass" BOOLEAN NOT NULL DEFAULT true,
    "firstExpressionPass" BOOLEAN NOT NULL DEFAULT true,
    "firstCulturePass" BOOLEAN NOT NULL DEFAULT true,
    "firstServicePass" BOOLEAN NOT NULL DEFAULT true,
    "firstInterviewNotes" TEXT NOT NULL DEFAULT '',
    "interviewPdfName" TEXT NOT NULL DEFAULT '',
    "interviewPdfKey" TEXT NOT NULL DEFAULT '',
    "secondInterviewer" TEXT NOT NULL,
    "secondInterviewDate" TEXT NOT NULL,
    "secondContent" TEXT NOT NULL DEFAULT '合格',
    "secondForm" TEXT NOT NULL DEFAULT '合格',
    "secondState" TEXT NOT NULL DEFAULT '合格',
    "gpiPdfName" TEXT NOT NULL DEFAULT '',
    "gpiPdfKey" TEXT NOT NULL DEFAULT '',
    "gpiRecommendation" TEXT NOT NULL,
    "gpiRiskLevel" TEXT NOT NULL,
    "gpiBaseScore" DOUBLE PRECISION NOT NULL,
    "gpiStressScore" DOUBLE PRECISION NOT NULL,
    "gpiWillpowerScore" DOUBLE PRECISION NOT NULL,
    "gpiEmpathyScore" DOUBLE PRECISION NOT NULL,
    "gpiLearningScore" DOUBLE PRECISION NOT NULL,
    "gpiRiskDetailsJson" TEXT NOT NULL,
    "gpiCompetencyJson" TEXT NOT NULL,
    "gpiValuesJson" TEXT NOT NULL,

    CONSTRAINT "AssessmentRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PreServiceScore" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "day1Attendance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "day1Task" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "day1Video" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "day1Note" TEXT NOT NULL DEFAULT '',
    "day2Attendance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "day2Task" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "day2Practice" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "day2Video" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "day2Note" TEXT NOT NULL DEFAULT '',
    "day3Attendance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalPoints" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "subjectTestName" TEXT NOT NULL DEFAULT '素养学科功底测',
    "subjectTestScore" DOUBLE PRECISION,
    "subjectPart1" DOUBLE PRECISION,
    "subjectPart2" DOUBLE PRECISION,
    "subjectPart3" DOUBLE PRECISION,
    "trainerStageEval" TEXT NOT NULL DEFAULT '',
    "trainerAttitudeEval" TEXT NOT NULL DEFAULT '',
    "trainerSocialEval" TEXT NOT NULL DEFAULT '',
    "first4WeeksFocus" TEXT NOT NULL DEFAULT '',
    "focusTagsJson" TEXT NOT NULL DEFAULT '[]',

    CONSTRAINT "PreServiceScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PreServiceEnrollment" (
    "id" TEXT NOT NULL,
    "uniqueKey" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "cohortId" TEXT NOT NULL,
    "round" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT '已入营',
    "scoresJson" TEXT NOT NULL DEFAULT '{}',
    "totalPoints" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "subjectTestScore" DOUBLE PRECISION,
    "focusTagsJson" TEXT NOT NULL DEFAULT '[]',
    "first4WeeksFocus" TEXT NOT NULL DEFAULT '',
    "trainerStageEval" TEXT NOT NULL DEFAULT '',
    "trainerAttitudeEval" TEXT NOT NULL DEFAULT '',
    "trainerSocialEval" TEXT NOT NULL DEFAULT '',
    "overrideReason" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PreServiceEnrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PreServiceSubmission" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "enrollmentId" TEXT,
    "courseTitle" TEXT NOT NULL,
    "dayLabel" TEXT NOT NULL DEFAULT 'Day1',
    "content" TEXT NOT NULL,
    "attachmentUrl" TEXT NOT NULL DEFAULT '',
    "attachmentName" TEXT NOT NULL DEFAULT '',
    "reviewerComment" TEXT NOT NULL DEFAULT '',
    "reviewedBy" TEXT NOT NULL DEFAULT '',
    "reviewedAt" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PreServiceSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeaveRequest" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "enrollmentId" TEXT,
    "leaveDate" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "proofNote" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT '待审批',
    "reviewerName" TEXT NOT NULL DEFAULT '',
    "reviewerNote" TEXT NOT NULL DEFAULT '',
    "reviewedAt" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeaveRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdmissionApproval" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "enrollmentId" TEXT,
    "round" INTEGER NOT NULL DEFAULT 1,
    "gate" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "comment" TEXT NOT NULL,
    "suggestedTransferProject" TEXT NOT NULL DEFAULT '',
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdmissionApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinalExamRecord" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "round" INTEGER NOT NULL DEFAULT 1,
    "drawGroup" TEXT NOT NULL DEFAULT '素养综合组',
    "drawOrder" INTEGER NOT NULL DEFAULT 1,
    "judgeName" TEXT NOT NULL,
    "examRole" TEXT NOT NULL DEFAULT '主班',
    "teachingContent" TEXT NOT NULL,
    "teachingForm" TEXT NOT NULL,
    "teachingState" TEXT NOT NULL,
    "rulePassed" BOOLEAN NOT NULL DEFAULT true,
    "grade" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "transferProject" TEXT,
    "overrideReason" TEXT NOT NULL DEFAULT '',
    "strengths" TEXT NOT NULL DEFAULT '',
    "improvements" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinalExamRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MentorshipLog" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "logType" TEXT NOT NULL,
    "courseLevel" TEXT NOT NULL DEFAULT '体验课',
    "score" DOUBLE PRECISION,
    "strengths" TEXT NOT NULL DEFAULT '',
    "improvements" TEXT NOT NULL DEFAULT '',
    "scenarioSimulated" BOOLEAN NOT NULL DEFAULT false,
    "prevIssueImproved" TEXT NOT NULL DEFAULT '',
    "assistType" TEXT NOT NULL DEFAULT '',
    "autoAlertReason" TEXT NOT NULL DEFAULT '',
    "isAlert" BOOLEAN NOT NULL DEFAULT false,
    "alertStatus" TEXT NOT NULL DEFAULT '',
    "alertActionNote" TEXT NOT NULL DEFAULT '',
    "alertResolvedBy" TEXT NOT NULL DEFAULT '',
    "alertResolvedAt" TEXT,
    "mentorReply" TEXT NOT NULL DEFAULT '',
    "mentorReplyAt" TEXT,
    "authorName" TEXT NOT NULL,
    "authorId" TEXT NOT NULL DEFAULT '',
    "authorRole" TEXT NOT NULL DEFAULT '导师',
    "logDate" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MentorshipLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeachingMetrics" (
    "id" TEXT NOT NULL,
    "uniqueKey" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "s1Students" INTEGER,
    "s2Students" INTEGER,
    "l1Students" INTEGER,
    "attendanceRate" DOUBLE PRECISION,
    "trialConversionRate" DOUBLE PRECISION,
    "renewalRate" DOUBLE PRECISION,
    "refundRate" DOUBLE PRECISION,
    "teachingComplaints" INTEGER,
    "serviceComplaints" INTEGER,
    "trialCount" INTEGER,
    "trialBase" INTEGER,
    "renewalCount" INTEGER,
    "renewalBase" INTEGER,
    "refundCount" INTEGER,
    "refundBase" INTEGER,
    "attendanceCount" INTEGER,
    "attendanceBase" INTEGER,
    "complaintSummary" TEXT NOT NULL DEFAULT '',
    "parentFeedback" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeachingMetrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProbationReview" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT '草稿',
    "mentorScore" DOUBLE PRECISION NOT NULL,
    "businessScore" DOUBLE PRECISION NOT NULL DEFAULT 80,
    "dailyScore" DOUBLE PRECISION NOT NULL DEFAULT 85,
    "weightedTotal" DOUBLE PRECISION NOT NULL,
    "mentorRecommend" TEXT NOT NULL,
    "mentorComment" TEXT NOT NULL,
    "mentorSubmittedAt" TEXT,
    "supervisorDecision" TEXT NOT NULL DEFAULT '待审批',
    "supervisorComment" TEXT NOT NULL DEFAULT '',
    "approvedBy" TEXT NOT NULL DEFAULT '',
    "approvedAt" TEXT,
    "isExcellent" BOOLEAN NOT NULL DEFAULT false,
    "reviewedAt" TEXT,
    "extendDays" INTEGER NOT NULL DEFAULT 0,
    "extendUntil" TEXT,
    "round" INTEGER NOT NULL DEFAULT 1,
    "reviewHistoryJson" TEXT NOT NULL DEFAULT '[]',

    CONSTRAINT "ProbationReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChurnRecord" (
    "id" TEXT NOT NULL,
    "uniqueKey" TEXT NOT NULL,
    "teacherId" TEXT,
    "project" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gender" TEXT NOT NULL,
    "university" TEXT NOT NULL,
    "schoolTag" TEXT NOT NULL,
    "education" TEXT NOT NULL,
    "isHighQualityEdu" BOOLEAN NOT NULL DEFAULT false,
    "graduationYear" INTEGER NOT NULL,
    "isUngraduated" BOOLEAN NOT NULL DEFAULT false,
    "certStatus" TEXT NOT NULL,
    "fiscalQuarter" TEXT NOT NULL,
    "onboardDate" TEXT NOT NULL,
    "leaveDate" TEXT NOT NULL,
    "tenureDays" INTEGER NOT NULL,
    "churnWindow" TEXT NOT NULL,
    "rawReason" TEXT NOT NULL,
    "leaveReasonPrimary" TEXT NOT NULL DEFAULT '',
    "leaveReasonSecondary" TEXT NOT NULL DEFAULT '',
    "leaveCategory" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChurnRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "mentorWeight" INTEGER NOT NULL DEFAULT 60,
    "businessWeight" INTEGER NOT NULL DEFAULT 20,
    "dailyWeight" INTEGER NOT NULL DEFAULT 20,
    "pointsThreshold" INTEGER NOT NULL DEFAULT 50,
    "shortChurnDays" INTEGER NOT NULL DEFAULT 90,
    "mentorOverdueDays" INTEGER NOT NULL DEFAULT 7,
    "mentorOverdueDaysLate" INTEGER NOT NULL DEFAULT 14,
    "maxRetrainRounds" INTEGER NOT NULL DEFAULT 1,
    "projectsJson" TEXT NOT NULL DEFAULT '["双语故事","宝贝素养","科学素养","人文素养"]',
    "drawGroupsJson" TEXT NOT NULL DEFAULT '["双语故事","宝贝素养","科学素养","人文素养","素养综合组"]',
    "campusesJson" TEXT NOT NULL DEFAULT '["海淀中关村校区","朝阳望京校区","西城金融街校区","东城崇文门校区","丰台科技园校区","通州运河校区"]',
    "rolePermissionsJson" TEXT NOT NULL DEFAULT '{}',
    "webhookEnabled" BOOLEAN NOT NULL DEFAULT false,
    "webhookPlatform" TEXT NOT NULL DEFAULT 'wecom',
    "webhookUrl" TEXT NOT NULL DEFAULT '',
    "webhookEventsJson" TEXT NOT NULL DEFAULT '["teaching_alert","support_ticket","checkin_question","cross_transfer","probation_pending","probation_returned","mentor_overdue","admission_pending","admission_retrain","preservice_leave","preservice_submission"]',
    "teachingResourcesJson" TEXT NOT NULL DEFAULT '[]',

    CONSTRAINT "SystemConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeacherSupportTicket" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "hideFromMentor" BOOLEAN NOT NULL DEFAULT true,
    "isAnonymous" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT '待跟进',
    "handlerName" TEXT NOT NULL DEFAULT '',
    "handlerNote" TEXT NOT NULL DEFAULT '',
    "replyToTeacher" TEXT NOT NULL DEFAULT '',
    "resolvedAt" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeacherSupportTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConfigAuditLog" (
    "id" TEXT NOT NULL,
    "operatorName" TEXT NOT NULL,
    "operatorRole" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConfigAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SensitiveAuditLog" (
    "id" TEXT NOT NULL,
    "operatorId" TEXT NOT NULL,
    "operatorName" TEXT NOT NULL,
    "operatorRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL DEFAULT '',
    "targetName" TEXT NOT NULL DEFAULT '',
    "detail" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SensitiveAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedAnalyticsMetric" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dimension1" TEXT NOT NULL,
    "dimension2" TEXT NOT NULL DEFAULT '',
    "targetValue1" TEXT NOT NULL,
    "targetValue2" TEXT NOT NULL DEFAULT '',
    "cohortScope" TEXT NOT NULL DEFAULT 'all_onboarded',
    "focusTarget" TEXT NOT NULL DEFAULT 'churn',
    "scope" TEXT NOT NULL DEFAULT 'official',
    "ownerId" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "createdBy" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedAnalyticsMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "linkUrl" TEXT NOT NULL DEFAULT '/',
    "severity" TEXT NOT NULL DEFAULT 'info',
    "targetUserId" TEXT,
    "targetRole" TEXT NOT NULL DEFAULT '',
    "targetProject" TEXT NOT NULL DEFAULT '',
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readByIdsJson" TEXT NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OnboardingCamp" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startDate" TEXT NOT NULL,
    "endDate" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT '进行中',
    "opsOwnerName" TEXT NOT NULL DEFAULT '',
    "scheduleJson" TEXT NOT NULL DEFAULT '[]',
    "redemptionWindowsJson" TEXT NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OnboardingCamp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OnboardingEnrollment" (
    "id" TEXT NOT NULL,
    "uniqueKey" TEXT NOT NULL,
    "campId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "teamName" TEXT NOT NULL DEFAULT '笃行一队',
    "attendanceJson" TEXT NOT NULL DEFAULT '{}',
    "hasPassCard" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT '在营',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OnboardingEnrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OnboardingPointLog" (
    "id" TEXT NOT NULL,
    "uniqueKey" TEXT,
    "campId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "teamName" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "operatorName" TEXT NOT NULL,
    "logDate" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OnboardingPointLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OnboardingRedemption" (
    "id" TEXT NOT NULL,
    "campId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "windowLabel" TEXT NOT NULL DEFAULT '第一次兑换窗口',
    "itemKey" TEXT NOT NULL,
    "itemName" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unitCost" INTEGER NOT NULL,
    "totalCost" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT '已兑换',
    "note" TEXT NOT NULL DEFAULT '',
    "operatorName" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OnboardingRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ObservationTask" (
    "id" TEXT NOT NULL,
    "campId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "observeDate" TEXT NOT NULL,
    "campus" TEXT NOT NULL DEFAULT '',
    "observedTeacher" TEXT NOT NULL,
    "courseType" TEXT NOT NULL DEFAULT '常规课',
    "reflection" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT '待完成',
    "mentorComment" TEXT NOT NULL DEFAULT '',
    "confirmedBy" TEXT NOT NULL DEFAULT '',
    "confirmedAt" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ObservationTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContestScore" (
    "id" TEXT NOT NULL,
    "campId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "lessonTopic" TEXT NOT NULL DEFAULT '暑假课前3讲',
    "judgeName" TEXT NOT NULL,
    "demoScore" DOUBLE PRECISION NOT NULL,
    "serviceScore" DOUBLE PRECISION NOT NULL,
    "totalScore" DOUBLE PRECISION NOT NULL,
    "awardTag" TEXT NOT NULL DEFAULT '',
    "strengths" TEXT NOT NULL DEFAULT '',
    "improvements" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContestScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookDeliveryLog" (
    "id" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "payloadSummary" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL,
    "responseCode" INTEGER,
    "errorMessage" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebhookDeliveryLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HandoffReceipt" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "mentorId" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HandoffReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GrowthGoal" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "practice" TEXT NOT NULL,
    "criterion" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "dueDate" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT '待练习',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GrowthGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GrowthEvent" (
    "id" TEXT NOT NULL,
    "goalId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "dueDate" TEXT NOT NULL,
    "logId" TEXT,
    "logLabel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GrowthEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AbilityObservation" (
    "logId" TEXT NOT NULL,
    "project" TEXT NOT NULL,
    "classRole" TEXT NOT NULL,
    "dimension" TEXT NOT NULL,
    "setting" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,

    CONSTRAINT "AbilityObservation_pkey" PRIMARY KEY ("logId")
);

-- CreateTable
CREATE TABLE "PracticeEvent" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "project" TEXT NOT NULL,
    "classRole" TEXT NOT NULL,
    "course" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "occurredOn" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT '',
    "owner" TEXT NOT NULL DEFAULT '',
    "dueDate" TEXT NOT NULL DEFAULT '',
    "relatedId" TEXT NOT NULL DEFAULT '',
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PracticeEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CareerEvent" (
    "hireMajor" TEXT,
    "hireSchool" TEXT,
    "hireGraduationYear" INTEGER,
    "graduateStatus" TEXT,
    "id" SERIAL NOT NULL,
    "teacherId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "occurredOn" TEXT NOT NULL,
    "project" TEXT NOT NULL,
    "classRole" TEXT NOT NULL,
    "priorProject" TEXT NOT NULL DEFAULT '',
    "priorRole" TEXT NOT NULL DEFAULT '',
    "priorDate" TEXT NOT NULL DEFAULT '',
    "actorId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CareerEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdaptationResponse" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "triggerKey" TEXT NOT NULL,
    "answeredOn" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "topic" TEXT NOT NULL DEFAULT '',
    "ticketId" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdaptationResponse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResearchPlan" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "config" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResearchPlan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "User_teacherProfileId_key" ON "User"("teacherProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "User_mentorProfileId_key" ON "User"("mentorProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "MentorProfile_name_key" ON "MentorProfile"("name");

-- CreateIndex
CREATE UNIQUE INDEX "PreServiceTemplate_name_key" ON "PreServiceTemplate"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Cohort_name_key" ON "Cohort"("name");

-- CreateIndex
CREATE UNIQUE INDEX "TeacherProfile_candidateCode_key" ON "TeacherProfile"("candidateCode");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentRecord_teacherId_key" ON "AssessmentRecord"("teacherId");

-- CreateIndex
CREATE UNIQUE INDEX "PreServiceScore_teacherId_key" ON "PreServiceScore"("teacherId");

-- CreateIndex
CREATE UNIQUE INDEX "PreServiceEnrollment_uniqueKey_key" ON "PreServiceEnrollment"("uniqueKey");

-- CreateIndex
CREATE UNIQUE INDEX "TeachingMetrics_uniqueKey_key" ON "TeachingMetrics"("uniqueKey");

-- CreateIndex
CREATE UNIQUE INDEX "ProbationReview_teacherId_key" ON "ProbationReview"("teacherId");

-- CreateIndex
CREATE UNIQUE INDEX "ChurnRecord_uniqueKey_key" ON "ChurnRecord"("uniqueKey");

-- CreateIndex
CREATE UNIQUE INDEX "ChurnRecord_teacherId_key" ON "ChurnRecord"("teacherId");

-- CreateIndex
CREATE UNIQUE INDEX "OnboardingCamp_name_key" ON "OnboardingCamp"("name");

-- CreateIndex
CREATE UNIQUE INDEX "OnboardingEnrollment_uniqueKey_key" ON "OnboardingEnrollment"("uniqueKey");

-- CreateIndex
CREATE UNIQUE INDEX "OnboardingPointLog_uniqueKey_key" ON "OnboardingPointLog"("uniqueKey");

-- CreateIndex
CREATE UNIQUE INDEX "ContestScore_campId_teacherId_judgeName_key" ON "ContestScore"("campId", "teacherId", "judgeName");

-- CreateIndex
CREATE UNIQUE INDEX "HandoffReceipt_teacherId_mentorId_assignmentId_key" ON "HandoffReceipt"("teacherId", "mentorId", "assignmentId");

-- CreateIndex
CREATE INDEX "GrowthGoal_teacherId_status_dueDate_idx" ON "GrowthGoal"("teacherId", "status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "GrowthEvent_goalId_version_key" ON "GrowthEvent"("goalId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "PracticeEvent_teacherId_revision_key" ON "PracticeEvent"("teacherId", "revision");

-- CreateIndex
CREATE INDEX "CareerEvent_teacherId_id_idx" ON "CareerEvent"("teacherId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AdaptationResponse_teacherId_triggerKey_key" ON "AdaptationResponse"("teacherId", "triggerKey");

-- CreateIndex
CREATE UNIQUE INDEX "AdaptationResponse_teacherId_answeredOn_key" ON "AdaptationResponse"("teacherId", "answeredOn");

-- CreateIndex
CREATE INDEX "ResearchPlan_ownerId_createdAt_idx" ON "ResearchPlan"("ownerId", "createdAt");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_teacherProfileId_fkey" FOREIGN KEY ("teacherProfileId") REFERENCES "TeacherProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_mentorProfileId_fkey" FOREIGN KEY ("mentorProfileId") REFERENCES "MentorProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MentorAssignmentLog" ADD CONSTRAINT "MentorAssignmentLog_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MentorAssignmentLog" ADD CONSTRAINT "MentorAssignmentLog_toMentorId_fkey" FOREIGN KEY ("toMentorId") REFERENCES "MentorProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cohort" ADD CONSTRAINT "Cohort_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "PreServiceTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherProfile" ADD CONSTRAINT "TeacherProfile_mentorId_fkey" FOREIGN KEY ("mentorId") REFERENCES "MentorProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherProfile" ADD CONSTRAINT "TeacherProfile_cohortId_fkey" FOREIGN KEY ("cohortId") REFERENCES "Cohort"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentRecord" ADD CONSTRAINT "AssessmentRecord_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreServiceScore" ADD CONSTRAINT "PreServiceScore_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreServiceEnrollment" ADD CONSTRAINT "PreServiceEnrollment_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreServiceEnrollment" ADD CONSTRAINT "PreServiceEnrollment_cohortId_fkey" FOREIGN KEY ("cohortId") REFERENCES "Cohort"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreServiceSubmission" ADD CONSTRAINT "PreServiceSubmission_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreServiceSubmission" ADD CONSTRAINT "PreServiceSubmission_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "PreServiceEnrollment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "PreServiceEnrollment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdmissionApproval" ADD CONSTRAINT "AdmissionApproval_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdmissionApproval" ADD CONSTRAINT "AdmissionApproval_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "PreServiceEnrollment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalExamRecord" ADD CONSTRAINT "FinalExamRecord_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MentorshipLog" ADD CONSTRAINT "MentorshipLog_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeachingMetrics" ADD CONSTRAINT "TeachingMetrics_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProbationReview" ADD CONSTRAINT "ProbationReview_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChurnRecord" ADD CONSTRAINT "ChurnRecord_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherSupportTicket" ADD CONSTRAINT "TeacherSupportTicket_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingEnrollment" ADD CONSTRAINT "OnboardingEnrollment_campId_fkey" FOREIGN KEY ("campId") REFERENCES "OnboardingCamp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingEnrollment" ADD CONSTRAINT "OnboardingEnrollment_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingPointLog" ADD CONSTRAINT "OnboardingPointLog_campId_fkey" FOREIGN KEY ("campId") REFERENCES "OnboardingCamp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingPointLog" ADD CONSTRAINT "OnboardingPointLog_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingRedemption" ADD CONSTRAINT "OnboardingRedemption_campId_fkey" FOREIGN KEY ("campId") REFERENCES "OnboardingCamp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingRedemption" ADD CONSTRAINT "OnboardingRedemption_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ObservationTask" ADD CONSTRAINT "ObservationTask_campId_fkey" FOREIGN KEY ("campId") REFERENCES "OnboardingCamp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ObservationTask" ADD CONSTRAINT "ObservationTask_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContestScore" ADD CONSTRAINT "ContestScore_campId_fkey" FOREIGN KEY ("campId") REFERENCES "OnboardingCamp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContestScore" ADD CONSTRAINT "ContestScore_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HandoffReceipt" ADD CONSTRAINT "HandoffReceipt_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GrowthGoal" ADD CONSTRAINT "GrowthGoal_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GrowthEvent" ADD CONSTRAINT "GrowthEvent_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "GrowthGoal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AbilityObservation" ADD CONSTRAINT "AbilityObservation_logId_fkey" FOREIGN KEY ("logId") REFERENCES "MentorshipLog"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeEvent" ADD CONSTRAINT "PracticeEvent_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CareerEvent" ADD CONSTRAINT "CareerEvent_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdaptationResponse" ADD CONSTRAINT "AdaptationResponse_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "TeacherProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

