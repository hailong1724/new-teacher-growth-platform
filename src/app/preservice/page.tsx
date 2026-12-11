"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  AlertCircle,
  Save,
  Plus,
  Archive,
  Users,
  ArrowRightLeft,
  UserX,
  ShieldCheck,
  Ban,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { PageWrapper, ModalPortal } from "@/components/ui/MotionPrimitives";
import {
  PRESERVICE_FOCUS_TAGS,
  calcPreServiceTotal,
  parseStringListJson,
} from "@/lib/domain";

interface CohortItem {
  id: string;
  name: string;
  status: string;
  pointsThreshold?: number;
}

interface PreRow {
  teacherId: string;
  candidateCode: string;
  name: string;
  project: string;
  stage: string;
  cohortId: string | null;
  specialExamOverride: boolean;
  day1Attendance: number;
  day1Task: number;
  day1Video: number;
  day2Attendance: number;
  day2Task: number;
  day2Practice: number;
  day2Video: number;
  day3Attendance: number;
  subjectTestScore: number | "";
  trainerStageEval: string;
  trainerAttitudeEval: string;
  trainerSocialEval: string;
  first4WeeksFocus: string;
  focusTags: string[];
}

interface PendingCandidate {
  id: string;
  candidateCode: string;
  name: string;
  project: string;
  university: string;
  schoolTag: string;
  targetCampus?: string;
}

