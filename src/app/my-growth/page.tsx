"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp } from "lucide-react";
import {
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { PageWrapper, ScoreRing } from "@/components/ui/MotionPrimitives";

interface MyProfile {
  id: string;
  name: string;
  project: string;
  classRole: string;
  stage: string;
  mentorName: string;
  onboardWeeks: number;
  preService?: {
    totalPoints: number;
    subjectTestScore: number | null;
  } | null;
  finalExams?: Array<{
    teachingContent: string;
    teachingForm: string;
    teachingState: string;
    grade: string;
  }>;
  teachingMetrics?: Array<{
    period: string;
    attendanceRate: number;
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
    authorName: string;
    logDate: string;
  }>;
}

const RUBRIC_SCORE_MAP: Record<string, number> = {
  优秀: 95,
  合格: 80,
  不合格: 55,
};

function getStageStepIndex(stage: string): number {
  if (stage === "待入营") return 0;
  if (stage === "职前培训中" || stage === "职前淘汰") return 1;
  if (stage === "待入职") return 2;
  if (stage === "项目试用期") return 3;
  if (stage === "独立阶段") return 4;
  return 0;
}

export default function MyGrowthPage() {
  const [me, setMe] = useState<MyProfile | null>(null);
  const [showNote, setShowNote] = useState(false);
  const [note, setNote] = useState("");
  const [checkingIn, setCheckingIn] = useState(false);
  const [doneMsg, setDoneMsg] = useState("");

  const load = () => {
    fetch("/api/teachers")
      .then((r) => r.json())
      .then((d) => {
        setMe((d.teachers || [])[0] || null);
      });
  };

  useEffect(() => {
    load();
  }, []);

  const today = new Date().toISOString().slice(0, 10);
  const checkedToday = Boolean(
    me?.mentorshipLogs.some((l) => l.logType === "新师自打卡" && l.logDate === today)
  );

  const handleQuickCheckin = async () => {
    if (!me) return;
    setCheckingIn(true);
    setDoneMsg("");
    const res = await fetch("/api/mentorship", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        logType: "新师自打卡",
        strengths: "已完成今日出勤与磨课打卡",
        improvements: note.trim(),
      }),
    });
    setCheckingIn(false);
    if (res.ok) {
      setDoneMsg("今日打卡已完成");
      setNote("");
      setShowNote(false);
      load();
    }
  };

  if (!me) {
    return <div className="py-12 text-center text-sm text-slate-500">加载个人成长看板中...</div>;
  }

  const latestExam = me.finalExams?.[0];
  const examScore = latestExam
    ? Math.round(
        ((RUBRIC_SCORE_MAP[latestExam.teachingContent] ?? 75) +
          (RUBRIC_SCORE_MAP[latestExam.teachingForm] ?? 75) +
          (RUBRIC_SCORE_MAP[latestExam.teachingState] ?? 75)) /
          3
      )
    : null;

  const logScores = me.mentorshipLogs
    .map((l) => l.score)
    .filter((s): s is number => typeof s === "number");
  const avgMentorLogScore = logScores.length
    ? Math.round(logScores.reduce((a, b) => a + b, 0) / logScores.length)
    : null;

  const latestAttendance =
    me.teachingMetrics?.[0]?.attendanceRate && me.teachingMetrics[0].attendanceRate > 0
      ? Math.round(me.teachingMetrics[0].attendanceRate)
      : null;

  const realDimensions = [
    typeof me.preService?.subjectTestScore === "number"
      ? { dim: "学科功底", value: Math.round(me.preService.subjectTestScore) }
      : null,
    me.preService
      ? { dim: "职前积分", value: Math.round((me.preService.totalPoints / 55) * 100) }
      : null,
    examScore !== null ? { dim: "终试综合", value: examScore } : null,
    avgMentorLogScore !== null ? { dim: "磨课督课", value: avgMentorLogScore } : null,
    latestAttendance !== null ? { dim: "课堂出勤", value: latestAttendance } : null,
  ].filter((x): x is { dim: string; value: number } => x !== null);

  const steps = ["人力筛选", "职前培训", "终试入职", "项目带教", "顺利转正"];
  const currentIdx = getStageStepIndex(me.stage);

  return (
    <PageWrapper className="space-y-6">
      <div className="hero-aurora p-6 lg:p-7 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              {me.name} · {me.project}（{me.classRole}）
            </h1>
            <p className="text-sm text-indigo-100/90 mt-1">
              带教导师：{me.mentorName || "待分配"} · {me.stage}
              {me.onboardWeeks > 0 ? ` 第 ${me.onboardWeeks} 周` : ""}
            </p>
          </div>
          <div className="bg-white/12 border border-white/20 rounded-2xl px-4 py-3 flex items-center gap-3">
            <ScoreRing
              value={me.preService?.totalPoints ?? 0}
              max={55}
              size={48}
              strokeWidth={5}
              color="#34d399"
              trackColor="rgba(255,255,255,0.22)"
            />
            <div>
              <div className="text-xs text-indigo-100">职前积分</div>
              <div className="text-base font-extrabold">
                {me.preService ? `${me.preService.totalPoints} / 55` : "待录入"}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-5">
          {steps.map((s, idx) => (
            <div
              key={s}
              className={`rounded-xl px-3 py-2 text-xs text-center font-semibold ${
                idx < currentIdx
                  ? "bg-emerald-400/22 border border-emerald-300/30 text-white"
                  : idx === currentIdx
                    ? "bg-white text-indigo-950 font-extrabold shadow-sm"
                    : "bg-white/8 border border-white/10 text-indigo-200/80"
              }`}
            >
              {idx < currentIdx ? "✓ " : ""}
              {s}
            </div>
          ))}
        </div>
      </div>

      {/* 1-Click Check-in Card */}
      <div className="card-surface p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CheckCircle2
              className={`w-6 h-6 ${checkedToday ? "text-emerald-600" : "text-indigo-600"}`}
            />
            <div>
              <div className="font-bold text-slate-900 text-sm">
                今日出勤与磨课打卡（{today}）
              </div>
              <div className="text-xs text-slate-500">
                {checkedToday ? "今天已打卡" : "点击右侧按钮即可完成今日打卡"}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNote(!showNote)}
              className="text-xs text-slate-500 hover:text-indigo-600 inline-flex items-center gap-1 px-2.5 py-2 cursor-pointer"
            >
              附言(选填)
              {showNote ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              disabled={checkingIn}
              onClick={handleQuickCheckin}
              className="btn-primary-glow px-5 py-2.5 rounded-xl text-sm font-bold cursor-pointer"
            >
              {checkingIn ? "提交中..." : checkedToday ? "再次打卡" : "一键今日打卡"}
            </button>
          </div>
        </div>

        {showNote && (
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="选填：如今天有需要导师协助的问题可写在这里..."
            className="input-refined w-full px-3.5 py-2 text-xs"
          />
        )}

        {doneMsg && (
          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            {doneMsg}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface p-6">
          <h2 className="font-bold text-slate-900 mb-2">个人教学能力雷达</h2>
          {realDimensions.length >= 3 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={realDimensions} outerRadius="62%">
                  <PolarGrid stroke="#e2e8f0" />
                  <PolarAngleAxis dataKey="dim" tick={{ fontSize: 12, fill: "#334155", fontWeight: 600 }} />
                  <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                  <Radar
                    name="真实评估得分"
                    dataKey="value"
                    stroke="#4f46e5"
                    strokeWidth={2}
                    fill="#6366f1"
                    fillOpacity={0.32}
                  />
                  <Tooltip />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="py-12 text-center space-y-3">
              <p className="text-xs text-slate-500">
                随着功底测、终试与导师评分陆续录入，个人能力雷达将自动生成
              </p>
              {realDimensions.length > 0 && (
                <div className="flex flex-wrap justify-center gap-2">
                  {realDimensions.map((d) => (
                    <span
                      key={d.dim}
                      className="px-3 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700"
                    >
                      {d.dim}：<strong>{d.value}</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="card-surface p-6 space-y-3">
          <h2 className="font-bold text-slate-900">导师反馈与打卡记录</h2>
          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {me.mentorshipLogs.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">暂无导师反馈与打卡记录</div>
            ) : (
              me.mentorshipLogs.map((l) => (
                <div key={l.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/75 text-xs">
                  <div className="flex justify-between text-slate-400 mb-1">
                    <strong className="text-slate-800">
                      {l.logType} · {l.courseLevel}
                    </strong>
                    <span>{l.logDate}</span>
                  </div>
                  {l.strengths && <p className="text-slate-700">{l.strengths}</p>}
                  {l.improvements && (
                    <p className="text-amber-800 mt-1">待改进：{l.improvements}</p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </PageWrapper>
  );
}
