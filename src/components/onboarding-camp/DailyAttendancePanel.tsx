"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { CalendarCheck } from "lucide-react";
import {
  BentoCard,
  EmptyState,
  SegmentedTabs,
  SelectField,
  StatusBadge,
} from "@/components/ui/Primitives";
import { businessDate } from "@/lib/retention";

export const DAILY_ATTENDANCE_STATUSES = ["出勤", "请假", "迟到", "缺勤"] as const;

export type DailyAttendanceEnrollment = {
  teacherId: string;
  teacherName: string;
  teamName?: string;
  teacherProject?: string;
};

export type OnboardingDailyRecord = {
  id?: string;
  campId: string;
  teacherId: string;
  trainingDate: string;
  attendanceStatus: string;
  dailyComment: string;
  recordedBy?: string;
  createdAt?: string;
  updatedAt?: string;
  teacherName?: string;
};

export type DailyAttendancePanelProps = {
  campId: string;
  campName?: string;
  enrollments: readonly DailyAttendanceEnrollment[];
  canEdit?: boolean;
  readOnlyHint?: string;
  className?: string;
  onSaved?: (record: OnboardingDailyRecord) => void;
};

const STATUS_TONE: Record<string, "success" | "warm" | "danger" | "neutral"> = {
  出勤: "success",
  请假: "warm",
  迟到: "warm",
  缺勤: "danger",
};

function toDateOnly(value: unknown): string {
  if (!value) return "";
  const raw = String(value).trim();
  if (!raw) return "";
  const matched = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return matched ? matched[1] : "";
}

function normalizeStatus(value: unknown): string {
  const raw = String(value ?? "").trim();
  return (DAILY_ATTENDANCE_STATUSES as readonly string[]).includes(raw)
    ? raw
    : "出勤";
}

function sortRecords(a: OnboardingDailyRecord, b: OnboardingDailyRecord): number {
  if (a.trainingDate !== b.trainingDate) {
    return b.trainingDate.localeCompare(a.trainingDate);
  }
  const aTime = String(a.updatedAt || a.createdAt || "");
  const bTime = String(b.updatedAt || b.createdAt || "");
  return bTime.localeCompare(aTime);
}

function normalizeRecord(
  raw: Partial<OnboardingDailyRecord>,
  fallback: {
    campId: string;
    teacherId?: string;
    trainingDate?: string;
    teacherName?: string;
  }
): OnboardingDailyRecord | null {
  const campId = String(raw.campId || fallback.campId || "").trim();
  const teacherId = String(raw.teacherId || fallback.teacherId || "").trim();
  const trainingDate = toDateOnly(raw.trainingDate || fallback.trainingDate);
  if (!campId || !teacherId || !trainingDate) return null;
  return {
    id: raw.id ? String(raw.id) : undefined,
    campId,
    teacherId,
    trainingDate,
    attendanceStatus: normalizeStatus(raw.attendanceStatus),
    dailyComment: typeof raw.dailyComment === "string" ? raw.dailyComment : "",
    recordedBy: raw.recordedBy ? String(raw.recordedBy) : "",
    createdAt: raw.createdAt ? String(raw.createdAt) : "",
    updatedAt: raw.updatedAt ? String(raw.updatedAt) : "",
    teacherName: raw.teacherName
      ? String(raw.teacherName)
      : fallback.teacherName || "",
  };
}

function extractDailyRecords(
  payload: unknown,
  campId: string
): OnboardingDailyRecord[] {
  const root =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : {};
  const byKey = new Map<string, OnboardingDailyRecord>();

  const add = (raw: unknown) => {
    if (!raw || typeof raw !== "object") return;
    const normalized = normalizeRecord(
      raw as Partial<OnboardingDailyRecord>,
      { campId }
    );
    if (!normalized || normalized.campId !== campId) return;
    const key = `${normalized.teacherId}|${normalized.trainingDate}`;
    const existing = byKey.get(key);
    const existingTime = String(existing?.updatedAt || existing?.createdAt || "");
    const nextTime = String(normalized.updatedAt || normalized.createdAt || "");
    if (!existing || nextTime >= existingTime) byKey.set(key, normalized);
  };

  if (Array.isArray(root.dailyRecords)) {
    root.dailyRecords.forEach(add);
  }

  if (Array.isArray(root.enrollments)) {
    for (const enrollment of root.enrollments) {
      if (!enrollment || typeof enrollment !== "object") continue;
      const item = enrollment as Record<string, unknown>;
      if (!Array.isArray(item.dailyRecords)) continue;
      const teacherId = String(item.teacherId || "");
      const teacherName = String(item.teacherName || "");
      for (const raw of item.dailyRecords) {
        if (!raw || typeof raw !== "object") continue;
        const record = raw as Record<string, unknown>;
        add({
          ...record,
          campId: record.campId || item.campId || campId,
          teacherId: record.teacherId || teacherId,
          teacherName: record.teacherName || teacherName,
        });
      }
    }
  }

  return Array.from(byKey.values()).sort(sortRecords);
}

