"use client";

import React, { useEffect, useState } from "react";
import * as XLSX from "xlsx";
import { Award, Shuffle, CheckCircle2, XCircle, Lock, Gavel, Download } from "lucide-react";
import { PROJECTS, RubricLevel, evaluateFinalExamRule } from "@/lib/domain";
import { useAuth } from "@/components/AuthContext";
import { PageWrapper } from "@/components/ui/MotionPrimitives";

interface CohortItem {
  id: string;
  name: string;
  drawLocked: boolean;
  drawLockedAt: string | null;
}

interface ExamTeacher {
  id: string;
  name: string;
  project: string;
  classRole: string;
  stage: string;
  cohortId: string | null;
  drawOrder: number | null;
  finalDecisionStatus: string;
  finalDecisionBy: string;
  preService?: { totalPoints: number } | null;
  finalExams: Array<{
    id: string;
    judgeName: string;
    examRole: string;
    teachingContent: string;
    teachingForm: string;
    teachingState: string;
    grade: string;
    result: string;
    transferProject: string | null;
    overrideReason: string;
    strengths: string;
    improvements: string;
  }>;
}

const LEVELS: RubricLevel[] = ["优秀", "合格", "不合格"];

export default function FinalExamPage() {
  const { user, can } = useAuth();
  const [cohorts, setCohorts] = useState<CohortItem[]>([]);
  const [projects, setProjects] = useState<string[]>([...PROJECTS]);
  const [cohortId, setCohortId] = useState("");
  const [teachers, setTeachers] = useState<ExamTeacher[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [form, setForm] = useState({
    examRole: "主班",
    teachingContent: "合格" as RubricLevel,
    teachingForm: "合格" as RubricLevel,
    teachingState: "合格" as RubricLevel,
    grade: "B+",
    result: "通过",
    transferProject: "宝贝素养",
    overrideReason: "",
    strengths: "",
    improvements: "",
  });
  const [decisionForm, setDecisionForm] = useState({
    decision: "通过",
    finalProject: "宝贝素养",
    finalClassRole: "主班",
    note: "",
  });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = (cid = cohortId) => {
    Promise.all([
      fetch("/api/config").then((r) => r.json()),
      fetch(`/api/teachers${cid ? `?cohortId=${cid}` : ""}`).then((r) => r.json()),
    ]).then(([cRes, tRes]) => {
      const cList = (cRes.cohorts || []) as CohortItem[];
      setCohorts(cList);
      if (Array.isArray(cRes.projects) && cRes.projects.length > 0) {
        setProjects(cRes.projects);
      }
      if (!cid && cList[0]) {
        setCohortId(cList[0].id);
      }
      const list = ((tRes.teachers || []) as ExamTeacher[])
        .filter((t) => (t.preService?.totalPoints ?? 0) >= 50)
        .sort((a, b) => (a.drawOrder ?? 999) - (b.drawOrder ?? 999));
      setTeachers(list);
      if ((!selectedId || !list.some((t) => t.id === selectedId)) && list[0]) {
        setSelectedId(list[0].id);
      }
    });
  };

  useEffect(() => {
    load(cohortId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cohortId]);

  const currentCohort = cohorts.find((c) => c.id === cohortId);
  const selectedTeacher = teachers.find((t) => t.id === selectedId);
  const ruleCheck = evaluateFinalExamRule(
    form.teachingContent,
    form.teachingForm,
    form.teachingState
  );
  const needsOverride = !ruleCheck.passed && form.result !== "不通过";
  const canFinalize = can("approve_probation");

  const handleDrawAndLock = async () => {
    if (!cohortId) return;
    setError("");
    setMessage("");
    const res = await fetch("/api/final-exam", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cohortId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "抽签失败");
      return;
    }
    setMessage(`已完成本期 ${data.count} 人终试抽签并锁定顺位（${data.lockedAt}）`);
    load(cohortId);
  };

  const handleSubmitJudge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setError("");
    setMessage("");
    const res = await fetch("/api/final-exam", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        teacherId: selectedId,
        drawOrder: selectedTeacher?.drawOrder ?? 1,
        ...form,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "提交失败");
      return;
    }
    setMessage(`评委 ${user?.name} 已提交 ${selectedTeacher?.name} 的独立打分`);
    setForm({ ...form, strengths: "", improvements: "", overrideReason: "" });
    load(cohortId);
  };

  const handleFinalize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setError("");
    setMessage("");
    const res = await fetch("/api/final-exam", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teacherId: selectedId, ...decisionForm }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "拍板失败");
      return;
    }
    setMessage(
      `已确认 ${selectedTeacher?.name} 终试综合结论：${decisionForm.decision}（通过者已进入待分配导师池）`
    );
    load(cohortId);
  };

  const handleExportExamSummary = () => {
    const exportRows = teachers.map((t, idx) => ({
      抽签顺位: t.drawOrder ?? idx + 1,
      姓名: t.name,
      归属项目: t.project,
      定岗: t.classRole,
      职前积分: t.preService?.totalPoints ?? "-",
      综合拍板结论: t.finalDecisionStatus,
      拍板人: t.finalDecisionBy || "-",
      评委人数: t.finalExams.length,
      评委打分明细: t.finalExams
        .map(
          (ex) =>
            `[${ex.judgeName}] ${ex.teachingContent}/${ex.teachingForm}/${ex.teachingState} (${ex.grade} · ${ex.result})`
        )
        .join("；"),
      优点汇总: t.finalExams.map((ex) => ex.strengths).filter(Boolean).join("；"),
      待改进汇总: t.finalExams.map((ex) => ex.improvements).filter(Boolean).join("；"),
    }));
    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "终试评委汇总表");
    XLSX.writeFile(wb, `${currentCohort?.name || "终试"}_评委打分汇总表.xlsx`);
  };

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            终试抽签与评委打分
          </h1>
          <select
            value={cohortId}
            onChange={(e) => setCohortId(e.target.value)}
            className="input-refined px-3 py-1.5 text-xs font-semibold"
          >
            {cohorts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.drawLocked ? "(已抽签锁定)" : "(未抽签)"}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {can("export_reports") && (
            <button
              type="button"
              onClick={handleExportExamSummary}
              disabled={teachers.length === 0}
              className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-indigo-300 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" /> 导出汇总表 (.xlsx)
            </button>
          )}
          {currentCohort?.drawLocked ? (
            <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-600">
              <Lock className="w-3.5 h-3.5" />
              抽签已锁定（{currentCohort.drawLockedAt || "已完成"}）
            </div>
          ) : (
            user &&
            ["training_ops", "executive"].includes(user.role) && (
              <button
                onClick={handleDrawAndLock}
                className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Shuffle className="w-4 h-4" /> 执行本期抽签并锁定
              </button>
            )
          )}
        </div>
      </div>

      {message && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Queue */}
        <div className="card-surface p-5 space-y-2.5">
          <div className="flex items-center justify-between px-1 pb-1">
            <span className="text-xs font-bold text-slate-500">本期终试队列</span>
            <span className="text-xs font-bold text-indigo-600">{teachers.length} 人</span>
          </div>
          {teachers.map((t, idx) => {
            const active = t.id === selectedId;
            return (
              <button
                key={t.id}
                onClick={() => setSelectedId(t.id)}
                className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-center justify-between cursor-pointer ${
                  active
                    ? "bg-indigo-50 border-indigo-300"
                    : "bg-white border-slate-200/70 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="w-7 h-7 rounded-lg bg-slate-900 text-white text-xs font-bold flex items-center justify-center">
                    #{t.drawOrder ?? idx + 1}
                  </span>
                  <div>
                    <div className="text-sm font-bold text-slate-900">{t.name}</div>
                    <div className="text-xs text-slate-500">
                      {t.project} · {t.finalDecisionStatus}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                  {t.finalExams.length} 评委
                </span>
              </button>
            );
          })}
        </div>

        {/* Right: Judge Form + Multi-Judge Summary & Final Decision */}
        <div className="lg:col-span-2 space-y-5">
          <form onSubmit={handleSubmitJudge} className="card-surface p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Award className="w-5 h-5 text-indigo-600" />
                评委独立打分：{selectedTeacher?.name || "请选择"}
              </h2>
              <span className="text-xs px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
                当前评委：{user?.name}（自动绑定）
              </span>
            </div>

            <div className="space-y-2.5">
              {[
                { key: "teachingContent", title: "1. 教学内容" },
                { key: "teachingForm", title: "2. 教学形式" },
                { key: "teachingState", title: "3. 教学状态" },
              ].map((dim) => (
                <div
                  key={dim.key}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between"
                >
                  <span className="text-sm font-bold text-slate-800">{dim.title}</span>
                  <div className="flex gap-1.5">
                    {LEVELS.map((lv) => {
                      const active = form[dim.key as keyof typeof form] === lv;
                      return (
                        <button
                          key={lv}
                          type="button"
                          onClick={() => setForm({ ...form, [dim.key]: lv })}
                          className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                            active
                              ? lv === "优秀"
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : lv === "合格"
                                ? "bg-indigo-600 text-white border-indigo-600"
                                : "bg-rose-600 text-white border-rose-600"
                              : "bg-white text-slate-600 border-slate-200"
                          }`}
                        >
                          {lv}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div
              className={`p-3 rounded-xl border flex items-center gap-2 text-xs font-bold ${
                ruleCheck.passed
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-rose-50 border-rose-200 text-rose-900"
              }`}
            >
              {ruleCheck.passed ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{ruleCheck.reason}</span>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">等级</label>
                <select
                  value={form.grade}
                  onChange={(e) => setForm({ ...form, grade: e.target.value })}
                  className="input-refined w-full px-3 py-2 font-semibold"
                >
                  {["A", "B+", "B", "B-", "C"].map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">建议岗位</label>
                <select
                  value={form.examRole}
                  onChange={(e) => setForm({ ...form, examRole: e.target.value })}
                  className="input-refined w-full px-3 py-2 font-semibold"
                >
                  <option value="主班">主班</option>
                  <option value="配班">配班</option>
                  <option value="转岗评估">转岗评估</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">评委建议</label>
                <select
                  value={form.result}
                  onChange={(e) => setForm({ ...form, result: e.target.value })}
                  className="input-refined w-full px-3 py-2 font-semibold"
                >
                  <option value="通过">通过</option>
                  <option value="跨项目转岗推荐">跨项目转岗推荐</option>
                  <option value="不通过">不通过</option>
                </select>
              </div>
            </div>

            {needsOverride && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 space-y-1.5">
                <label className="block text-xs font-bold text-rose-900">
                  特批理由 *（当前评级未达标，若建议通过/转岗必须说明理由）
                </label>
                <input
                  required
                  value={form.overrideReason}
                  onChange={(e) => setForm({ ...form, overrideReason: e.target.value })}
                  className="input-refined w-full px-3 py-2 text-xs"
                  placeholder="说明为何特批建议通过..."
                />
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">优点</label>
                <textarea
                  rows={2}
                  value={form.strengths}
                  onChange={(e) => setForm({ ...form, strengths: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">待改进项</label>
                <textarea
                  rows={2}
                  value={form.improvements}
                  onChange={(e) => setForm({ ...form, improvements: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="btn-primary-glow px-5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                提交本人评分
              </button>
            </div>
          </form>

          {/* Multi-Judge Summary + Supervisor Final Decision */}
          {selectedTeacher && (
            <div className="card-surface p-6 space-y-4">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Gavel className="w-4 h-4 text-indigo-600" />
                已收评委评分汇总（{selectedTeacher.finalExams.length} 位）与综合拍板
              </h3>

              {selectedTeacher.finalExams.length > 0 && (
                <div className="space-y-2">
                  {selectedTeacher.finalExams.map((ex) => (
                    <div
                      key={ex.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs flex flex-wrap justify-between gap-2"
                    >
                      <div>
                        <strong>{ex.judgeName}</strong>：{ex.teachingContent} / {ex.teachingForm} / {ex.teachingState} · 等级 <strong>{ex.grade}</strong> · 建议 <strong>{ex.result}</strong>
                        {ex.overrideReason && (
                          <span className="text-rose-700 ml-2">（特批：{ex.overrideReason}）</span>
                        )}
                      </div>
                      <div className="text-slate-500">{ex.improvements || ex.strengths}</div>
                    </div>
                  ))}
                </div>
              )}

              {canFinalize && (
                <form
                  onSubmit={handleFinalize}
                  className="pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs items-end"
                >
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">综合结论</label>
                    <select
                      value={decisionForm.decision}
                      onChange={(e) =>
                        setDecisionForm({ ...decisionForm, decision: e.target.value })
                      }
                      className="input-refined w-full px-2.5 py-2 font-semibold"
                    >
                      <option value="通过">通过（入待分配池）</option>
                      <option value="跨项目转岗">跨项目转岗</option>
                      <option value="不通过">不通过（淘汰）</option>
                    </select>
                  </div>
                  {decisionForm.decision === "跨项目转岗" && (
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">目标项目</label>
                      <select
                        value={decisionForm.finalProject}
                        onChange={(e) =>
                          setDecisionForm({ ...decisionForm, finalProject: e.target.value })
                        }
                        className="input-refined w-full px-2.5 py-2 font-semibold"
                      >
                        {projects.map((p) => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">定岗</label>
                    <select
                      value={decisionForm.finalClassRole}
                      onChange={(e) =>
                        setDecisionForm({ ...decisionForm, finalClassRole: e.target.value })
                      }
                      className="input-refined w-full px-2.5 py-2 font-semibold"
                    >
                      <option value="主班">主班</option>
                      <option value="配班">配班</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800 cursor-pointer"
                  >
                    确认拍板
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </PageWrapper>
  );
}
