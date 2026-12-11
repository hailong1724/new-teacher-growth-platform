"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  HeartHandshake,
  PlusCircle,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { getTeacherRiskBadges } from "@/lib/domain";
import { PageWrapper } from "@/components/ui/MotionPrimitives";

interface MentorTeacher {
  id: string;
  name: string;
  project: string;
  classRole: string;
  stage: string;
  onboardWeeks: number;
  isUngraduated: boolean;
  majorCategory: string;
  hasCivilServicePlan: boolean;
  preService?: { totalPoints: number; first4WeeksFocus: string } | null;
  probationReview?: { status: string } | null;
  teachingMetrics: Array<{
    s1Students: number;
    s2Students: number;
    l1Students: number;
    trialConversionRate: number;
    renewalRate: number;
  }>;
  mentorshipLogs: Array<{
    id: string;
    logType: string;
    courseLevel: string;
    score: number | null;
    strengths: string;
    improvements: string;
    isAlert: boolean;
    authorName: string;
    logDate: string;
  }>;
}

export default function MentorWorkbenchPage() {
  const { user } = useAuth();
  const [teachers, setTeachers] = useState<MentorTeacher[]>([]);
  const [mentorOverdueDays, setMentorOverdueDays] = useState(7);
  const [activeId, setActiveId] = useState("");
  const [logForm, setLogForm] = useState({
    logType: "磨课记录",
    courseLevel: "体验课",
    score: "85",
    strengths: "",
    improvements: "",
    scenarioSimulated: true,
    isAlert: false,
  });
  const [toast, setToast] = useState("");

  const load = () => {
    Promise.all([
      fetch("/api/teachers?stage=项目试用期").then((r) => r.json()),
      fetch("/api/config").then((r) => r.json()),
    ]).then(([tRes, cRes]) => {
      const list = (tRes.teachers || []) as MentorTeacher[];
      setTeachers(list);
      if (!activeId && list[0]) setActiveId(list[0].id);
      if (typeof cRes?.config?.mentorOverdueDays === "number") {
        setMentorOverdueDays(cRes.config.mentorOverdueDays);
      }
    });
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeTeacher = teachers.find((t) => t.id === activeId);

  const nowMs = Date.now();
  const overdueCount = teachers.filter((t) => {
    const latest = t.mentorshipLogs[0];
    if (!latest) return true;
    const diffDays = (nowMs - new Date(latest.logDate).getTime()) / (1000 * 86400);
    return diffDays > mentorOverdueDays;
  }).length;
  const pendingEvalCount = teachers.filter(
    (t) => !t.probationReview || t.probationReview.status === "草稿"
  ).length;
  const totalLogCount = teachers.reduce((sum, t) => sum + t.mentorshipLogs.length, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId) return;
    const res = await fetch("/api/mentorship", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        teacherId: activeId,
        ...logForm,
      }),
    });
    if (res.ok) {
      setToast(`已保存 ${activeTeacher?.name} 的「${logForm.logType}」`);
      setLogForm({ ...logForm, strengths: "", improvements: "", isAlert: false });
      load();
    }
  };

  return (
    <PageWrapper className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
          <HeartHandshake className="w-6 h-6 text-amber-600" />
          我的带教工作台（{teachers.length} 人）
        </h1>
      </div>

      {/* 导师专属 4 KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-surface p-4">
          <div className="text-xs font-semibold text-slate-500">名下试用期新师</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{teachers.length} 人</div>
        </div>
        <div className="card-surface p-4">
          <div className="text-xs font-semibold text-slate-500">
            超 {mentorOverdueDays} 天待补记录
          </div>
          <div className="text-2xl font-extrabold text-rose-600 mt-1">{overdueCount} 人</div>
        </div>
        <div className="card-surface p-4">
          <div className="text-xs font-semibold text-slate-500">待我提交转正评估</div>
          <div className="text-2xl font-extrabold text-amber-600 mt-1">{pendingEvalCount} 人</div>
        </div>
        <div className="card-surface p-4">
          <div className="text-xs font-semibold text-slate-500">累计已提交带教记录</div>
          <div className="text-2xl font-extrabold text-indigo-700 mt-1">{totalLogCount} 条</div>
        </div>
      </div>

      {teachers.length === 0 ? (
        <div className="card-surface p-10 text-center text-sm text-slate-500">
          当前名下暂无处于试用期的带教新师
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {teachers.map((t) => {
              const m = t.teachingMetrics[0];
              const badges = getTeacherRiskBadges(t, user?.role);
              const selected = t.id === activeId;
              return (
                <div
                  key={t.id}
                  onClick={() => setActiveId(t.id)}
                  className={`card-surface p-4 cursor-pointer transition-all ${
                    selected ? "ring-2 ring-indigo-600 border-indigo-400" : "hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white font-bold flex items-center justify-center shrink-0">
                        {t.name.slice(0, 1)}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 text-sm truncate">{t.name}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {t.project} · 第{t.onboardWeeks}周
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {(!t.probationReview || t.probationReview.status === "草稿") && (
                        <Link
                          href={`/teachers/${t.id}?tab=probation`}
                          onClick={(e) => e.stopPropagation()}
                          className="text-[11px] px-2 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold whitespace-nowrap"
                        >
                          去填转正评估
                        </Link>
                      )}
                      <Link
                        href={`/teachers/${t.id}?tab=mentor`}
                        onClick={(e) => e.stopPropagation()}
                        className="text-[11px] px-2.5 py-1 rounded-md bg-slate-100 hover:bg-indigo-600 text-slate-700 hover:text-white font-semibold whitespace-nowrap"
                      >
                        详情
                      </Link>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 mt-3 text-center text-[11px]">
                    <div className="p-2 rounded-lg bg-slate-50">
                      <div className="text-slate-400">学员量</div>
                      <div className="font-bold text-slate-800">
                        {m ? m.s1Students + m.s2Students + m.l1Students : 0}人
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-indigo-50/70">
                      <div className="text-indigo-600">体验转化</div>
                      <div className="font-bold text-indigo-900">
                        {m ? `${m.trialConversionRate}%` : "-"}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-emerald-50/70">
                      <div className="text-emerald-600">续班率</div>
                      <div className="font-bold text-emerald-900">
                        {m ? `${m.renewalRate}%` : "-"}
                      </div>
                    </div>
                  </div>

                  {badges.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2.5">
                      {badges.map((b, i) => (
                        <span
                          key={i}
                          className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold"
                        >
                          {b.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {activeTeacher && (
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
              <form onSubmit={handleSubmit} className="lg:col-span-2 card-surface p-5 space-y-4">
                <h2 className="font-extrabold text-slate-900 flex items-center gap-2">
                  <PlusCircle className="w-4 h-4 text-indigo-600" />
                  新增带教记录：{activeTeacher.name}
                </h2>

                {toast && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" /> {toast}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">类型</label>
                    <select
                      value={logForm.logType}
                      onChange={(e) => setLogForm({ ...logForm, logType: e.target.value })}
                      className="input-refined w-full px-2 py-2"
                    >
                      <option value="磨课记录">磨课记录</option>
                      <option value="线下督课">线下督课</option>
                      <option value="线上督课">线上督课</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">课级</label>
                    <select
                      value={logForm.courseLevel}
                      onChange={(e) => setLogForm({ ...logForm, courseLevel: e.target.value })}
                      className="input-refined w-full px-2 py-2"
                    >
                      {["体验课", "S1", "S2", "L1", "常规课"].map((lv) => (
                        <option key={lv} value={lv}>{lv}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">评分</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={logForm.score}
                      onChange={(e) => setLogForm({ ...logForm, score: e.target.value })}
                      className="input-refined w-full px-2 py-2 font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">优势亮点</label>
                  <textarea
                    rows={2}
                    required
                    value={logForm.strengths}
                    onChange={(e) => setLogForm({ ...logForm, strengths: e.target.value })}
                    className="input-refined w-full px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">待改进项</label>
                  <textarea
                    rows={2}
                    required
                    value={logForm.improvements}
                    onChange={(e) => setLogForm({ ...logForm, improvements: e.target.value })}
                    className="input-refined w-full px-3 py-2 text-xs"
                  />
                </div>

                <div className="space-y-2 text-xs text-slate-700">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={logForm.scenarioSimulated}
                      onChange={(e) =>
                        setLogForm({ ...logForm, scenarioSimulated: e.target.checked })
                      }
                    />
                    <span>已演练课堂突发情景模拟</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-rose-700 font-semibold">
                    <input
                      type="checkbox"
                      checked={logForm.isAlert}
                      onChange={(e) => setLogForm({ ...logForm, isAlert: e.target.checked })}
                    />
                    <span>触发动态上课预警</span>
                  </label>
                </div>

                <button
                  type="submit"
                  className="btn-primary-glow w-full py-2.5 rounded-xl text-sm font-semibold cursor-pointer"
                >
                  保存记录
                </button>
              </form>

              <div className="lg:col-span-3 space-y-4">
                {activeTeacher.preService?.first4WeeksFocus && (
                  <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200">
                    <div className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5 mb-1">
                      <Sparkles className="w-4 h-4 text-amber-600" />
                      职前移交 · 前 4 周带教重点
                    </div>
                    <p className="text-xs text-amber-950 leading-relaxed">
                      {activeTeacher.preService.first4WeeksFocus}
                    </p>
                  </div>
                )}

                <div className="card-surface p-5 space-y-3">
                  <h3 className="font-bold text-slate-900 text-sm">
                    {activeTeacher.name} · 历史带教记录
                  </h3>
                  {activeTeacher.mentorshipLogs.map((l) => (
                    <div
                      key={l.id}
                      className={`p-3.5 rounded-xl border text-xs ${
                        l.isAlert
                          ? "border-rose-200 bg-rose-50/45"
                          : "border-slate-200/80 bg-slate-50/50"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-bold">
                            {l.logType}
                          </span>
                          <span>{l.courseLevel}</span>
                          {l.isAlert && (
                            <span className="inline-flex items-center gap-1 text-rose-700 font-bold">
                              <AlertTriangle className="w-3.5 h-3.5" /> 重点关注
                            </span>
                          )}
                        </div>
                        <span className="text-slate-400">
                          {l.authorName} · {l.logDate}
                          {l.score != null && (
                            <strong className="ml-2 text-indigo-700">{l.score}分</strong>
                          )}
                        </span>
                      </div>
                      {l.strengths && <p className="mt-2 text-slate-700">优势：{l.strengths}</p>}
                      {l.improvements && <p className="mt-1 text-slate-700">改进：{l.improvements}</p>}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </PageWrapper>
  );
}