export function DailyAttendancePanel({
  campId,
  campName = "",
  enrollments,
  canEdit = true,
  readOnlyHint = "当前为只读查看，历史记录完整保留。",
  className = "",
  onSaved,
}: DailyAttendancePanelProps) {
  const dateInputId = useId();
  const commentInputId = useId();
  const options: readonly DailyAttendanceEnrollment[] = Array.isArray(enrollments)
    ? enrollments
    : [];
  const teacherIdsKey = options.map((item) => item.teacherId).join("|");

  const [records, setRecords] = useState<OnboardingDailyRecord[]>([]);
  const [loadState, setLoadState] = useState<
    "idle" | "loading" | "ready" | "failed"
  >("idle");
  const [loadError, setLoadError] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  const [trainingDate, setTrainingDate] = useState(() => businessDate());
  const [teacherId, setTeacherId] = useState<string>(
    () => options[0]?.teacherId || ""
  );
  const [attendanceStatus, setAttendanceStatus] = useState("出勤");
  const [dailyComment, setDailyComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (!campId) {
      setRecords([]);
      setLoadState("idle");
      setLoadError("");
      return;
    }
    let cancelled = false;
    setLoadState("loading");
    setLoadError("");
    fetch(`/api/onboarding-camp?campId=${encodeURIComponent(campId)}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        const payload = await res.json().catch(() => null);
        if (!res.ok) {
          const message =
            payload && typeof payload === "object" && "error" in payload
              ? String((payload as { error?: unknown }).error || "")
              : "";
          throw new Error(message || "读取每日记录失败");
        }
        return payload;
      })
      .then((payload) => {
        if (cancelled) return;
        setRecords(extractDailyRecords(payload, campId));
        setLoadState("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setLoadState("failed");
        setLoadError("暂时无法读取每日记录，请稍后重试。");
      });
    return () => {
      cancelled = true;
    };
  }, [campId, reloadNonce]);

  useEffect(() => {
    setTrainingDate(businessDate());
    setTeacherId((prev) =>
      options.some((item) => item.teacherId === prev)
        ? prev
        : options[0]?.teacherId || ""
    );
    setAttendanceStatus("出勤");
    setDailyComment("");
    setSaveError("");
    setSavedNotice("");
    dirtyRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campId]);

  useEffect(() => {
    if (!options.some((item) => item.teacherId === teacherId)) {
      setTeacherId(options[0]?.teacherId || "");
      dirtyRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacherIdsKey]);

  const targetKey = `${teacherId}|${trainingDate}`;

  const existingRecord = useMemo(
    () =>
      records.find(
        (record) =>
          record.teacherId === teacherId && record.trainingDate === trainingDate
      ) || null,
    [records, teacherId, trainingDate]
  );

  useEffect(() => {
    dirtyRef.current = false;
  }, [targetKey]);

  useEffect(() => {
    if (loadState !== "ready") return;
    if (dirtyRef.current) return;
    if (existingRecord) {
      setAttendanceStatus(existingRecord.attendanceStatus || "出勤");
      setDailyComment(existingRecord.dailyComment || "");
    } else {
      setAttendanceStatus("出勤");
      setDailyComment("");
    }
  }, [
    targetKey,
    loadState,
    existingRecord?.id,
    existingRecord?.updatedAt,
    existingRecord?.attendanceStatus,
    existingRecord?.dailyComment,
  ]);

  const selectedEnrollment =
    options.find((item) => item.teacherId === teacherId) || null;

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canEdit || saving) return;
    if (!campId || !teacherId || !trainingDate) {
      setSaveError("请选择培训日期与学员后再保存。");
      return;
    }
    setSaving(true);
    setSaveError("");
    setSavedNotice("");
    try {
      const res = await fetch("/api/onboarding-camp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upsert_daily_record",
          campId,
          teacherId,
          trainingDate,
          attendanceStatus,
          dailyComment: dailyComment.trim(),
        }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        const message =
          payload && typeof payload === "object" && "error" in payload
            ? String((payload as { error?: unknown }).error || "")
            : "";
        setSaveError(message || "每日记录暂未保存，请核对后重试。");
        return;
      }
      const rawSaved =
        payload && typeof payload === "object"
          ? (payload as { dailyRecord?: unknown; record?: unknown }).dailyRecord ||
            (payload as { record?: unknown }).record
          : null;
      const fallback: Partial<OnboardingDailyRecord> = {
        campId,
        teacherId,
        trainingDate,
        attendanceStatus,
        dailyComment: dailyComment.trim(),
        teacherName: selectedEnrollment?.teacherName || "",
      };
      const normalized = normalizeRecord(
        rawSaved && typeof rawSaved === "object"
          ? (rawSaved as Partial<OnboardingDailyRecord>)
          : fallback,
        {
          campId,
          teacherId,
          trainingDate,
          teacherName: selectedEnrollment?.teacherName || "",
        }
      );
      if (normalized) {
        setRecords((prev) => {
          const rest = prev.filter(
            (record) =>
              !(
                record.teacherId === normalized.teacherId &&
                record.trainingDate === normalized.trainingDate
              )
          );
          return [normalized, ...rest].sort(sortRecords);
        });
        setAttendanceStatus(normalized.attendanceStatus);
        setDailyComment(normalized.dailyComment);
        onSaved?.(normalized);
      }
      dirtyRef.current = false;
      setSavedNotice("每日记录已保存，可在下方列表核对。");
    } catch {
      setSaveError(
        "网络异常，未能确认保存结果。请保留填写内容，刷新核对后再试。"
      );
    } finally {
      setSaving(false);
    }
  };

  const loadRecordForEdit = (record: OnboardingDailyRecord) => {
    dirtyRef.current = false;
    setTrainingDate(record.trainingDate);
    setTeacherId(record.teacherId);
    setAttendanceStatus(record.attendanceStatus || "出勤");
    setDailyComment(record.dailyComment || "");
    setSaveError("");
    setSavedNotice("");
  };

  return (
    <BentoCard
      as="section"
      ariaLabel="每日观察与出勤记录"
      className={`min-w-0 space-y-3 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-(--page-text)">
            <CalendarCheck
              className="size-4 shrink-0 text-brand"
              aria-hidden="true"
            />
            每日观察与出勤记录{campName ? ` · ${campName}` : ""}
          </h2>
          <p className="mt-1 text-xs leading-5 text-secondary">
            按营期、日期与学员记录每日出勤和观察评语，已保存的记录会保留在本营期。新师可在本人记录中看到自己的出勤与每日评语。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge tone="brand" label="新师可见" />
          <StatusBadge
            tone={canEdit ? "success" : "neutral"}
            label={canEdit ? "可录入" : "只读查看"}
          />
        </div>
      </div>

      {!canEdit && (
        <p className="surface-subtle rounded-xl border p-2.5 text-xs leading-5 text-secondary">
          {readOnlyHint}
        </p>
      )}

      {canEdit && (
        <form
          onSubmit={handleSave}
          className="surface-subtle min-w-0 space-y-3 rounded-xl border p-3"
        >
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor={dateInputId}
                className="mb-1.5 block text-sm font-medium text-secondary"
              >
                培训日期
              </label>
              <input
                id={dateInputId}
                type="date"
                required
                value={trainingDate}
                onChange={(event) => {
                  dirtyRef.current = false;
                  setTrainingDate(event.target.value);
                }}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <SelectField
              label="学员"
              required
              value={
                options.some((item) => item.teacherId === teacherId)
                  ? teacherId
                  : ""
              }
              onChange={(event) => {
                dirtyRef.current = false;
                setTeacherId(event.target.value);
              }}
              wrapperClassName="min-w-0"
              className="w-full px-3 py-2"
            >
              <option value="">请选择学员</option>
              {options.map((item) => (
                <option key={item.teacherId} value={item.teacherId}>
                  {item.teacherName}
                  {item.teamName ? `（${item.teamName}）` : ""}
                </option>
              ))}
            </SelectField>
          </div>

          <div className="min-w-0">
            <p className="mb-1.5 text-sm font-medium text-secondary">
              每日出勤状态
            </p>
            <SegmentedTabs<string>
              ariaLabel="每日出勤状态"
              size="sm"
              value={attendanceStatus}
              onChange={(value) => {
                dirtyRef.current = true;
                setAttendanceStatus(value);
              }}
              options={DAILY_ATTENDANCE_STATUSES.map((status) => ({
                value: status,
                label: status,
              }))}
            />
          </div>

          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
              <label
                htmlFor={commentInputId}
                className="text-sm font-medium text-secondary"
              >
                每日观察评语（选填）
              </label>
              <span className="text-[11px] tabular-nums text-muted">
                {dailyComment.length} / 500
              </span>
            </div>
            <textarea
              id={commentInputId}
              rows={3}
              maxLength={500}
              value={dailyComment}
              onChange={(event) => {
                dirtyRef.current = true;
                setDailyComment(event.target.value);
              }}
              placeholder="如：今天课堂互动积极，教具准备充分；建议明天多留意后排学员的参与度。"
              className="input-refined w-full px-3 py-2 text-sm"
            />
          </div>

          {saveError && (
            <p
              role="alert"
              className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold"
            >
              {saveError}
            </p>
          )}
          {savedNotice && (
            <p
              role="status"
              className="surface-growth-soft rounded-xl border p-3 text-xs font-semibold"
            >
              {savedNotice}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="submit"
              disabled={saving || !campId || !teacherId || !trainingDate}
              className="btn-primary-glow min-h-11 cursor-pointer rounded-xl px-4 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "保存中…" : "保存每日记录"}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <h3 className="text-xs font-bold text-secondary">
          本营期每日记录 · {records.length} 条
        </h3>
        {loadState === "loading" && (
          <span role="status" className="text-[11px] text-muted">
            正在读取…
          </span>
        )}
        {loadState === "failed" && (
          <button
            type="button"
            onClick={() => setReloadNonce((value) => value + 1)}
            className="btn-secondary rounded-lg px-2.5 py-1 text-[11px] font-semibold"
          >
            重新读取
          </button>
        )}
      </div>

      {loadState === "failed" && loadError && (
        <div
          role="alert"
          className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold"
        >
          {loadError}
        </div>
      )}

      {loadState === "failed" && records.length === 0 ? null : loadState === "loading" &&
        records.length === 0 ? (
        <p
          role="status"
          className="surface-subtle rounded-xl border p-3 text-xs text-secondary"
        >
          正在读取本营期的每日记录…
        </p>
      ) : records.length === 0 ? (
        <EmptyState
          compact
          illustration="caught-up"
          title="还没有每日记录"
          description="选择日期与学员，记录当天出勤与观察评语后，会显示在这里。"
        />
      ) : (
        <ul className="max-h-80 min-w-0 space-y-2 overflow-y-auto pr-1">
          {records.map((record) => {
            const name =
              record.teacherName ||
              options.find((item) => item.teacherId === record.teacherId)
                ?.teacherName ||
              "学员";
            const key =
              record.id || `${record.teacherId}-${record.trainingDate}`;
            const active =
              record.teacherId === teacherId &&
              record.trainingDate === trainingDate;
            return (
              <li
                key={key}
                className={`min-w-0 rounded-xl border p-3 text-xs ${
                  active ? "surface-brand-soft" : "surface-subtle"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <time className="font-bold tabular-nums text-(--page-text)">
                        {record.trainingDate}
                      </time>
                      <span className="font-semibold text-(--page-text)">
                        {name}
                      </span>
                      <StatusBadge
                        tone={STATUS_TONE[record.attendanceStatus] || "neutral"}
                        label={record.attendanceStatus}
                      />
                    </div>
                    {record.dailyComment ? (
                      <p className="mt-1.5 whitespace-pre-wrap break-words leading-relaxed text-secondary">
                        {record.dailyComment}
                      </p>
                    ) : (
                      <p className="mt-1.5 text-muted">未填写观察评语</p>
                    )}
                    {record.recordedBy && (
                      <p className="mt-1 text-[11px] text-muted">
                        记录人：{record.recordedBy}
                      </p>
                    )}
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => loadRecordForEdit(record)}
                      className="btn-secondary shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                    >
                      编辑此条
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </BentoCard>
  );
}

export default DailyAttendancePanel;
