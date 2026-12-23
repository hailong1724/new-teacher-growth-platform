"use client";

import React, { useMemo, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, ClipboardCheck, MessageCircleHeart, ShieldAlert } from "lucide-react";
import { BentoCard, EmptyState, InfoTip, StatusBadge } from "@/components/ui/Primitives";
import { ProjectBadge } from "@/components/ui/ScopeBadges";
import { displayStageLabel } from "@/lib/ui-copy";
import { buildQueue, type DashboardTeacher, type QueueKey } from "@/lib/workbench";
import type { RoleKey } from "@/lib/domain";

export type FollowUpTask = {
  label: string;
  count: number;
  href: string;
};

export type FollowUpQueueTabProps = {
  teachers: DashboardTeacher[];
  today: string;
  projects: readonly string[];
  tasks?: readonly FollowUpTask[];
  role?: RoleKey;
  approve?: boolean;
  manageMentors?: boolean;
  managePractice?: boolean;
  early?: number;
  late?: number;
  actionQueuesNode?: ReactNode;
  trackingNode?: ReactNode;
  className?: string;
};

type QueueCategoryKey = "overdue" | "verify" | "assist";

type QueueCategory = {
  key: QueueCategoryKey;
  label: string;
  description: string;
  keys: readonly QueueKey[];
};

const QUEUE_CATEGORIES: readonly QueueCategory[] = [
  {
    key: "overdue",
    label: "带教超时",
    description: "该有带教记录但超期未更新，或尚未安排首次练习的新师。",
    keys: ["overdue", "firstPractice"],
  },
  {
    key: "verify",
    label: "待核验",
    description: "转正审批、培养目标验证、到期目标与交接确认。",
    keys: ["approval", "transfer", "verify", "due", "handoff"],
  },
  {
    key: "assist",
    label: "需支持",
    description: "带教协同提醒、接班求助、支持复查与待配导师。",
    keys: ["assist", "support", "recheck", "unassigned", "opportunity", "visit"],
  },
];

type TeacherInspectionRecordLike = {
  id?: string;
  rowStatus?: string | null;
  feedbackPushedAt?: string | null;
  conclusion?: string | null;
};

type TeacherWithInspections = DashboardTeacher & {
  qualityInspectionRecords?: readonly TeacherInspectionRecordLike[];
};

type QueueRow = ReturnType<typeof buildQueue>[number];

type CategoryEntry = {
  id: string;
  name: string;
  project: string;
  stage: string;
  actionLabel: string;
  href: string;
  note?: string;
};

type InspectionEntry = {
  id: string;
  name: string;
  project: string;
  href: string;
  pendingCount: number;
};

function entriesForCategory(rows: readonly QueueRow[], keys: readonly QueueKey[]): CategoryEntry[] {
  const matched = rows.filter((row) => keys.some((key) => row.keys.has(key)));
  return matched.map((row) => {
    const action =
      row.actions.find((item) => keys.includes(item.key)) ?? row.actions[0];
    const teacher = row.teacher;
    return {
      id: teacher.id,
      name: teacher.name,
      project: row.project || teacher.project,
      stage: displayStageLabel(teacher.stage, "staff"),
      actionLabel: action?.label || "查看档案",
      href: action?.href || `/teachers/${teacher.id}`,
      note: row.note || undefined,
    };
  });
}

function inspectionEntriesFor(teachers: readonly DashboardTeacher[]): InspectionEntry[] {
  const out: InspectionEntry[] = [];
  for (const raw of teachers as ReadonlyArray<TeacherWithInspections>) {
    const records = Array.isArray(raw.qualityInspectionRecords) ? raw.qualityInspectionRecords : [];
    const pending = records.filter((record) => {
      if (!record) return false;
      const status = (record.rowStatus ?? "").trim();
      const isScored = status === "" || status === "scored";
      return isScored && !record.feedbackPushedAt;
    });
    if (pending.length > 0) {
      out.push({
        id: raw.id,
        name: raw.name,
        project: raw.project,
        href: `/teachers/${raw.id}?tab=mentor`,
        pendingCount: pending.length,
      });
    }
  }
  return out;
}

function EntryList({
  entries,
  emptyTitle,
  emptyDescription,
}: {
  entries: readonly CategoryEntry[];
  emptyTitle: string;
  emptyDescription: string;
}) {
  if (entries.length === 0) {
    return (
      <EmptyState
        compact
        illustration="caught-up"
        title={emptyTitle}
        description={emptyDescription}
      />
    );
  }
  return (
    <div className="divide-y divide-(--border-subtle)">
      {entries.map((entry) => (
        <div
          key={`${entry.id}-${entry.href}`}
          className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Link
                href={`/teachers/${entry.id}`}
                prefetch={false}
                className="font-bold text-(--page-text) hover:text-brand hover:underline"
              >
                {entry.name}
              </Link>
              <ProjectBadge project={entry.project} size="xs" />
              <span className="text-muted">{entry.stage}</span>
            </div>
            {entry.note && (
              <p className="mt-1 line-clamp-2 leading-5 text-secondary wrap-anywhere">
                {entry.note}
              </p>
            )}
          </div>
          <Link
            href={entry.href}
            prefetch={false}
            className="btn-secondary inline-flex min-h-9 shrink-0 items-center gap-1 px-3 text-xs font-semibold"
          >
            {entry.actionLabel}
            <ArrowUpRight size={13} aria-hidden />
          </Link>
        </div>
      ))}
    </div>
  );
}

