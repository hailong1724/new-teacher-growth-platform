"use client";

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
} from "lucide-react";
import { PROJECTS, STAGES, getTeacherRiskBadges } from "@/lib/domain";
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
  stage: string;
  project: string;
  classRole: string;
  mentorName: string;
  onboardWeeks: number;
  isExcellent: boolean;
  assessment?: { gpiRiskLevel: string; gpiStressScore: number; gpiBaseScore: number } | null;
  preService?: { totalPoints: number; subjectTestScore: number | null } | null;
  probationReview?: { status: string } | null;
  matchedTrackingBadges?: Array<{ label: string; severity: "high" | "positive" }>;
}

const STAGE_STYLES: Record<string, string> = {
  待入营: "bg-slate-100 text-slate-700 border-slate-200",
  职前培训中: "bg-sky-50 text-sky-800 border-sky-200",
  职前淘汰: "bg-zinc-100 text-zinc-600 border-zinc-200",
  待入职: "bg-cyan-50 text-cyan-800 border-cyan-200",
  项目试用期: "bg-indigo-50 text-indigo-800 border-indigo-200",
  独立阶段: "bg-emerald-50 text-emerald-800 border-emerald-200",
  短期离职: "bg-rose-50 text-rose-800 border-rose-200",
};

export default function TeachersRosterPage() {
  const { user, can } = useAuth();
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [projects, setProjects] = useState<string[]>([...PROJECTS]);
  const [stage, setStage] = useState("全部");
  const [project, setProject] = useState("全部");
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    name: "",
    university: "",
    schoolTag: "指定语言类",
    major: "",
    majorCategory: "语言专业",
    graduationYear: String(new Date().getFullYear()),
    project: "双语故事",
    classRole: "主班",
    channel: "BOSS直聘",
    gpiPdfName: "",
    interviewPdfName: "",
    gpiRecommendation: "比较推荐",
    gpiRiskLevel: "低",
    gpiBaseScore: "",
    gpiStressScore: "",
  });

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
      });
  }, []);

  useEffect(() => {
    if (!user || roleInitRef.current) return;
    roleInitRef.current = true;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("action") === "new" && canCreate) {
      setShowAdd(true);
    }
    if (["trainer", "training_ops"].includes(user.role)) {
      setStage("职前培训中");
    }
  }, [user, canCreate]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, project]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    await fetch("/api/teachers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setShowAdd(false);
    setForm({
      name: "",
      university: "",
      schoolTag: "指定语言类",
      major: "",
      majorCategory: "语言专业",
      graduationYear: String(new Date().getFullYear()),
      project: "双语故事",
      classRole: "主班",
      channel: "BOSS直聘",
      gpiPdfName: "",
      interviewPdfName: "",
      gpiRecommendation: "比较推荐",
      gpiRiskLevel: "低",
      gpiBaseScore: "",
      gpiStressScore: "",
    });
    load();
  };

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
          新师档案库
        </h1>
        {canCreate && (
          <button
            onClick={() => setShowAdd(true)}
            className="btn-primary-glow px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" /> 新建候选人档案
          </button>
        )}
      </div>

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
          {user?.role === "project_supervisor" && user.project ? (
            <span className="text-xs px-3 py-2 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold whitespace-nowrap">
              已自动锁定本项目：{user.project}
            </span>
          ) : (
            <select
              value={project}
              onChange={(e) => setProject(e.target.value)}
              className="input-refined text-sm px-3 py-2"
            >
              <option value="全部">全部项目</option>
              {projects.map((p) => (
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

        {user?.role === "hr" && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs pt-1 border-t border-slate-100 w-full">
            <span className="text-slate-500 font-semibold">HR 常用视角：</span>
            {["全部", "待入职", "职前培训中", "项目试用期"].map((s) => (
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
              <th className="py-3.5 px-4">项目与导师</th>
              <th className="py-3.5 px-4">当前阶段</th>
              <th className="py-3.5 px-4">职前积分 / 功底测</th>
              {showSensitive && <th className="py-3.5 px-4">GPI 与关注提示</th>}
              <th className="py-3.5 px-5 text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {teachers.map((t) => {
              const risks = getTeacherRiskBadges(t, user?.role, showSensitive);
              const pts = t.preService?.totalPoints ?? 0;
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
                      {t.university}（{t.schoolTag}）· {t.education} · {t.major} · {t.graduationYear}届
                    </div>
                  </td>

                  <td className="py-4 px-4 whitespace-nowrap">
                    <div className="font-semibold text-slate-800">
                      {t.project} <span className="text-xs font-normal text-slate-500">({t.classRole})</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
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
                        color={pts >= 50 ? "#10b981" : "#f43f5e"}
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

      {/* HR New Candidate Modal with PDF + Key GPI Scores */}
      <ModalPortal open={showAdd} onClose={() => setShowAdd(false)} maxWidth="max-w-2xl">
        <form onSubmit={handleCreate} className="space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900">新建新师候选人档案（初复试通过）</h2>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">姓名 *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">报考项目</label>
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
              <label className="block text-xs font-semibold text-slate-600 mb-1">毕业院校</label>
              <input
                value={form.university}
                onChange={(e) => setForm({ ...form, university: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">学校标签</label>
              <select
                value={form.schoolTag}
                onChange={(e) => setForm({ ...form, schoolTag: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="指定语言类">指定语言类</option>
                <option value="指定师范类">指定师范类</option>
                <option value="211">211</option>
                <option value="双一流">双一流</option>
                <option value="普通本科">普通本科</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">专业</label>
              <input
                value={form.major}
                onChange={(e) => setForm({ ...form, major: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">毕业年份</label>
              <input
                type="number"
                value={form.graduationYear}
                onChange={(e) => setForm({ ...form, graduationYear: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="text-xs font-bold text-slate-800">GPI 测评与初复试报告（上传原件 + 关键分值）</div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">GPI 报告 PDF 原件</label>
                <input
                  type="file"
                  accept=".pdf"
                  onChange={(e) =>
                    setForm({ ...form, gpiPdfName: e.target.files?.[0]?.name || "" })
                  }
                  className="text-xs w-full"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">初复试评价 PDF 原件</label>
                <input
                  type="file"
                  accept=".pdf"
                  onChange={(e) =>
                    setForm({ ...form, interviewPdfName: e.target.files?.[0]?.name || "" })
                  }
                  className="text-xs w-full"
                />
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
                  placeholder="留空则稍后补录"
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
                  placeholder="留空则稍后补录"
                  className="input-refined w-full px-2.5 py-1.5"
                />
              </div>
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
