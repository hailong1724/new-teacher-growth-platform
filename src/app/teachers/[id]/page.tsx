"use client";

import React, { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  AlertTriangle,
  Award,
  CheckCircle2,
  Edit3,
  FileText,
  HeartHandshake,
  Lock,
  Sparkles,
  UserCheck,
  UserMinus,
  UserPlus,
} from "lucide-react";
import {
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { getTeacherRiskBadges } from "@/lib/domain";
import { useAuth } from "@/components/AuthContext";
import { PageWrapper, ScoreRing, ModalPortal } from "@/components/ui/MotionPrimitives";

interface FullTeacher {
  id: string;
  candidateCode: string;
  name: string;
  gender: string;
  age: number;
  hometown: string;
  university: string;
  schoolTag: string;
  education: string;
  major: string;
  majorCategory: string;
  graduationYear: number;
  isUngraduated: boolean;
  certStatus: string;
  channel: string;
  expectedSalary: string;
  hasCivilServicePlan: boolean;
  stage: string;
  project: string;
  classRole: string;
  contractType: string;
  mentorName: string;
  trainerName: string;
  supervisorName: string;
  onboardDate: string | null;
  onboardWeeks: number;
  isExcellent: boolean;
  matchedTrackingBadges?: Array<{ label: string; severity: "high" | "positive" }>;
  assessment?: {
    firstInterviewer: string;
    firstInterviewDate: string;
    firstInterviewNotes: string;
    interviewPdfName: string;
    secondInterviewer: string;
    secondContent: string;
    secondForm: string;
    secondState: string;
    gpiPdfName: string;
    gpiRecommendation: string;
    gpiRiskLevel: string;
    gpiBaseScore: number;
    gpiStressScore: number;
    gpiWillpowerScore: number;
    gpiEmpathyScore: number;
    gpiLearningScore: number;
    gpiRiskDetailsJson?: string;
    gpiCompetencyJson?: string;
    gpiValuesJson?: string;
  } | null;
  preService?: {
    day1Attendance: number;
    day1Task: number;
    day1Video: number;
    day2Attendance: number;
    day2Task: number;
    day2Practice: number;
    day2Video: number;
    day3Attendance: number;
    totalPoints: number;
    subjectTestName: string;
    subjectTestScore: number | null;
    trainerStageEval: string;
    trainerAttitudeEval: string;
    trainerSocialEval: string;
    first4WeeksFocus: string;
  } | null;
  finalExams: Array<{
    id: string;
    drawGroup: string;
    drawOrder: number;
    judgeName: string;
    examRole: string;
    teachingContent: string;
    teachingForm: string;
    teachingState: string;
    grade: string;
    result: string;
    transferProject: string | null;
    strengths: string;
    improvements: string;
  }>;
  mentorshipLogs: Array<{
    id: string;
    logType: string;
    courseLevel: string;
    score: number | null;
    strengths: string;
    improvements: string;
    scenarioSimulated: boolean;
    isAlert: boolean;
    authorName: string;
    logDate: string;
  }>;
  teachingMetrics: Array<{
    id: string;
    period: string;
    s1Students: number;
    s2Students: number;
    l1Students: number;
    attendanceRate: number;
    trialConversionRate: number;
    renewalRate: number;
    refundRate: number;
    parentFeedback: string;
  }>;
  probationReview?: {
    status: string;
    mentorScore: number;
    businessScore: number;
    dailyScore: number;
    weightedTotal: number;
    mentorRecommend: string;
    mentorComment: string;
    mentorSubmittedAt: string | null;
    supervisorDecision: string;
    supervisorComment: string;
    approvedBy: string;
    approvedAt: string | null;
    isExcellent: boolean;
  } | null;
}

const GPI_RISK_KEYS = [
  "*抑郁",
  "*焦虑",
  "*反传统",
  "*标新立异",
  "*敏感多疑",
  "*过度情绪化",
  "过度自信",
  "过度表现",
  "苛刻强迫",
  "孤僻冷漠",
];

const GPI_COMP_KEYS = [
  "清晰化展示",
  "洞察的",
  "同理心",
  "责任感",
  "结果驱动",
  "成功愿望",
  "抗压性",
  "意志力",
  "积极期望",
  "乐观的",
  "支持性",
  "敏锐学习",
];

const GPI_VALUE_KEYS = [
  "经济",
  "安全",
  "舒适生活",
  "同事关系",
  "传统",
  "利他",
  "认可",
  "成就",
  "权力",
  "自主",
  "专业",
  "挑战",
];

function parseJsonToInputMap(jsonStr?: string, keys: string[] = []): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of keys) out[k] = "";
  if (!jsonStr) return out;
  try {
    const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed)) {
        if (v !== null && v !== undefined && String(v).trim() !== "") {
          out[k] = String(v);
        }
      }
    }
  } catch {
    // ignore malformed json
  }
  return out;
}

function toNumericPayload(map: Record<string, string>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(map)) {
    const trimmed = String(v).trim();
    if (trimmed !== "" && Number.isFinite(Number(trimmed))) {
      out[k] = Number(trimmed);
    }
  }
  return out;
}

const TABS = [
  { key: "profile", label: "① 基础信息" },
  { key: "preservice", label: "② 职前与终试" },
  { key: "mentor", label: "③ 导师带教与授课" },
  { key: "probation", label: "④ 试用期转正审批" },
] as const;

