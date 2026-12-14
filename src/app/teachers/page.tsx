"use client";
import {majorTypes,schoolTypes} from "@/lib/hire-background";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Plus,
  Search,
  Filter,
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  FileSearch,
} from "lucide-react";
import {
  CAMPUSES,
  GLOBAL_SCOPE_ROLES,
  PROJECT_LEAD_ROLES,
  PROJECTS,
  STAGES,
  TRAINING_OPS_ROLES,
  getTeacherRiskBadges,
} from "@/lib/domain";
import { useAuth } from "@/components/AuthContext";
import { PageWrapper, ModalPortal, ScoreRing } from "@/components/ui/MotionPrimitives";

interface TeacherRow {
  id: string;
  candidateCode: string;
  name: string;
  university: string;
  schoolTag: string;
  education: string;
  major: string;
  majorCategory: string;
  graduationYear: number;
  isUngraduated: boolean;
  hasCivilServicePlan: boolean;
  targetCampus?: string;
  stage: string;
  project: string;
  classRole: string;
  mentorName: string;
  onboardWeeks: number;
  isExcellent: boolean;
  cohort?: { pointsThreshold?: number } | null;
  assessment?: { gpiRiskLevel: string; gpiStressScore: number; gpiBaseScore: number } | null;
  preService?: { totalPoints: number; subjectTestScore: number | null } | null;
  probationReview?: { status: string } | null;
  matchedTrackingBadges?: Array<{ label: string; severity: "high" | "positive" }>;
}

interface CohortOption {
  id: string;
  name: string;
  status: string;
}

const STAGE_STYLES: Record<string, string> = {
  待入营: "bg-slate-100 text-slate-700 border-slate-200",
  职前培训中: "bg-sky-50 text-sky-800 border-sky-200",
  二培待分班: "bg-amber-50 text-amber-800 border-amber-200",
  待总监审批: "bg-violet-50 text-violet-800 border-violet-200",
  待人力核验: "bg-teal-50 text-teal-800 border-teal-200",
  待校长终审: "bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200",
  职前淘汰: "bg-zinc-100 text-zinc-600 border-zinc-200",
  待入职: "bg-cyan-50 text-cyan-800 border-cyan-200",
  岗前培训中: "bg-blue-50 text-blue-800 border-blue-200",
  项目试用期: "bg-indigo-50 text-indigo-800 border-indigo-200",
  独立阶段: "bg-emerald-50 text-emerald-800 border-emerald-200",
  短期离职: "bg-rose-50 text-rose-800 border-rose-200",
  常规离职: "bg-slate-100 text-slate-700 border-slate-200",
  试用期淘汰: "bg-rose-100 text-rose-900 border-rose-300",
};

const INITIAL_FORM = {
  name: "",
  gender: "女",
  age: "23",
  phone: "",
  email: "",
  hometown: "",
  residenceArea: "",
  targetCampus: "",
  university: "",
  schoolTag: "",
  education: "本科",
  major: "",
  majorCategory: "",
  graduationYear: "",
  certStatus: "已持证",
  channel: "BOSS直聘",
  expectedSalary: "8K-10K",
  hasCivilServicePlan: false,
  priorBackground: "",
  commStyleSummary: "",
  stage: "待入营",
  cohortId: "",
  project: "双语故事",
  classRole: "主班",
  gpiPdfName: "",
  gpiPdfKey: "",
  interviewPdfName: "",
  interviewPdfKey: "",
  firstInterviewNotes: "",
  gpiRecommendation: "比较推荐",
  gpiRiskLevel: "低",
  gpiBaseScore: "",
  gpiStressScore: "",
  gpiWillpowerScore: "",
  gpiEmpathyScore: "",
  gpiLearningScore: "",
  gpiRiskDetails: {} as Record<string, number>,
  gpiCompetency: {} as Record<string, number>,
  gpiValues: {} as Record<string, number>,
};