export function FollowUpQueueTab({
  teachers,
  today,
  projects,
  tasks,
  role,
  approve = true,
  manageMentors = true,
  managePractice = true,
  early = 14,
  late = 7,
  actionQueuesNode,
  trackingNode,
  className = "",
}: FollowUpQueueTabProps) {
  const projectKey = projects.join("|");

  const queueRows = useMemo(() => {
    return buildQueue(teachers, {
      projects: [...projects],
      role: role ?? "director",
      approve,
      manageMentors,
      managePractice,
      today,
      early,
      late,
    });
  }, [teachers, projectKey, role, approve, manageMentors, managePractice, today, early, late]);

  const categories = useMemo(
    () =>
      QUEUE_CATEGORIES.map((category) => ({
        ...category,
        entries: entriesForCategory(queueRows, category.keys),
      })),
    [queueRows]
  );

  const inspectionEntries = useMemo(
    () => inspectionEntriesFor(teachers),
    [teachers]
  );

  const activeTasks = useMemo(
    () => (Array.isArray(tasks) ? tasks.filter((task) => task && task.count > 0) : []),
    [tasks]
  );

  return (
    <div className={`min-w-0 space-y-4 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h2 className="text-base font-bold text-(--page-text)">待办跟进队列</h2>
            <InfoTip
              label="查看待办跟进说明"
              content={
                <p>
                  队列按当前项目范围汇总，逐位新师只列一次，可能同时有多个待跟进事项。不同类别之间可能重复出现同一人，请按实际需要处理。
                </p>
              }
            />
          </div>
          <p className="mt-0.5 text-xs leading-5 text-secondary">
            按带教超时、待核验、需支持与课检待反馈分类整理，点右侧按钮可直达对应档案或工作台。
          </p>
        </div>
        <span className="surface-subtle inline-flex min-h-8 items-center rounded-full border px-2.5 text-[11px] font-semibold text-secondary">
          仅内部可见，新师不可见
        </span>
      </div>

      <div className="grid min-w-0 grid-cols-2 gap-2.5 xl:grid-cols-4">
        {categories.map((category) => (
          <div key={category.key} className="card-surface min-w-0 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-secondary">{category.label}</span>
              {category.key === "overdue" ? (
                <ShieldAlert size={15} aria-hidden className="text-(--warm-text)" />
              ) : category.key === "assist" ? (
                <MessageCircleHeart size={15} aria-hidden className="text-brand" />
              ) : (
                <ClipboardCheck size={15} aria-hidden className="text-brand" />
              )}
            </div>
            <div className="mt-1 text-2xl font-extrabold text-brand tabular-nums">
              {category.entries.length}
              <span className="ml-1 text-xs font-normal text-muted">人</span>
            </div>
            <p className="mt-1 text-[11px] leading-4 text-muted wrap-anywhere">
              {category.description}
            </p>
          </div>
        ))}
        <div className="card-surface min-w-0 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-secondary">课检待反馈</span>
            <ClipboardCheck size={15} aria-hidden className="text-(--growth-text)" />
          </div>
          <div className="mt-1 text-2xl font-extrabold text-(--growth-text) tabular-nums">
            {inspectionEntries.length}
            <span className="ml-1 text-xs font-normal text-muted">人</span>
          </div>
          <p className="mt-1 text-[11px] leading-4 text-muted wrap-anywhere">
            已完成评分但尚未向导师推送反馈的课检记录。
          </p>
        </div>
      </div>

      {activeTasks.length > 0 && (
        <BentoCard className="min-w-0 space-y-2">
          <h3 className="text-sm font-bold text-(--page-text)">工作台快捷入口</h3>
          <div className="flex flex-wrap gap-2">
            {activeTasks.map((task) => (
              <Link
                key={`${task.label}-${task.href}`}
                href={task.href}
                className="btn-secondary inline-flex min-h-9 items-center gap-1.5 px-3 text-xs font-semibold"
              >
                {task.label}
                <StatusBadge tone="brand" label={`${task.count}`} />
              </Link>
            ))}
          </div>
        </BentoCard>
      )}

      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        {categories.map((category) => (
          <section
            key={category.key}
            className="card-surface min-w-0 space-y-2.5 p-4 sm:p-5"
            aria-label={category.label}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-bold text-(--page-text)">{category.label}</h3>
              <span className="text-[11px] text-muted">
                共 {category.entries.length} 人待跟进
              </span>
            </div>
            <EntryList
              entries={category.entries}
              emptyTitle={`暂无${category.label}事项`}
              emptyDescription="当前项目范围内不需要额外跟进。"
            />
          </section>
        ))}

        <section className="card-surface min-w-0 space-y-2.5 p-4 sm:p-5" aria-label="课检待反馈">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-bold text-(--page-text)">课检待反馈</h3>
            <Link
              href="/analytics"
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
            >
              查看课检汇总
              <ArrowUpRight size={13} aria-hidden />
            </Link>
          </div>
          {inspectionEntries.length === 0 ? (
            <EmptyState
              compact
              illustration="caught-up"
              title="暂无待反馈的课检"
              description="有已评分但未推送导师反馈的课检记录时，会显示在这里。"
            />
          ) : (
            <div className="divide-y divide-(--border-subtle)">
              {inspectionEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={`/teachers/${entry.id}?tab=mentor`}
                        prefetch={false}
                        className="font-bold text-(--page-text) hover:text-brand hover:underline"
                      >
                        {entry.name}
                      </Link>
                      <ProjectBadge project={entry.project} size="xs" />
                    </div>
                    <p className="mt-1 leading-5 text-secondary">
                      有 {entry.pendingCount} 条已评分课检尚未推送反馈
                    </p>
                  </div>
                  <Link
                    href={entry.href}
                    prefetch={false}
                    className="btn-secondary inline-flex min-h-9 shrink-0 items-center gap-1 px-3 text-xs font-semibold"
                  >
                    查看课检
                    <ArrowUpRight size={13} aria-hidden />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {actionQueuesNode}
      {trackingNode}
    </div>
  );
}