export default function PreServicePage() {
  const { can } = useAuth();
  const [cohorts, setCohorts] = useState<CohortItem[]>([]);
  const [globalThreshold, setGlobalThreshold] = useState(50);
  const [cohortId, setCohortId] = useState("全部");
  const [dayTab, setDayTab] = useState<"day1" | "day2" | "day3" | "handoff">("day1");
  const [rows, setRows] = useState<PreRow[]>([]);
  const [pendingPool, setPendingPool] = useState<PendingCandidate[]>([]);
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [selectedPendingIds, setSelectedPendingIds] = useState<string[]>([]);
  const [enrollCohortId, setEnrollCohortId] = useState("");
  const [createdAccounts, setCreatedAccounts] = useState<
    Array<{ name: string; username: string; initialPassword?: string }>
  >([]);
  const [actionModal, setActionModal] = useState<{
    type: "transfer_cohort" | "drop_out" | "override_exam_entry" | "mark_noshow";
    teacherId: string;
    name: string;
  } | null>(null);
  const [actionReason, setActionReason] = useState("");
  const [transferTargetCohortId, setTransferTargetCohortId] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [showNewCohort, setShowNewCohort] = useState(false);
  const [newCohort, setNewCohort] = useState({
    name: "",
    businessLine: "素养+素质",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    pointsThreshold: 50,
  });

  const canManageCohort = can("manage_cohorts");
  const canScore = can("score_preservice");
  const selectedCohortObj = cohorts.find((c) => c.id === cohortId);
  const activeThreshold = selectedCohortObj?.pointsThreshold ?? globalThreshold;

  const load = (selectedCohort = cohortId) => {
    const q = selectedCohort !== "全部" ? `?cohortId=${selectedCohort}` : "";
    Promise.all([
      fetch("/api/config").then((r) => r.json()),
      fetch(`/api/teachers${q}`).then((r) => r.json()),
      fetch("/api/teachers?stage=待入营").then((r) => r.json()),
    ]).then(([cRes, tRes, pRes]) => {
      const cohortList = (cRes.cohorts || []) as CohortItem[];
      setCohorts(cohortList);
      if (!enrollCohortId) {
        const activeCohort = cohortList.find((c) => c.status === "进行中") || cohortList[0];
        if (activeCohort) setEnrollCohortId(activeCohort.id);
      }
      if (typeof cRes.config?.pointsThreshold === "number") {
        setGlobalThreshold(cRes.config.pointsThreshold);
      }
      setPendingPool((pRes.teachers || []) as PendingCandidate[]);
      const list = (tRes.teachers || []) as Array<{
        id: string;
        candidateCode: string;
        name: string;
        project: string;
        stage: string;
        cohortId: string | null;
        specialExamOverride?: boolean;
        preService?: Record<string, unknown> | null;
      }>;
      const filteredList =
        selectedCohort === "全部"
          ? list.filter((t) => t.stage === "职前培训中")
          : list.filter((t) => t.stage !== "待入营");
      setRows(
        filteredList.map((t) => ({
          teacherId: t.id,
          candidateCode: t.candidateCode,
          name: t.name,
          project: t.project,
          stage: t.stage,
          cohortId: t.cohortId,
          specialExamOverride: Boolean(t.specialExamOverride),
          day1Attendance: Number(t.preService?.day1Attendance ?? 0),
          day1Task: Number(t.preService?.day1Task ?? 0),
          day1Video: Number(t.preService?.day1Video ?? 0),
          day2Attendance: Number(t.preService?.day2Attendance ?? 0),
          day2Task: Number(t.preService?.day2Task ?? 0),
          day2Practice: Number(t.preService?.day2Practice ?? 0),
          day2Video: Number(t.preService?.day2Video ?? 0),
          day3Attendance: Number(t.preService?.day3Attendance ?? 0),
          subjectTestScore:
            t.preService?.subjectTestScore != null
              ? Number(t.preService.subjectTestScore)
              : "",
          trainerStageEval: String(t.preService?.trainerStageEval ?? ""),
          trainerAttitudeEval: String(t.preService?.trainerAttitudeEval ?? ""),
          trainerSocialEval: String(t.preService?.trainerSocialEval ?? ""),
          first4WeeksFocus: String(t.preService?.first4WeeksFocus ?? ""),
          focusTags: parseStringListJson(
            typeof t.preService?.focusTagsJson === "string"
              ? t.preService.focusTagsJson
              : undefined
          ),
        }))
      );
    });
  };

  useEffect(() => {
    load(cohortId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cohortId]);

  const updateCell = (
    idx: number,
    field: keyof PreRow,
    val: string | number,
    max?: number
  ) => {
    setRows((prev) => {
      const next = [...prev];
      if (typeof val === "number" && max !== undefined) {
        const clamped = Math.max(0, Math.min(max, Number.isNaN(val) ? 0 : val));
        next[idx] = { ...next[idx], [field]: clamped };
      } else {
        next[idx] = { ...next[idx], [field]: val };
      }
      return next;
    });
  };

  const handleSaveAll = async () => {
    setSaving(true);
    setMsg("");
    const res = await fetch("/api/preservice", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rows }),
    });
    const data = await res.json();
    setSaving(false);
    if (res.ok) {
      setMsg(`已保存本页 ${data.saved} 名学员的积分与评价`);
    } else {
      setMsg(data.error || "保存失败");
    }
  };

  const handleCreateCohort = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/cohorts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newCohort),
    });
    const data = await res.json();
    if (res.ok) {
      setShowNewCohort(false);
      setNewCohort({
        name: "",
        businessLine: "素养+素质",
        startDate: new Date().toISOString().slice(0, 10),
        endDate: new Date().toISOString().slice(0, 10),
        pointsThreshold: 50,
      });
      setMsg(`已新建培训期次：${data.cohort.name}`);
      setCohortId(data.cohort.id);
      load(data.cohort.id);
    } else {
      setMsg(data.error || "新建期次失败");
    }
  };

  const toggleFocusTag = (idx: number, tag: string) => {
    setRows((prev) => {
      const next = [...prev];
      const cur = next[idx].focusTags || [];
      next[idx] = {
        ...next[idx],
        focusTags: cur.includes(tag) ? cur.filter((t) => t !== tag) : [...cur, tag],
      };
      return next;
    });
  };

  const handleBatchEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedPendingIds.length === 0 || !enrollCohortId) return;
    const res = await fetch("/api/preservice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "batch_enroll",
        teacherIds: selectedPendingIds,
        cohortId: enrollCohortId,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setShowEnrollModal(false);
      setSelectedPendingIds([]);
      setCreatedAccounts(data.createdAccounts || []);
      setMsg(`已将 ${data.enrolled} 名候选人编入期次「${data.cohortName}」并转为职前培训中`);
      setCohortId(enrollCohortId);
      load(enrollCohortId);
    } else {
      setMsg(data.error || "入营分班失败");
    }
  };

  const handleBatchEliminateBelow = async () => {
    const belowIds = rows
      .filter((r) => calcPreServiceTotal(r) < activeThreshold && !r.specialExamOverride && r.stage === "职前培训中")
      .map((r) => r.teacherId);
    if (belowIds.length === 0) {
      setMsg("当前页没有未破格且低于门槛的在训学员");
      return;
    }
    if (!confirm(`确定将当前 ${belowIds.length} 名积分低于 ${activeThreshold} 分（且未破格）的学员标记为「职前淘汰」吗？`)) {
      return;
    }
    const res = await fetch("/api/preservice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "eliminate_below_threshold",
        teacherIds: belowIds,
        reason: `职前积分未达到 ${activeThreshold} 分准入门槛`,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setMsg(`已批量标记 ${data.eliminated ?? belowIds.length} 名学员为「职前淘汰」`);
      load(cohortId);
    } else {
      setMsg(data.error || "操作失败");
    }
  };

  const handleSingleEliminate = async (r: PreRow) => {
    if (!confirm(`确定淘汰「${r.name}」吗？其账号将被停用。`)) return;
    const res = await fetch("/api/preservice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "eliminate_below_threshold",
        teacherId: r.teacherId,
        reason: `职前积分（${calcPreServiceTotal(r)}）低于 ${activeThreshold} 分准入门槛`,
      }),
    });
    if (res.ok) {
      setMsg(`已将「${r.name}」标记为职前淘汰`);
      load(cohortId);
    }
  };

  const submitActionModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    const payload: Record<string, unknown> = {
      action: actionModal.type,
      teacherId: actionModal.teacherId,
      reason: actionReason,
    };
    if (actionModal.type === "transfer_cohort") {
      payload.cohortId = transferTargetCohortId;
    }
    const res = await fetch("/api/preservice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.ok) {
      setActionModal(null);
      setActionReason("");
      setMsg(`已完成对「${actionModal.name}」的操作`);
      load(cohortId);
    } else {
      setMsg(data.error || "操作失败");
    }
  };

  const handleToggleCohortStatus = async () => {
    if (!selectedCohortObj) return;
    const nextStatus = selectedCohortObj.status === "进行中" ? "已结营" : "进行中";
    const res = await fetch("/api/cohorts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: selectedCohortObj.id, status: nextStatus }),
    });
    if (res.ok) {
      setMsg(`期次「${selectedCohortObj.name}」已切换为：${nextStatus}`);
      load(cohortId);
    }
  };

  return (
    <PageWrapper className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            职前训练营
          </h1>
          <select
            value={cohortId}
            onChange={(e) => setCohortId(e.target.value)}
            className="input-refined px-3 py-1.5 text-xs font-semibold"
          >
            <option value="全部">全部期次</option>
            {cohorts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}（{c.status}）
              </option>
            ))}
          </select>
          {canManageCohort && (
            <>
              <button
                type="button"
                onClick={() => {
                  setSelectedPendingIds(pendingPool.map((p) => p.id));
                  setShowEnrollModal(true);
                }}
                className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 hover:bg-amber-100 text-xs font-semibold text-amber-900 inline-flex items-center gap-1 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" /> 待入营分班池 ({pendingPool.length})
              </button>
              <button
                type="button"
                onClick={() => setShowNewCohort(true)}
                className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-indigo-300 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> 新建期次
              </button>
              {selectedCohortObj && (
                <button
                  type="button"
                  onClick={handleToggleCohortStatus}
                  className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-amber-300 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                  {selectedCohortObj.status === "进行中" ? "结营归档" : "重新开启"}
                </button>
              )}
              {rows.some((r) => calcPreServiceTotal(r) < activeThreshold && !r.specialExamOverride && r.stage === "职前培训中") && (
                <button
                  type="button"
                  onClick={handleBatchEliminateBelow}
                  className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 text-xs font-semibold text-rose-700 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Ban className="w-3.5 h-3.5" /> 一键淘汰未达标
                </button>
              )}
            </>
          )}
        </div>

        {canScore && (
          <button
            onClick={handleSaveAll}
            disabled={saving}
            className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? "保存中..." : "保存全班本页打分"}
          </button>
        )}
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
          {msg}
        </div>
      )}

      {createdAccounts.length > 0 && (
        <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs space-y-1.5">
          <div className="flex items-center justify-between font-bold">
            <span>入营自动开通的新教师账号（首次登录请提醒修改初始密码）：</span>
            <button
              type="button"
              onClick={() => setCreatedAccounts([])}
              className="text-indigo-600 hover:underline cursor-pointer"
            >
              关闭
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {createdAccounts.map((acc) => (
              <span key={acc.username} className="px-2.5 py-1 rounded-lg bg-white border border-indigo-100 font-mono">
                {acc.name}: {acc.username} / {acc.initialPassword || "NewTeacher@2026"}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Day Tabs (Excel-like daily entry) */}
      <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1.5 rounded-xl border border-slate-200/70 w-fit">
        {[
          { k: "day1", label: "Day 1 打分（满分20）" },
          { k: "day2", label: "Day 2 打分（满分30）" },
          { k: "day3", label: "Day 3 考勤与功底测" },
          { k: "handoff", label: "培训师移交评价" },
        ].map((t) => (
          <button
            key={t.k}
            onClick={() => setDayTab(t.k as typeof dayTab)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              dayTab === t.k
                ? "bg-white text-indigo-950 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Inline Full-Class Table */}
      <div className="card-surface overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-500">
              <th className="py-3 px-4">学员 / 项目</th>
              {dayTab === "day1" && (
                <>
                  <th className="py-3 px-3">D1 出勤 (0-5)</th>
                  <th className="py-3 px-3">D1 任务 (0-5)</th>
                  <th className="py-3 px-3">D1 视频 (0-10)</th>
                </>
              )}
              {dayTab === "day2" && (
                <>
                  <th className="py-3 px-3">D2 出勤 (0-5)</th>
                  <th className="py-3 px-3">D2 任务 (0-5)</th>
                  <th className="py-3 px-3">D2 磨课 (0-10)</th>
                  <th className="py-3 px-3">D2 视频 (0-10)</th>
                </>
              )}
              {dayTab === "day3" && (
                <>
                  <th className="py-3 px-3">D3 考核出勤 (0-5)</th>
                  <th className="py-3 px-3">功底测总分 (0-100)</th>
                </>
              )}
              {dayTab === "handoff" && (
                <>
                  <th className="py-3 px-3">课堂呈现与控场</th>
                  <th className="py-3 px-3">学习态度与抗压</th>
                  <th className="py-3 px-3">前 4 周带教重点</th>
                </>
              )}
              <th className="py-3 px-4">实时总分 (门槛{activeThreshold})</th>
              {canManageCohort && <th className="py-3 px-4">异常与状态操作</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {rows.map((r, idx) => {
              const total = calcPreServiceTotal(r);
              const pass = total >= activeThreshold;
              return (
                <tr key={r.teacherId} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <Link
                      href={`/teachers/${r.teacherId}`}
                      className="font-bold text-slate-900 hover:text-indigo-600"
                    >
                      {r.name}
                    </Link>
                    <div className="text-[11px] text-slate-500">{r.project}</div>
                  </td>

                  {dayTab === "day1" && (
                    <>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min={0}
                          max={5}
                          step={0.5}
                          value={r.day1Attendance}
                          onChange={(e) => updateCell(idx, "day1Attendance", Number(e.target.value), 5)}
                          className="input-refined w-20 px-2 py-1 font-bold text-center"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min={0}
                          max={5}
                          step={0.5}
                          value={r.day1Task}
                          onChange={(e) => updateCell(idx, "day1Task", Number(e.target.value), 5)}
                          className="input-refined w-20 px-2 py-1 font-bold text-center"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min={0}
                          max={10}
                          step={0.5}
                          value={r.day1Video}
                          onChange={(e) => updateCell(idx, "day1Video", Number(e.target.value), 10)}
                          className="input-refined w-20 px-2 py-1 font-bold text-center"
                        />
                      </td>
                    </>
                  )}

                  {dayTab === "day2" && (
                    <>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min={0}
                          max={5}
                          step={0.5}
                          value={r.day2Attendance}
                          onChange={(e) => updateCell(idx, "day2Attendance", Number(e.target.value), 5)}
                          className="input-refined w-18 px-2 py-1 font-bold text-center"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min={0}
                          max={5}
                          step={0.5}
                          value={r.day2Task}
                          onChange={(e) => updateCell(idx, "day2Task", Number(e.target.value), 5)}
                          className="input-refined w-18 px-2 py-1 font-bold text-center"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min={0}
                          max={10}
                          step={0.5}
                          value={r.day2Practice}
                          onChange={(e) => updateCell(idx, "day2Practice", Number(e.target.value), 10)}
                          className="input-refined w-18 px-2 py-1 font-bold text-center"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min={0}
                          max={10}
                          step={0.5}
                          value={r.day2Video}
                          onChange={(e) => updateCell(idx, "day2Video", Number(e.target.value), 10)}
                          className="input-refined w-18 px-2 py-1 font-bold text-center"
                        />
                      </td>
                    </>
                  )}

                  {dayTab === "day3" && (
                    <>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min={0}
                          max={5}
                          step={0.5}
                          value={r.day3Attendance}
                          onChange={(e) => updateCell(idx, "day3Attendance", Number(e.target.value), 5)}
                          className="input-refined w-20 px-2 py-1 font-bold text-center"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={r.subjectTestScore}
                          onChange={(e) =>
                            updateCell(
                              idx,
                              "subjectTestScore",
                              e.target.value === "" ? "" : Number(e.target.value),
                              100
                            )
                          }
                          className="input-refined w-24 px-2 py-1 font-bold text-center"
                          placeholder="0-100"
                        />
                      </td>
                    </>
                  )}

                  {dayTab === "handoff" && (
                    <>
                      <td className="py-2.5 px-3 min-w-[180px]">
                        <input
                          value={r.trainerStageEval}
                          onChange={(e) => updateCell(idx, "trainerStageEval", e.target.value)}
                          className="input-refined w-full px-2.5 py-1.5 text-xs"
                        />
                      </td>
                      <td className="py-2.5 px-3 min-w-[180px]">
                        <input
                          value={r.trainerAttitudeEval}
                          onChange={(e) => updateCell(idx, "trainerAttitudeEval", e.target.value)}
                          className="input-refined w-full px-2.5 py-1.5 text-xs"
                        />
                      </td>
                      <td className="py-2.5 px-3 min-w-[260px] space-y-1.5">
                        <div className="flex flex-wrap gap-1">
                          {PRESERVICE_FOCUS_TAGS.map((tag) => {
                            const selected = (r.focusTags || []).includes(tag);
                            return (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => toggleFocusTag(idx, tag)}
                                className={`px-2 py-0.5 rounded-full text-[11px] font-medium border cursor-pointer transition-colors ${
                                  selected
                                    ? "bg-amber-100 text-amber-900 border-amber-300 font-semibold"
                                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                                }`}
                              >
                                {selected ? "✓ " : "+ "}
                                {tag}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          value={r.first4WeeksFocus}
                          onChange={(e) => updateCell(idx, "first4WeeksFocus", e.target.value)}
                          placeholder="补充具体交接建议..."
                          className="input-refined w-full px-2.5 py-1.5 text-xs"
                        />
                      </td>
                    </>
                  )}

                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="flex flex-col items-start gap-1">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold ${
                          pass
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {pass ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5" />
                        )}
                        {total} / 55
                      </span>
                      {r.specialExamOverride && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-semibold">
                          ★ 已破格放行终试
                        </span>
                      )}
                      {r.stage !== "职前培训中" && (
                        <span className="text-[10px] text-slate-500">{r.stage}</span>
                      )}
                    </div>
                  </td>
                  {canManageCohort && (
                    <td className="py-3 px-4 whitespace-nowrap">
                      {r.stage === "职前培训中" && (
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const target = cohorts.find((c) => c.id !== r.cohortId)?.id || "";
                              setTransferTargetCohortId(target);
                              setActionReason("");
                              setActionModal({
                                type: "transfer_cohort",
                                teacherId: r.teacherId,
                                name: r.name,
                              });
                            }}
                            className="px-2 py-1 rounded-lg border border-slate-200 hover:border-indigo-300 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ArrowRightLeft className="w-3 h-3" /> 转期
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActionReason("");
                              setActionModal({
                                type: "drop_out",
                                teacherId: r.teacherId,
                                name: r.name,
                              });
                            }}
                            className="px-2 py-1 rounded-lg border border-slate-200 hover:border-rose-300 text-[11px] font-semibold text-slate-600 hover:text-rose-700 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <UserX className="w-3 h-3" /> 退营
                          </button>
                          {!pass && !r.specialExamOverride && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setActionReason("");
                                  setActionModal({
                                    type: "override_exam_entry",
                                    teacherId: r.teacherId,
                                    name: r.name,
                                  });
                                }}
                                className="px-2 py-1 rounded-lg bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-[11px] font-semibold text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <ShieldCheck className="w-3 h-3" /> 破格进终试
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSingleEliminate(r)}
                                className="px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 text-[11px] font-semibold text-rose-700 inline-flex items-center gap-1 cursor-pointer"
                              >
                                淘汰
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ModalPortal open={showNewCohort} onClose={() => setShowNewCohort(false)}>
        <form onSubmit={handleCreateCohort} className="space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900">新建职前培训期次</h2>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1">期次名称 *</label>
              <input
                required
                value={newCohort.name}
                onChange={(e) => setNewCohort({ ...newCohort, name: e.target.value })}
                placeholder="如：FY27Q2-二期"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">业务线</label>
              <input
                value={newCohort.businessLine}
                onChange={(e) => setNewCohort({ ...newCohort, businessLine: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">积分准入门槛</label>
              <input
                type="number"
                value={newCohort.pointsThreshold}
                onChange={(e) =>
                  setNewCohort({ ...newCohort, pointsThreshold: Number(e.target.value) })
                }
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">开营日期</label>
              <input
                type="date"
                value={newCohort.startDate}
                onChange={(e) => setNewCohort({ ...newCohort, startDate: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">终试日期</label>
              <input
                type="date"
                value={newCohort.endDate}
                onChange={(e) => setNewCohort({ ...newCohort, endDate: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowNewCohort(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
            >
              确认新建
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* Pending Pool Batch Enroll Modal */}
      <ModalPortal open={showEnrollModal} onClose={() => setShowEnrollModal(false)} maxWidth="max-w-xl">
        <form onSubmit={handleBatchEnroll} className="space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900">
            待入营待分班池（{pendingPool.length} 人）
          </h2>
          {pendingPool.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-400">
              当前没有「待入营」候选人，可在人才总库建档导入新候选人
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  编入目标培训期次（入营后自动创建新教师登录账号）
                </label>
                <select
                  required
                  value={enrollCohortId}
                  onChange={(e) => setEnrollCohortId(e.target.value)}
                  className="input-refined w-full px-3 py-2 text-sm"
                >
                  {cohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}（{c.status}）
                    </option>
                  ))}
                </select>
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {pendingPool.map((p) => {
                  const checked = selectedPendingIds.includes(p.id);
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between px-3 py-2 text-xs hover:bg-slate-50"
                    >
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedPendingIds((prev) =>
                              e.target.checked
                                ? [...prev, p.id]
                                : prev.filter((id) => id !== p.id)
                            )
                          }
                        />
                        <div>
                          <strong className="text-slate-900">{p.name}</strong>{" "}
                          <span className="font-mono text-slate-400">{p.candidateCode}</span>
                          <div className="text-[11px] text-slate-500">
                            {p.project} · {p.university}（{p.schoolTag}）
                            {p.targetCampus ? ` · 意向${p.targetCampus}` : ""}
                          </div>
                        </div>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setActionReason("报到爽约未参营");
                          setActionModal({
                            type: "mark_noshow",
                            teacherId: p.id,
                            name: p.name,
                          });
                        }}
                        className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] text-rose-700 hover:bg-rose-50 cursor-pointer"
                      >
                        标记爽约
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowEnrollModal(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
            >
              关闭
            </button>
            {pendingPool.length > 0 && (
              <button
                type="submit"
                disabled={selectedPendingIds.length === 0}
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                确认分班入营 ({selectedPendingIds.length})
              </button>
            )}
          </div>
        </form>
      </ModalPortal>

      {/* Row Action Modal */}
      <ModalPortal open={Boolean(actionModal)} onClose={() => setActionModal(null)}>
        {actionModal && (
          <form onSubmit={submitActionModal} className="space-y-4">
            <h2 className="text-lg font-extrabold text-slate-900">
              {actionModal.type === "transfer_cohort" && `办理转期：${actionModal.name}`}
              {actionModal.type === "drop_out" && `办理中途退营：${actionModal.name}`}
              {actionModal.type === "override_exam_entry" && `破格放行终试：${actionModal.name}`}
              {actionModal.type === "mark_noshow" && `标记入营爽约：${actionModal.name}`}
            </h2>
            {actionModal.type === "transfer_cohort" && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">目标期次 *</label>
                <select
                  required
                  value={transferTargetCohortId}
                  onChange={(e) => setTransferTargetCohortId(e.target.value)}
                  className="input-refined w-full px-3 py-2 text-sm"
                >
                  {cohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}（{c.status}）
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                {actionModal.type === "override_exam_entry" ? "破格放行理由 *" : "原因说明 *"}
              </label>
              <textarea
                required
                rows={2}
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="填写具体事由以便留痕追溯..."
                className="input-refined w-full px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                确认提交
              </button>
            </div>
          </form>
        )}
      </ModalPortal>
    </PageWrapper>
  );
}