export default function TeachersRosterPage() {
  const { user, can, hasRole } = useAuth();
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [projects, setProjects] = useState<string[]>([...PROJECTS]);
  const [campuses, setCampuses] = useState<string[]>([...CAMPUSES]);
  const [cohorts, setCohorts] = useState<CohortOption[]>([]);
  const [pointsThreshold, setPointsThreshold] = useState(50);
  const [stage, setStage] = useState("全部");
  const [project, setProject] = useState("全部");
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [uploadingKind, setUploadingKind] = useState<"gpi" | "interview" | null>(null);
  const [uploadErr, setUploadErr] = useState("");
  const [parseTip, setParseTip] = useState("");
  const [createdBanner, setCreatedBanner] = useState("");
  const [form, setForm] = useState(INITIAL_FORM);

  const canCreate = can("manage_teachers");
  const showSensitive = can("view_sensitive_gpi");
  const roleInitRef = useRef(false);

  const load = () => {
    const params = new URLSearchParams();
    if (stage !== "全部") params.set("stage", stage);
    if (project !== "全部") params.set("project", project);
    if (search.trim()) params.set("q", search.trim());
    fetch(`/api/teachers?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => setTeachers(d.teachers || []));
  };

  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.projects) && d.projects.length > 0) {
          setProjects(d.projects);
        }
        if (Array.isArray(d.campuses) && d.campuses.length > 0) {
          setCampuses(d.campuses);
        }
        if (Array.isArray(d.cohorts)) {
          setCohorts(d.cohorts);
        }
        if (typeof d.config?.pointsThreshold === "number") {
          setPointsThreshold(d.config.pointsThreshold);
        }
      });
  }, []);

  useEffect(() => {
    if (!user || roleInitRef.current) return;
    roleInitRef.current = true;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("action") === "new" && canCreate) {
      setShowAdd(true);
    }
    if (
      hasRole("trainer", ...TRAINING_OPS_ROLES) &&
      !hasRole(...GLOBAL_SCOPE_ROLES, ...PROJECT_LEAD_ROLES)
    ) {
      setStage("职前培训中");
    }
  }, [user, canCreate, hasRole]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, project]);

  const handleUploadAndParseGpi = async (file?: File) => {
    if (!file) return;
    setUploadErr("");
    setParseTip("");
    setUploadingKind("gpi");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/files/parse-gpi", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setUploadErr(data.error || "GPI PDF 上传与解析失败");
        return;
      }
      const p = data.parsed || {};
      setForm((prev) => ({
        ...prev,
        gpiPdfName: data.stored?.name || file.name,
        gpiPdfKey: data.stored?.key || "",
        gpiRecommendation: p.recommendation || prev.gpiRecommendation,
        gpiRiskLevel: p.riskLevel || prev.gpiRiskLevel,
        gpiBaseScore: p.baseScore !== undefined ? String(p.baseScore) : prev.gpiBaseScore,
        gpiStressScore: p.stressScore !== undefined ? String(p.stressScore) : prev.gpiStressScore,
        gpiWillpowerScore:
          p.willpowerScore !== undefined ? String(p.willpowerScore) : prev.gpiWillpowerScore,
        gpiEmpathyScore:
          p.empathyScore !== undefined ? String(p.empathyScore) : prev.gpiEmpathyScore,
        gpiLearningScore:
          p.learningScore !== undefined ? String(p.learningScore) : prev.gpiLearningScore,
        gpiRiskDetails: p.riskDetails || {},
        gpiCompetency: p.competency || {},
        gpiValues: p.values || {},
      }));
      if (data.matchedCount > 0) {
        setParseTip(`已存储原件并自动解析回填 ${data.matchedCount} 项北森 GPI 指标`);
      } else {
        setParseTip(data.warnings?.[0] || "已存储原件，未识别到文本指标，请手动填写关键分");
      }
    } finally {
      setUploadingKind(null);
    }
  };

  const handleUploadInterviewPdf = async (file?: File) => {
    if (!file) return;
    setUploadErr("");
    setUploadingKind("interview");
    try {
      const fd = new FormData();
      fd.append("kind", "interview");
      fd.append("file", file);
      const res = await fetch("/api/files/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setUploadErr(data.error || "PDF 上传失败");
        return;
      }
      setForm((prev) => ({
        ...prev,
        interviewPdfName: data.name,
        interviewPdfKey: data.key,
      }));
    } finally {
      setUploadingKind(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const res = await fetch("/api/teachers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (!res.ok) {
      setUploadErr(data.error || "新建候选人失败");
      return;
    }
    setShowAdd(false);
    setUploadErr("");
    setParseTip("");
    if (data.autoAccount?.created) {
      setCreatedBanner(
        `已为 ${form.name} 建档并自动开通新师账号：${data.autoAccount.username}。本地设密请联系账号管理员领取个人激活码。`
      );
    } else {
      setCreatedBanner(`已新建候选人档案：${form.name}（${form.stage}）`);
    }
    setForm(INITIAL_FORM);
    load();
  };

  const isScopedSupervisor =
    hasRole(...PROJECT_LEAD_ROLES) &&
    !hasRole(...GLOBAL_SCOPE_ROLES, ...TRAINING_OPS_ROLES, "mentor_supervisor", "trainer");
  const scopedProjects =
    user?.projects && user.projects.length > 0 ? user.projects : user?.project ? [user.project] : [];
  const projectFilterOptions = isScopedSupervisor ? scopedProjects : projects;

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
          新师档案库
        </h1>
        {canCreate && (
          <button
            onClick={() => {
              setUploadErr("");
              setParseTip("");
              setShowAdd(true);
            }}
            className="btn-primary-glow px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" /> 新建候选人档案
          </button>
        )}
      </div>

      {createdBanner && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between">
          <span>{createdBanner}</span>
          <button
            type="button"
            onClick={() => setCreatedBanner("")}
            className="text-emerald-700 hover:underline cursor-pointer"
          >
            关闭
          </button>
        </div>
      )}

      <div className="card-surface p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && load()}
            placeholder="搜索姓名、编号、毕业院校、专业..."
            className="input-refined w-full pl-10 pr-3 py-2 text-sm"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            className="input-refined text-sm px-3 py-2"
          >
            <option value="全部">全部阶段</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          {isScopedSupervisor && scopedProjects.length <= 1 ? (
            <span className="text-xs px-3 py-2 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold whitespace-nowrap">
              已自动锁定本项目：{scopedProjects[0] || "未分配"}
            </span>
          ) : (
            <select
              value={project}
              onChange={(e) => setProject(e.target.value)}
              className="input-refined text-sm px-3 py-2"
            >
              <option value="全部">{isScopedSupervisor ? "全部管辖项目" : "全部项目"}</option>
              {projectFilterOptions.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          )}
          <button
            onClick={load}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
          >
            筛选
          </button>
        </div>

        {hasRole("hr_lead", "hr_specialist") && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs pt-1 border-t border-slate-100 w-full">
            <span className="text-slate-500 font-semibold">HR 常用视角：</span>
            {["全部", "待入营", "职前培训中", "待人力核验", "待校长终审", "待入职", "项目试用期"].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStage(s)}
                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                  stage === s
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="card-surface overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200/80 bg-slate-50/75 text-[11px] font-bold text-slate-500">
              <th className="py-3.5 px-5">新师与学历</th>
              <th className="py-3.5 px-4">项目 / 校区 / 导师</th>
              <th className="py-3.5 px-4">当前阶段</th>
              <th className="py-3.5 px-4">职前积分 / 功底测</th>
              {showSensitive && <th className="py-3.5 px-4">GPI 与关注提示</th>}
              <th className="py-3.5 px-5 text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {teachers.map((t) => {
              const risks = getTeacherRiskBadges(t, user?.roles, showSensitive, pointsThreshold);
              const pts = t.preService?.totalPoints ?? 0;
              const threshold = t.cohort?.pointsThreshold ?? pointsThreshold;
              return (
                <tr key={t.id} className="hover:bg-indigo-50/35 transition-colors group">
                  <td className="py-4 px-5">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/teachers/${t.id}`}
                        className="font-bold text-slate-900 group-hover:text-indigo-600"
                      >
                        {t.name}
                      </Link>
                      <span className="text-[11px] font-mono text-slate-400">{t.candidateCode}</span>
                      {t.isExcellent && (
                        <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                          <Sparkles className="w-2.5 h-2.5" /> 优秀
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {t.university}（{t.schoolTag}）· {t.education} · {t.major} · {t.graduationYear ? t.graduationYear+"届" : "毕业年待补录"}
                    </div>
                  </td>

                  <td className="py-4 px-4 whitespace-nowrap">
                    <div className="font-semibold text-slate-800">
                      {t.project} <span className="text-xs font-normal text-slate-500">({t.classRole})</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {t.targetCampus ? `${t.targetCampus} · ` : ""}
                      导师：<strong className="text-slate-700">{t.mentorName || "待分配"}</strong>
                    </div>
                  </td>

                  <td className="py-4 px-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border whitespace-nowrap ${
                        STAGE_STYLES[t.stage] || "bg-slate-100 text-slate-700 border-slate-200"
                      }`}
                    >
                      {t.stage === "独立阶段" && <CheckCircle2 className="w-3 h-3" />}
                      {t.stage}
                    </span>
                    {t.stage === "项目试用期" && (
                      <div className="text-[11px] text-indigo-600 font-medium mt-1 flex items-center gap-1.5">
                        <span>入职第 {t.onboardWeeks} 周</span>
                        {t.probationReview?.status === "待主管审批" && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                            待终审转正
                          </span>
                        )}
                      </div>
                    )}
                  </td>

                  <td className="py-4 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-2.5">
                      <ScoreRing
                        value={pts}
                        max={55}
                        size={42}
                        strokeWidth={4}
                        color={pts >= threshold ? "#10b981" : "#f43f5e"}
                      />
                      <div className="text-xs text-slate-500">
                        <div>功底测</div>
                        <strong className="text-slate-800">
                          {t.preService?.subjectTestScore ?? "-"} 分
                        </strong>
                      </div>
                    </div>
                  </td>

                  {showSensitive && (
                    <td className="py-4 px-4">
                      <div className="text-xs text-slate-600">
                        基础 <strong>{t.assessment?.gpiBaseScore ?? "-"}</strong> · 抗压{" "}
                        <strong>{t.assessment?.gpiStressScore ?? "-"}</strong>
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {risks.slice(0, 3).map((r, i) => (
                          <span
                            key={i}
                            className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                              r.severity === "high"
                                ? "bg-rose-50 text-rose-700 border border-rose-200"
                                : r.severity === "positive"
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : "bg-amber-50 text-amber-800 border border-amber-200"
                            }`}
                          >
                            {r.severity === "positive" ? (
                              <Sparkles className="w-2.5 h-2.5 shrink-0" />
                            ) : (
                              <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                            )}
                            {r.label}
                          </span>
                        ))}
                      </div>
                    </td>
                  )}

                  <td className="py-4 px-5 text-right whitespace-nowrap">
                    <Link
                      href={`/teachers/${t.id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 group-hover:bg-indigo-600 text-xs font-semibold text-slate-700 group-hover:text-white transition-all whitespace-nowrap"
                    >
                      查看档案 <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* HR New Candidate Modal with Full Fields + Auto GPI PDF Parser */}
      <ModalPortal open={showAdd} onClose={() => setShowAdd(false)} maxWidth="max-w-3xl">
        <form onSubmit={handleCreate} className="space-y-4 max-h-[82vh] overflow-y-auto pr-1">
          <h2 className="text-lg font-extrabold text-slate-900">新建新师候选人档案（初复试通过）</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">姓名 *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">建档流转阶段</label>
              <select
                value={form.stage}
                onChange={(e) => setForm({ ...form, stage: e.target.value })}
                className="input-refined w-full px-3 py-2 font-semibold"
              >
                <option value="待入营">待入营（追踪到营率）</option>
                <option value="职前培训中">直接进入职前培训中</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">报考项目</label>
              <select
                value={form.project}
                onChange={(e) => setForm({ ...form, project: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                {projects.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">性别 / 年龄</label>
              <div className="flex gap-1.5">
                <select
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value })}
                  className="input-refined w-20 px-2 py-2"
                >
                  <option value="女">女</option>
                  <option value="男">男</option>
                </select>
                <input
                  type="number"
                  min={18}
                  max={60}
                  value={form.age}
                  onChange={(e) => setForm({ ...form, age: e.target.value })}
                  className="input-refined flex-1 px-2 py-2"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">手机号</label>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="138..."
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">户籍</label>
              <input
                value={form.hometown}
                onChange={(e) => setForm({ ...form, hometown: e.target.value })}
                placeholder="如：北京海淀"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">现居住区域（通勤评估）</label>
              <input
                value={form.residenceArea}
                onChange={(e) => setForm({ ...form, residenceArea: e.target.value })}
                placeholder="如：通州梨园"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">目标授课校区</label>
              <select
                value={form.targetCampus}
                onChange={(e) => setForm({ ...form, targetCampus: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="">待定 / 统筹分配</option>
                {campuses.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">最高学历</label>
              <select
                value={form.education}
                onChange={(e) => setForm({ ...form, education: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="本科">本科</option>
                <option value="硕士">硕士</option>
                <option value="博士">博士</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">毕业院校</label>
              <input
                value={form.university}
                onChange={(e) => setForm({ ...form, university: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">学校标签</label>
              <select
                value={form.schoolTag}
                onChange={(e) => setForm({ ...form, schoolTag: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="">待补录</option>
                {schoolTypes.map(x=><option key={x}>{x}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">专业</label>
              <input
                value={form.major}
                onChange={(e) => setForm({ ...form, major: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">专业类别</label>
              <select aria-label="专业类别" className="input-refined w-full px-3 py-2" value={form.majorCategory}
                onChange={e=>setForm({...form,majorCategory:e.target.value})}>
                <option value="">待补录</option>
                {majorTypes.map(x=><option key={x}>{x}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">毕业年份</label>
              <input
                type="number"
                min={1900} max={2099} placeholder="待补录"
                value={form.graduationYear}
                onChange={(e) => setForm({ ...form, graduationYear: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">教资状态</label>
              <select
                value={form.certStatus}
                onChange={(e) => setForm({ ...form, certStatus: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="已持证">已持证</option>
                <option value="笔试已通过">笔试已通过</option>
                <option value="无教资">无教资</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">期望薪资 / 渠道</label>
              <div className="flex gap-1.5">
                <input
                  value={form.expectedSalary}
                  onChange={(e) => setForm({ ...form, expectedSalary: e.target.value })}
                  className="input-refined w-20 px-2 py-2"
                />
                <select
                  value={form.channel}
                  onChange={(e) => setForm({ ...form, channel: e.target.value })}
                  className="input-refined flex-1 px-2 py-2"
                >
                  {["BOSS直聘", "智联", "校招", "内推", "公众号"].map((ch) => (
                    <option key={ch} value={ch}>{ch}</option>
                  ))}
                </select>
              </div>
            </div>
            {form.stage === "职前培训中" && (
              <div>
                <label className="block font-semibold text-slate-600 mb-1">归属期次</label>
                <select
                  value={form.cohortId}
                  onChange={(e) => setForm({ ...form, cohortId: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                >
                  <option value="">默认最新期次</option>
                  {cohorts.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="col-span-2 flex items-end pb-1">
              <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.hasCivilServicePlan}
                  onChange={(e) => setForm({ ...form, hasCivilServicePlan: e.target.checked })}
                />
                <span>有考公 / 考研 / 编制备考计划</span>
              </label>
            </div>
            <div className="col-span-2">
              <label className="block font-semibold text-slate-600 mb-1">
                过往工作 / 实习背景简述（导师与主管可见，辅助接手交接）
              </label>
              <input
                value={form.priorBackground}
                onChange={(e) => setForm({ ...form, priorBackground: e.target.value })}
                placeholder="如：曾任小学英语助教半年 / 有少儿研学带团经验"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div className="col-span-2">
              <label className="block font-semibold text-slate-600 mb-1">
                脱敏沟通风格与抗压适配建议（对导师/主管可见，不含心理敏感原分）
              </label>
              <input
                value={form.commStyleSummary}
                onChange={(e) => setForm({ ...form, commStyleSummary: e.target.value })}
                placeholder="如：反馈建议时多给正面铺垫再拆实操动作；高节奏下注意排课循序渐进"
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <FileSearch className="w-3.5 h-3.5 text-indigo-600" />
                北森 GPI 测评与初复试原件（上传 GPI PDF 自动解析回填）
              </span>
            </div>
            {uploadErr && (
              <div className="p-2 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold">
                {uploadErr}
              </div>
            )}
            {parseTip && (
              <div className="p-2 rounded-lg bg-indigo-50 text-indigo-800 text-xs font-semibold">
                {parseTip}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">GPI 报告 PDF 原件（自动解析）</label>
                <input
                  type="file"
                  accept=".pdf"
                  onChange={(e) => handleUploadAndParseGpi(e.target.files?.[0])}
                  className="text-xs w-full"
                />
                {uploadingKind === "gpi" && (
                  <div className="text-[11px] text-indigo-600 mt-0.5">正在上传并解析 GPI 指标...</div>
                )}
                {form.gpiPdfKey && (
                  <div className="text-[11px] text-emerald-700 mt-0.5 truncate">
                    ✓ 已存储：{form.gpiPdfName}
                  </div>
                )}
              </div>
              <div>
                <label className="block text-slate-600 mb-1">初复试评价 PDF 原件</label>
                <input
                  type="file"
                  accept=".pdf"
                  onChange={(e) => handleUploadInterviewPdf(e.target.files?.[0])}
                  className="text-xs w-full"
                />
                {uploadingKind === "interview" && (
                  <div className="text-[11px] text-indigo-600 mt-0.5">正在上传 PDF...</div>
                )}
                {form.interviewPdfKey && (
                  <div className="text-[11px] text-emerald-700 mt-0.5 truncate">
                    ✓ 已存储：{form.interviewPdfName}
                  </div>
                )}
              </div>
              <div>
                <label className="block text-slate-600 mb-1">GPI 推荐等级</label>
                <select
                  value={form.gpiRecommendation}
                  onChange={(e) => setForm({ ...form, gpiRecommendation: e.target.value })}
                  className="input-refined w-full px-2.5 py-1.5"
                >
                  <option value="强烈推荐">强烈推荐</option>
                  <option value="比较推荐">比较推荐</option>
                  <option value="谨慎推荐">谨慎推荐</option>
                  <option value="不推荐">不推荐</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">心理风险等级</label>
                <select
                  value={form.gpiRiskLevel}
                  onChange={(e) => setForm({ ...form, gpiRiskLevel: e.target.value })}
                  className="input-refined w-full px-2.5 py-1.5"
                >
                  <option value="低">低</option>
                  <option value="中">中</option>
                  <option value="高">高</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">教师基础分 (0-10)</label>
                <input
                  type="number"
                  step="0.1"
                  max={10}
                  min={0}
                  value={form.gpiBaseScore}
                  onChange={(e) => setForm({ ...form, gpiBaseScore: e.target.value })}
                  placeholder="可上传PDF自动解析"
                  className="input-refined w-full px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">抗压性得分 (0-10)</label>
                <input
                  type="number"
                  step="0.1"
                  max={10}
                  min={0}
                  value={form.gpiStressScore}
                  onChange={(e) => setForm({ ...form, gpiStressScore: e.target.value })}
                  placeholder="可上传PDF自动解析"
                  className="input-refined w-full px-2.5 py-1.5"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">初复试关键摘要备注</label>
              <input
                value={form.firstInterviewNotes}
                onChange={(e) => setForm({ ...form, firstInterviewNotes: e.target.value })}
                placeholder="如：表达流畅、抗压需重点观察..."
                className="input-refined w-full px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
            >
              确认建档
            </button>
          </div>
        </form>
      </ModalPortal>
    </PageWrapper>
  );
}
