"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, AlertCircle, Save, Plus, Archive } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { PageWrapper, ModalPortal } from "@/components/ui/MotionPrimitives";
import { calcPreServiceTotal } from "@/lib/domain";

interface CohortItem {
  id: string;
  name: string;
  status: string;
}

interface PreRow {
  teacherId: string;
  name: string;
  project: string;
  cohortId: string | null;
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
}

export default function PreServicePage() {
  const { user } = useAuth();
  const [cohorts, setCohorts] = useState<CohortItem[]>([]);
  const [cohortId, setCohortId] = useState("全部");
  const [dayTab, setDayTab] = useState<"day1" | "day2" | "day3" | "handoff">("day1");
  const [rows, setRows] = useState<PreRow[]>([]);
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

  const canManageCohort = user && ["training_ops", "executive"].includes(user.role);
  const selectedCohortObj = cohorts.find((c) => c.id === cohortId);

  const load = (selectedCohort = cohortId) => {
    const q = selectedCohort !== "全部" ? `?cohortId=${selectedCohort}` : "";
    Promise.all([
      fetch("/api/config").then((r) => r.json()),
      fetch(`/api/teachers${q}`).then((r) => r.json()),
    ]).then(([cRes, tRes]) => {
      setCohorts(cRes.cohorts || []);
      const list = (tRes.teachers || []) as Array<{
        id: string;
        name: string;
        project: string;
        cohortId: string | null;
        preService?: Record<string, unknown> | null;
      }>;
      setRows(
        list.map((t) => ({
          teacherId: t.id,
          name: t.name,
          project: t.project,
          cohortId: t.cohortId,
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
            </>
          )}
        </div>

        <button
          onClick={handleSaveAll}
          disabled={saving}
          className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {saving ? "保存中..." : "保存全班本页打分"}
        </button>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
          {msg}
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
              <th className="py-3 px-4">实时总分 (门槛50)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {rows.map((r, idx) => {
              const total = calcPreServiceTotal(r);
              const pass = total >= 50;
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
                      <td className="py-2.5 px-3 min-w-[240px]">
                        <input
                          value={r.first4WeeksFocus}
                          onChange={(e) => updateCell(idx, "first4WeeksFocus", e.target.value)}
                          className="input-refined w-full px-2.5 py-1.5 text-xs"
                        />
                      </td>
                    </>
                  )}

                  <td className="py-3 px-4 whitespace-nowrap">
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
                  </td>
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
    </PageWrapper>
  );
}