export default function TeacherDossierPage() {
  const params = useParams();
  const id = String(params.id);
  const { user, can } = useAuth();
  const [teacher, setTeacher] = useState<FullTeacher | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("profile");
  const tabInitRef = useRef(false);
  const [config, setConfig] = useState({ mentorWeight: 60, businessWeight: 20, dailyWeight: 20 });

  // Two-step probation state
  const [mentorForm, setMentorForm] = useState({
    mentorScore: 85,
    mentorRecommend: "建议转正",
    mentorComment: "",
  });
  const [supForm, setSupForm] = useState({
    businessScore: 80,
    dailyScore: 88,
    supervisorDecision: "同意转正",
    supervisorComment: "",
    isExcellent: false,
  });

  // HR Onboard & Churn modals
  const [showOnboard, setShowOnboard] = useState(false);
  const [onboardForm, setOnboardForm] = useState({
    onboardDate: new Date().toISOString().slice(0, 10),
    contractType: "正式",
  });
  const [showChurn, setShowChurn] = useState(false);
  const [churnForm, setChurnForm] = useState({
    leaveDate: new Date().toISOString().slice(0, 10),
    leaveCategory: "主动离职",
    rawReason: "",
    notes: "",
  });
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // 补录 GPI 与在线录入月度转化数据弹窗
  const [showAssessModal, setShowAssessModal] = useState(false);
  const [assessSubTab, setAssessSubTab] = useState<"core" | "risk" | "competency" | "values">("core");
  const [assessForm, setAssessForm] = useState({
    gpiPdfName: "",
    interviewPdfName: "",
    firstInterviewNotes: "",
    gpiRecommendation: "比较推荐",
    gpiRiskLevel: "低",
    gpiBaseScore: "",
    gpiStressScore: "",
    gpiWillpowerScore: "",
    gpiEmpathyScore: "",
    gpiLearningScore: "",
  });
  const [assessRiskMap, setAssessRiskMap] = useState<Record<string, string>>(() =>
    parseJsonToInputMap(undefined, GPI_RISK_KEYS)
  );
  const [assessCompMap, setAssessCompMap] = useState<Record<string, string>>(() =>
    parseJsonToInputMap(undefined, GPI_COMP_KEYS)
  );
  const [assessValuesMap, setAssessValuesMap] = useState<Record<string, string>>(() =>
    parseJsonToInputMap(undefined, GPI_VALUE_KEYS)
  );

  const [showMetricsModal, setShowMetricsModal] = useState(false);
  const [metricsForm, setMetricsForm] = useState({
    period: new Date().toISOString().slice(0, 7),
    s1Students: 15,
    s2Students: 10,
    l1Students: 0,
    attendanceRate: 96,
    trialConversionRate: 45,
    renewalRate: 80,
    refundRate: 2,
    parentFeedback: "",
  });

  const load = () => {
    Promise.all([
      fetch(`/api/teachers/${id}`).then((r) => r.json()),
      fetch("/api/config").then((r) => r.json()),
    ]).then(([tRes, cRes]) => {
      if (tRes.error) {
        setErr(tRes.error);
        return;
      }
      const t = tRes.teacher as FullTeacher;
      setTeacher(t);
      if (cRes.config) setConfig(cRes.config);
      if (t?.assessment) {
        setAssessForm({
          gpiPdfName: t.assessment.gpiPdfName,
          interviewPdfName: t.assessment.interviewPdfName,
          firstInterviewNotes: t.assessment.firstInterviewNotes,
          gpiRecommendation: t.assessment.gpiRecommendation,
          gpiRiskLevel: t.assessment.gpiRiskLevel,
          gpiBaseScore: String(t.assessment.gpiBaseScore),
          gpiStressScore: String(t.assessment.gpiStressScore),
          gpiWillpowerScore: String(t.assessment.gpiWillpowerScore),
          gpiEmpathyScore: String(t.assessment.gpiEmpathyScore),
          gpiLearningScore: String(t.assessment.gpiLearningScore),
        });
        setAssessRiskMap(parseJsonToInputMap(t.assessment.gpiRiskDetailsJson, GPI_RISK_KEYS));
        setAssessCompMap(parseJsonToInputMap(t.assessment.gpiCompetencyJson, GPI_COMP_KEYS));
        setAssessValuesMap(parseJsonToInputMap(t.assessment.gpiValuesJson, GPI_VALUE_KEYS));
      } else {
        setAssessForm({
          gpiPdfName: "",
          interviewPdfName: "",
          firstInterviewNotes: "",
          gpiRecommendation: "比较推荐",
          gpiRiskLevel: "低",
          gpiBaseScore: "",
          gpiStressScore: "",
          gpiWillpowerScore: "",
          gpiEmpathyScore: "",
          gpiLearningScore: "",
        });
        setAssessRiskMap(parseJsonToInputMap(undefined, GPI_RISK_KEYS));
        setAssessCompMap(parseJsonToInputMap(undefined, GPI_COMP_KEYS));
        setAssessValuesMap(parseJsonToInputMap(undefined, GPI_VALUE_KEYS));
      }
      if (t?.teachingMetrics?.[0]) {
        const m = t.teachingMetrics[0];
        setMetricsForm({
          period: m.period,
          s1Students: m.s1Students,
          s2Students: m.s2Students,
          l1Students: m.l1Students,
          attendanceRate: m.attendanceRate,
          trialConversionRate: m.trialConversionRate,
          renewalRate: m.renewalRate,
          refundRate: m.refundRate,
          parentFeedback: m.parentFeedback,
        });
      }
      if (t?.probationReview) {
        setMentorForm({
          mentorScore: t.probationReview.mentorScore,
          mentorRecommend: t.probationReview.mentorRecommend,
          mentorComment: t.probationReview.mentorComment,
        });
        setSupForm({
          businessScore: t.probationReview.businessScore,
          dailyScore: t.probationReview.dailyScore,
          supervisorDecision:
            t.probationReview.supervisorDecision === "待审批"
              ? "同意转正"
              : t.probationReview.supervisorDecision,
          supervisorComment: t.probationReview.supervisorComment,
          isExcellent: t.probationReview.isExcellent,
        });
      }
    });
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (!teacher || !user || tabInitRef.current) return;
    tabInitRef.current = true;
    const urlTab = new URLSearchParams(window.location.search).get("tab");
    if (urlTab === "profile" || urlTab === "preservice" || urlTab === "mentor" || urlTab === "probation") {
      setTab(urlTab);
      return;
    }
    if (user.role === "training_ops" || user.role === "trainer") {
      setTab("preservice");
    } else if (user.role === "mentor") {
      setTab("mentor");
    } else if (user.role === "project_supervisor") {
      setTab(teacher.probationReview?.status === "待主管审批" ? "probation" : "mentor");
    } else {
      setTab("profile");
    }
  }, [teacher, user]);

  if (err) {
    return (
      <div className="card-surface p-8 text-center space-y-3">
        <div className="text-rose-600 font-bold">{err}</div>
        <Link href="/teachers" className="text-xs text-indigo-600 underline">
          返回档案列表
        </Link>
      </div>
    );
  }

  if (!teacher || !user) {
    return <div className="py-12 text-center text-sm text-slate-500">加载档案中...</div>;
  }

  const showSensitive = can("view_sensitive_gpi");
  const risks = getTeacherRiskBadges(teacher, user.role, showSensitive);
  const latestMetrics = teacher.teachingMetrics[0];
  const probStatus = teacher.probationReview?.status || "草稿";
  const isLocked = probStatus === "已锁定";
  const canMentorSubmit = ["mentor", "executive"].includes(user.role) && !isLocked;
  const canSupervisorApprove = can("approve_probation") && probStatus === "待主管审批";

  const radarData =
    showSensitive && teacher.assessment
      ? [
          { subject: "基础分", score: teacher.assessment.gpiBaseScore, fullMark: 10 },
          { subject: "抗压性", score: teacher.assessment.gpiStressScore, fullMark: 10 },
          { subject: "意志力", score: teacher.assessment.gpiWillpowerScore, fullMark: 10 },
          { subject: "同理心", score: teacher.assessment.gpiEmpathyScore, fullMark: 10 },
          { subject: "敏锐学习", score: teacher.assessment.gpiLearningScore, fullMark: 10 },
        ]
      : [];

  const handleMentorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    const res = await fetch("/api/probation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        teacherId: teacher.id,
        step: "mentor_submit",
        ...mentorForm,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error || "提交失败");
      return;
    }
    setMsg("导师带教评估已提交，等待项目主管终审");
    load();
  };

  const handleSupervisorApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    const res = await fetch("/api/probation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        teacherId: teacher.id,
        step: "supervisor_approve",
        ...supForm,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error || "审批失败");
      return;
    }
    setMsg("转正终审已完成并锁定");
    load();
  };

  const handleOnboard = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch(`/api/teachers/${teacher.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "onboard", ...onboardForm }),
    });
    setShowOnboard(false);
    setMsg("已办理入职，状态更新为「项目试用期」");
    load();
  };

  const handleChurn = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch(`/api/teachers/${teacher.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "churn", ...churnForm }),
    });
    setShowChurn(false);
    setMsg("已登记离职并同步归档至分析库");
    load();
  };

  const handleSaveAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/teachers/${teacher.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_assessment",
        gpiPdfName: assessForm.gpiPdfName,
        interviewPdfName: assessForm.interviewPdfName,
        firstInterviewNotes: assessForm.firstInterviewNotes,
        gpiRecommendation: assessForm.gpiRecommendation,
        gpiRiskLevel: assessForm.gpiRiskLevel,
        gpiBaseScore: assessForm.gpiBaseScore !== "" ? Number(assessForm.gpiBaseScore) : 0,
        gpiStressScore: assessForm.gpiStressScore !== "" ? Number(assessForm.gpiStressScore) : 0,
        gpiWillpowerScore:
          assessForm.gpiWillpowerScore !== "" ? Number(assessForm.gpiWillpowerScore) : 0,
        gpiEmpathyScore: assessForm.gpiEmpathyScore !== "" ? Number(assessForm.gpiEmpathyScore) : 0,
        gpiLearningScore:
          assessForm.gpiLearningScore !== "" ? Number(assessForm.gpiLearningScore) : 0,
        gpiRiskDetails: toNumericPayload(assessRiskMap),
        gpiCompetency: toNumericPayload(assessCompMap),
        gpiValues: toNumericPayload(assessValuesMap),
      }),
    });
    if (res.ok) {
      setShowAssessModal(false);
      setMsg("GPI 测评全维明细与原件信息已更新");
      load();
    }
  };

  const handleSaveMetrics = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/teachers/${teacher.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "upsert_metrics", ...metricsForm }),
    });
    if (res.ok) {
      setShowMetricsModal(false);
      setMsg(`已保存 ${metricsForm.period} 月度带班与转化数据`);
      load();
    }
  };

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/teachers"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-indigo-600"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> 返回档案列表
        </Link>

        {/* Actions: Onboard & Churn */}
        <div className="flex items-center gap-2">
          {can("manage_teachers") && teacher.stage === "待入职" && (
            <button
              onClick={() => setShowOnboard(true)}
              className="px-3.5 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" /> 办理入职
            </button>
          )}
          {(can("manage_teachers") || can("approve_probation")) &&
            ["项目试用期", "独立阶段"].includes(teacher.stage) && (
              <button
                onClick={() => setShowChurn(true)}
                className="px-3.5 py-1.5 rounded-xl border border-rose-200 text-rose-700 bg-rose-50 hover:bg-rose-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <UserMinus className="w-3.5 h-3.5" /> 登记离职
              </button>
            )}
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
          {msg}
        </div>
      )}

      {/* Header Card */}
      <div className="card-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-600 to-teal-500 text-white font-extrabold text-xl flex items-center justify-center shrink-0">
              {teacher.name.slice(0, 1)}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold text-slate-900">{teacher.name}</h1>
                <span className="text-xs font-mono text-slate-400">{teacher.candidateCode}</span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                  {teacher.stage}
                </span>
                {teacher.isExcellent && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900">
                    ★ 优秀新师
                  </span>
                )}
              </div>
              <div className="text-sm text-slate-600 mt-1">
                {teacher.project}（{teacher.classRole} · {teacher.contractType}） · {teacher.university}（{teacher.schoolTag}）· {teacher.education} · {teacher.major} · {teacher.graduationYear}届
              </div>
              <div className="text-xs text-slate-500 mt-1">
                带教导师：<strong>{teacher.mentorName || "待分配"}</strong> · 培训师：{teacher.trainerName || "-"} · 入职日期：{teacher.onboardDate || "未入职"}
              </div>
              {risks.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2.5">
                  {risks.map((r, i) => (
                    <span
                      key={i}
                      className={`inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                        r.severity === "high"
                          ? "bg-rose-50 text-rose-700 border border-rose-200"
                          : r.severity === "positive"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-amber-50 text-amber-800 border border-amber-200"
                      }`}
                    >
                      {r.severity === "positive" ? (
                        <Sparkles className="w-3 h-3" />
                      ) : (
                        <AlertTriangle className="w-3 h-3" />
                      )}{" "}
                      {r.label}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {teacher.preService?.first4WeeksFocus && (
            <div className="max-w-md rounded-2xl bg-amber-50 border border-amber-200 p-4">
              <div className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5 mb-1">
                <Sparkles className="w-4 h-4 text-amber-600" />
                前 4 周带教重点
              </div>
              <p className="text-xs text-amber-950 leading-relaxed">
                {teacher.preService.first4WeeksFocus}
              </p>
            </div>
          )}
        </div>

        {/* Segmented Tabs */}
        <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1.5 rounded-xl border border-slate-200/70 mt-5">
          {TABS.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`relative px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer ${
                  active ? "text-indigo-950" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="dossier-tab-pill"
                    transition={{ type: "spring", stiffness: 400, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-white shadow-xs"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          {tab === "profile" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="card-surface p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-slate-900">基本背景与原件附件</h2>
                  {can("manage_teachers") && (
                    <button
                      type="button"
                      onClick={() => setShowAssessModal(true)}
                      className="text-xs px-2.5 py-1 rounded-lg border border-slate-200 hover:border-indigo-300 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" /> 补录/更新 GPI 与原件
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  {[
                    { k: "户籍 / 地域", v: teacher.hometown },
                    { k: "教师资格证", v: teacher.certStatus },
                    { k: "招聘渠道 / 期望薪资", v: `${teacher.channel} · ${teacher.expectedSalary}` },
                    { k: "进修意向", v: teacher.hasCivilServicePlan ? "有考公/考研计划" : "无" },
                  ].map((item) => (
                    <div key={item.k} className="p-3 rounded-xl bg-slate-50 border border-slate-200/60">
                      <div className="text-xs text-slate-400">{item.k}</div>
                      <div className="font-semibold text-slate-800 mt-0.5">{item.v}</div>
                    </div>
                  ))}
                </div>
                {showSensitive && teacher.assessment && (
                  <div className="p-4 rounded-xl border border-indigo-100 bg-indigo-50/40 space-y-2 text-xs">
                    <div className="font-bold text-indigo-950">
                      初试（{teacher.assessment.firstInterviewer}）· 复试（{teacher.assessment.secondInterviewer}）
                    </div>
                    <div className="text-slate-600">{teacher.assessment.firstInterviewNotes}</div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {teacher.assessment.gpiPdfName && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-medium">
                          <FileText className="w-3.5 h-3.5 text-indigo-600" />
                          {teacher.assessment.gpiPdfName}
                        </span>
                      )}
                      {teacher.assessment.interviewPdfName && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-medium">
                          <FileText className="w-3.5 h-3.5 text-teal-600" />
                          {teacher.assessment.interviewPdfName}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {showSensitive && (
                <div className="card-surface p-6">
                  <div className="flex items-center justify-between mb-2">
                    <h2 className="font-bold text-slate-900">北森 GPI 关键维度</h2>
                    {teacher.assessment && (
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold border border-emerald-200">
                        {teacher.assessment.gpiRecommendation} · 心理风险：{teacher.assessment.gpiRiskLevel}
                      </span>
                    )}
                  </div>
                  {radarData.length > 0 ? (
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <RadarChart data={radarData} outerRadius="68%">
                          <PolarGrid stroke="#e2e8f0" />
                          <PolarAngleAxis dataKey="subject" tick={{ fontSize: 12, fill: "#334155", fontWeight: 600 }} />
                          <PolarRadiusAxis angle={30} domain={[0, 10]} tick={{ fontSize: 10 }} />
                          <Radar
                            name="GPI 得分"
                            dataKey="score"
                            stroke="#4f46e5"
                            strokeWidth={2}
                            fill="#6366f1"
                            fillOpacity={0.3}
                          />
                          <Tooltip />
                        </RadarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="py-16 text-center text-sm text-slate-400">暂未录入 GPI 报告</div>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === "preservice" && (
            <div className="space-y-6">
              {teacher.preService && (
                <div className="card-surface p-6">
                  <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                    <h2 className="font-bold text-slate-900">职前 3 日积分（满分 55）</h2>
                    <ScoreRing
                      value={teacher.preService.totalPoints}
                      max={55}
                      size={52}
                      strokeWidth={5}
                      color={teacher.preService.totalPoints >= 50 ? "#10b981" : "#f43f5e"}
                    />
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-slate-50">
                      <div className="text-slate-500">Day1</div>
                      <div className="font-bold text-slate-900 mt-1">
                        {teacher.preService.day1Attendance} / {teacher.preService.day1Task} / {teacher.preService.day1Video}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50">
                      <div className="text-slate-500">Day2</div>
                      <div className="font-bold text-slate-900 mt-1">
                        {teacher.preService.day2Attendance} / {teacher.preService.day2Task} / {teacher.preService.day2Practice} / {teacher.preService.day2Video}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50">
                      <div className="text-slate-500">Day3 考勤</div>
                      <div className="font-bold text-slate-900 mt-1">{teacher.preService.day3Attendance} / 5</div>
                    </div>
                    <div className="p-3 rounded-xl bg-indigo-50">
                      <div className="text-indigo-700 font-semibold">功底测</div>
                      <div className="font-bold text-indigo-950 mt-1">
                        {teacher.preService.subjectTestScore ?? "-"} 分
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="card-surface p-6">
                <h2 className="font-bold text-slate-900 mb-3 flex items-center gap-2">
                  <Award className="w-4 h-4 text-indigo-600" /> 终试评委打分记录
                </h2>
                {teacher.finalExams.length === 0 ? (
                  <div className="text-sm text-slate-400 py-6 text-center">暂无终试记录</div>
                ) : (
                  <div className="space-y-3">
                    {teacher.finalExams.map((ex) => (
                      <div key={ex.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 text-xs space-y-1.5">
                        <div className="flex justify-between">
                          <strong>评委：{ex.judgeName}（{ex.examRole}）</strong>
                          <span className="font-bold text-indigo-700">
                            等级 {ex.grade} · {ex.result}
                          </span>
                        </div>
                        <div className="text-slate-600">
                          内容 {ex.teachingContent} · 形式 {ex.teachingForm} · 状态 {ex.teachingState}
                        </div>
                        {ex.strengths && <div className="text-emerald-800">优点：{ex.strengths}</div>}
                        {ex.improvements && <div className="text-amber-800">待改进：{ex.improvements}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "mentor" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="card-surface p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-bold text-slate-900 whitespace-nowrap">带班与转化数据</h2>
                  {["project_supervisor", "mentor", "executive"].includes(user.role) && (
                    <button
                      type="button"
                      onClick={() => setShowMetricsModal(true)}
                      className="text-xs px-2.5 py-1 rounded-lg border border-slate-200 hover:border-indigo-300 text-slate-700 font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" /> 录入/更新月度数据
                    </button>
                  )}
                </div>
                {latestMetrics ? (
                  <div className="space-y-3 text-sm">
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2.5 rounded-xl bg-indigo-50">
                        <div className="text-xs text-indigo-600">S1</div>
                        <div className="font-extrabold text-indigo-950">{latestMetrics.s1Students}</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-sky-50">
                        <div className="text-xs text-sky-600">S2</div>
                        <div className="font-extrabold text-sky-950">{latestMetrics.s2Students}</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-teal-50">
                        <div className="text-xs text-teal-600">L1</div>
                        <div className="font-extrabold text-teal-950">{latestMetrics.l1Students}</div>
                      </div>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">体验课转化率</span>
                      <strong className="text-indigo-700">{latestMetrics.trialConversionRate}%</strong>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">续班率</span>
                      <strong className="text-emerald-700">{latestMetrics.renewalRate}%</strong>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-slate-500">退班率</span>
                      <strong>{latestMetrics.refundRate}%</strong>
                    </div>
                  </div>
                ) : (
                  <div className="py-8 text-center text-sm text-slate-400">暂无带班转化数据</div>
                )}
              </div>

              <div className="lg:col-span-2 card-surface p-6 space-y-3">
                <h2 className="font-bold text-slate-900 flex items-center gap-2">
                  <HeartHandshake className="w-4 h-4 text-amber-600" /> 带教与打卡记录
                </h2>
                {teacher.mentorshipLogs.length === 0 ? (
                  <div className="py-8 text-center text-sm text-slate-400">暂无记录</div>
                ) : (
                  teacher.mentorshipLogs.map((l) => (
                    <div key={l.id} className="p-3.5 rounded-xl border border-slate-200 text-xs">
                      <div className="flex justify-between text-slate-400 mb-1">
                        <strong className="text-slate-900">
                          {l.logType} · {l.courseLevel}
                        </strong>
                        <span>
                          {l.authorName} · {l.logDate}
                          {l.score != null && <strong className="ml-2 text-indigo-700">{l.score}分</strong>}
                        </span>
                      </div>
                      {l.strengths && <div className="text-slate-700">优势：{l.strengths}</div>}
                      {l.improvements && <div className="text-amber-800 mt-0.5">待改进：{l.improvements}</div>}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Tab 4: Strict 2-Step Locked Probation Review */}
          {tab === "probation" && (
            <div className="space-y-5 max-w-3xl">
              {/* Status Banner */}
              <div className="card-surface p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-sm font-bold text-slate-900">
                  {isLocked ? (
                    <Lock className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <UserCheck className="w-4 h-4 text-indigo-600" />
                  )}
                  <span>当前审批状态：{probStatus}</span>
                </div>
                <div className="text-xs text-slate-500">
                  权重：导师 {config.mentorWeight}% / 转化 {config.businessWeight}% / 日常 {config.dailyWeight}%
                </div>
              </div>

              {/* Step 1: Mentor Section */}
              <form onSubmit={handleMentorSubmit} className="card-surface p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-slate-900 text-sm">
                    第一步：带教导师提交评估（权重 {config.mentorWeight}%）
                  </h2>
                  {teacher.probationReview?.mentorSubmittedAt && (
                    <span className="text-xs text-emerald-700 font-semibold">
                      已提交（{teacher.probationReview.mentorSubmittedAt}）
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      导师带教评分 (0-100)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      disabled={!canMentorSubmit}
                      value={mentorForm.mentorScore}
                      onChange={(e) =>
                        setMentorForm({ ...mentorForm, mentorScore: Number(e.target.value) })
                      }
                      className="input-refined w-full px-3 py-2 font-bold disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      导师推荐意见
                    </label>
                    <select
                      disabled={!canMentorSubmit}
                      value={mentorForm.mentorRecommend}
                      onChange={(e) =>
                        setMentorForm({ ...mentorForm, mentorRecommend: e.target.value })
                      }
                      className="input-refined w-full px-3 py-2 disabled:bg-slate-100"
                    >
                      <option value="强烈推荐转正">强烈推荐转正</option>
                      <option value="建议转正">建议转正</option>
                      <option value="延期观察">延期观察</option>
                      <option value="不予转正">不予转正</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">导师评语</label>
                  <textarea
                    rows={2}
                    disabled={!canMentorSubmit}
                    value={mentorForm.mentorComment}
                    onChange={(e) =>
                      setMentorForm({ ...mentorForm, mentorComment: e.target.value })
                    }
                    className="input-refined w-full px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>

                {canMentorSubmit && (
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="btn-primary-glow px-5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                    >
                      提交至项目主管审批
                    </button>
                  </div>
                )}
              </form>

              {/* Step 2: Project Supervisor Approval & Lock */}
              <form onSubmit={handleSupervisorApprove} className="card-surface p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-slate-900 text-sm">
                    第二步：项目主管终审并锁定
                  </h2>
                  {isLocked && (
                    <span className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                      <Lock className="w-3 h-3" /> 已由 {teacher.probationReview?.approvedBy} 锁定
                    </span>
                  )}
                </div>

                {probStatus === "草稿" ? (
                  <div className="text-xs text-slate-400 py-4 text-center">
                    等待带教导师完成第一步提交后开启审批
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          授课转化分 ({config.businessWeight}%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          disabled={!canSupervisorApprove}
                          value={supForm.businessScore}
                          onChange={(e) =>
                            setSupForm({ ...supForm, businessScore: Number(e.target.value) })
                          }
                          className="input-refined w-full px-3 py-2 font-semibold disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          项目日常分 ({config.dailyWeight}%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          disabled={!canSupervisorApprove}
                          value={supForm.dailyScore}
                          onChange={(e) =>
                            setSupForm({ ...supForm, dailyScore: Number(e.target.value) })
                          }
                          className="input-refined w-full px-3 py-2 font-semibold disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          终审结论
                        </label>
                        <select
                          disabled={!canSupervisorApprove}
                          value={supForm.supervisorDecision}
                          onChange={(e) =>
                            setSupForm({ ...supForm, supervisorDecision: e.target.value })
                          }
                          className="input-refined w-full px-3 py-2 font-semibold disabled:bg-slate-100"
                        >
                          <option value="同意转正">同意转正</option>
                          <option value="延期">延期观察</option>
                          <option value="终止试用">终止试用</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">审批意见</label>
                      <input
                        disabled={!canSupervisorApprove}
                        value={supForm.supervisorComment}
                        onChange={(e) =>
                          setSupForm({ ...supForm, supervisorComment: e.target.value })
                        }
                        className="input-refined w-full px-3 py-2 text-sm disabled:bg-slate-100"
                      />
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        disabled={!canSupervisorApprove}
                        checked={supForm.isExcellent}
                        onChange={(e) =>
                          setSupForm({ ...supForm, isExcellent: e.target.checked })
                        }
                      />
                      <span>标记为优秀新师</span>
                    </label>

                    {canSupervisorApprove && (
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          className="btn-primary-glow px-5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" /> 确认终审并锁定
                        </button>
                      </div>
                    )}
                  </>
                )}
              </form>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* HR Onboard Modal */}
      <ModalPortal open={showOnboard} onClose={() => setShowOnboard(false)}>
        <form onSubmit={handleOnboard} className="space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900">办理入职：{teacher.name}</h2>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">入职日期</label>
              <input
                type="date"
                required
                value={onboardForm.onboardDate}
                onChange={(e) => setOnboardForm({ ...onboardForm, onboardDate: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">合同类型</label>
              <select
                value={onboardForm.contractType}
                onChange={(e) => setOnboardForm({ ...onboardForm, contractType: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="正式">正式劳动合同</option>
                <option value="劳务">劳务协议（未毕业）</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowOnboard(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
            >
              确认入职
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* HR Churn Modal */}
      <ModalPortal open={showChurn} onClose={() => setShowChurn(false)}>
        <form onSubmit={handleChurn} className="space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900">登记离职：{teacher.name}</h2>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">离职日期</label>
              <input
                type="date"
                required
                value={churnForm.leaveDate}
                onChange={(e) => setChurnForm({ ...churnForm, leaveDate: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">离职类别</label>
              <select
                value={churnForm.leaveCategory}
                onChange={(e) => setChurnForm({ ...churnForm, leaveCategory: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="主动离职">主动离职</option>
                <option value="被动离职">被动离职</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">离职原因 *</label>
            <input
              required
              value={churnForm.rawReason}
              onChange={(e) => setChurnForm({ ...churnForm, rawReason: e.target.value })}
              className="input-refined w-full px-3 py-2 text-sm"
              placeholder="如：通勤距离较远 / 个人学习 / 接班压力大"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">访谈备注</label>
            <textarea
              rows={2}
              value={churnForm.notes}
              onChange={(e) => setChurnForm({ ...churnForm, notes: e.target.value })}
              className="input-refined w-full px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowChurn(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-rose-600 text-white text-sm font-semibold cursor-pointer"
            >
              确认归档离职
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* HR/Training Ops: Update GPI Assessment Modal */}
      <ModalPortal open={showAssessModal} onClose={() => setShowAssessModal(false)} maxWidth="max-w-2xl">
        <form onSubmit={handleSaveAssessment} className="space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900">补录/更新 GPI 与测评原件：{teacher.name}</h2>
          <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl text-xs">
            {[
              { key: "core", label: "核心与原件" },
              { key: "risk", label: "风险项明细 (10)" },
              { key: "competency", label: "胜任力明细 (12)" },
              { key: "values", label: "价值观明细 (12)" },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setAssessSubTab(t.key as typeof assessSubTab)}
                className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-all ${
                  assessSubTab === t.key
                    ? "bg-white text-indigo-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {assessSubTab === "core" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">GPI 报告 PDF</label>
                  <input
                    type="file"
                    accept=".pdf"
                    onChange={(e) =>
                      setAssessForm({ ...assessForm, gpiPdfName: e.target.files?.[0]?.name || assessForm.gpiPdfName })
                    }
                    className="w-full"
                  />
                  {assessForm.gpiPdfName && (
                    <div className="text-[11px] text-indigo-600 mt-0.5 truncate">{assessForm.gpiPdfName}</div>
                  )}
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">初复试评价 PDF</label>
                  <input
                    type="file"
                    accept=".pdf"
                    onChange={(e) =>
                      setAssessForm({ ...assessForm, interviewPdfName: e.target.files?.[0]?.name || assessForm.interviewPdfName })
                    }
                    className="w-full"
                  />
                  {assessForm.interviewPdfName && (
                    <div className="text-[11px] text-teal-600 mt-0.5 truncate">{assessForm.interviewPdfName}</div>
                  )}
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">推荐等级</label>
                  <select
                    value={assessForm.gpiRecommendation}
                    onChange={(e) => setAssessForm({ ...assessForm, gpiRecommendation: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5"
                  >
                    <option value="强烈推荐">强烈推荐</option>
                    <option value="比较推荐">比较推荐</option>
                    <option value="谨慎推荐">谨慎推荐</option>
                    <option value="不推荐">不推荐</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">心理风险等级</label>
                  <select
                    value={assessForm.gpiRiskLevel}
                    onChange={(e) => setAssessForm({ ...assessForm, gpiRiskLevel: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5"
                  >
                    <option value="低">低</option>
                    <option value="中">中</option>
                    <option value="高">高</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">教师基础分 (0-10)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10}
                    placeholder="暂无"
                    value={assessForm.gpiBaseScore}
                    onChange={(e) => setAssessForm({ ...assessForm, gpiBaseScore: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">抗压性 (0-10)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10}
                    placeholder="暂无"
                    value={assessForm.gpiStressScore}
                    onChange={(e) => setAssessForm({ ...assessForm, gpiStressScore: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">意志力 (0-10)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10}
                    placeholder="暂无"
                    value={assessForm.gpiWillpowerScore}
                    onChange={(e) => setAssessForm({ ...assessForm, gpiWillpowerScore: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">同理心 (0-10)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10}
                    placeholder="暂无"
                    value={assessForm.gpiEmpathyScore}
                    onChange={(e) => setAssessForm({ ...assessForm, gpiEmpathyScore: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">敏锐学习 (0-10)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10}
                    placeholder="暂无"
                    value={assessForm.gpiLearningScore}
                    onChange={(e) => setAssessForm({ ...assessForm, gpiLearningScore: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">初复试关键备注</label>
                <textarea
                  rows={2}
                  value={assessForm.firstInterviewNotes}
                  onChange={(e) => setAssessForm({ ...assessForm, firstInterviewNotes: e.target.value })}
                  className="input-refined w-full px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}

          {assessSubTab === "risk" && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1 text-xs">
              {Object.keys(assessRiskMap).map((k) => (
                <div key={k}>
                  <label className="block font-semibold text-slate-600 mb-1">{k}</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10}
                    placeholder="未填"
                    value={assessRiskMap[k]}
                    onChange={(e) => setAssessRiskMap({ ...assessRiskMap, [k]: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5"
                  />
                </div>
              ))}
            </div>
          )}

          {assessSubTab === "competency" && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1 text-xs">
              {Object.keys(assessCompMap).map((k) => (
                <div key={k}>
                  <label className="block font-semibold text-slate-600 mb-1">{k}</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10}
                    placeholder="未填"
                    value={assessCompMap[k]}
                    onChange={(e) => setAssessCompMap({ ...assessCompMap, [k]: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5"
                  />
                </div>
              ))}
            </div>
          )}

          {assessSubTab === "values" && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1 text-xs">
              {Object.keys(assessValuesMap).map((k) => (
                <div key={k}>
                  <label className="block font-semibold text-slate-600 mb-1">{k}</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10}
                    placeholder="未填"
                    value={assessValuesMap[k]}
                    onChange={(e) => setAssessValuesMap({ ...assessValuesMap, [k]: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAssessModal(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
            >
              保存测评信息
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* Supervisor/Mentor: Upsert Teaching Metrics Modal */}
      <ModalPortal open={showMetricsModal} onClose={() => setShowMetricsModal(false)} maxWidth="max-w-lg">
        <form onSubmit={handleSaveMetrics} className="space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900">录入/更新月度带班与转化：{teacher.name}</h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="col-span-2">
              <label className="block font-semibold text-slate-600 mb-1">统计月份 (YYYY-MM)</label>
              <input
                required
                value={metricsForm.period}
                onChange={(e) => setMetricsForm({ ...metricsForm, period: e.target.value })}
                placeholder="2026-11"
                className="input-refined w-full px-3 py-2 font-bold"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">S1 学员数</label>
              <input
                type="number"
                min={0}
                value={metricsForm.s1Students}
                onChange={(e) => setMetricsForm({ ...metricsForm, s1Students: Number(e.target.value) })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">S2 学员数</label>
              <input
                type="number"
                min={0}
                value={metricsForm.s2Students}
                onChange={(e) => setMetricsForm({ ...metricsForm, s2Students: Number(e.target.value) })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">L1 学员数</label>
              <input
                type="number"
                min={0}
                value={metricsForm.l1Students}
                onChange={(e) => setMetricsForm({ ...metricsForm, l1Students: Number(e.target.value) })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">学员出勤率 (%)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                max={100}
                value={metricsForm.attendanceRate}
                onChange={(e) => setMetricsForm({ ...metricsForm, attendanceRate: Number(e.target.value) })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">体验课转化率 (%)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                max={100}
                value={metricsForm.trialConversionRate}
                onChange={(e) => setMetricsForm({ ...metricsForm, trialConversionRate: Number(e.target.value) })}
                className="input-refined w-full px-3 py-2 font-bold"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">续班率 (%)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                max={100}
                value={metricsForm.renewalRate}
                onChange={(e) => setMetricsForm({ ...metricsForm, renewalRate: Number(e.target.value) })}
                className="input-refined w-full px-3 py-2 font-bold"
              />
            </div>
            <div className="col-span-2">
              <label className="block font-semibold text-slate-600 mb-1">退班率 (%)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                max={100}
                value={metricsForm.refundRate}
                onChange={(e) => setMetricsForm({ ...metricsForm, refundRate: Number(e.target.value) })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">家长 / 店长反馈摘要</label>
            <textarea
              rows={2}
              value={metricsForm.parentFeedback}
              onChange={(e) => setMetricsForm({ ...metricsForm, parentFeedback: e.target.value })}
              className="input-refined w-full px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowMetricsModal(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
            >
              保存月度数据
            </button>
          </div>
        </form>
      </ModalPortal>
    </PageWrapper>
  );
}
