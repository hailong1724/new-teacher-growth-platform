import React from "react";
import {
  Award,
  CheckCircle2,
  Eye,
  Flower2,
  MapPin,
  Sparkles,
  Sprout,
  Sunrise,
  type LucideIcon,
} from "lucide-react";
import { BentoCard, StatusBadge } from "@/components/ui/Primitives";

export type GrowthPathMapProps = {
  stage: string;
  onboardWeeks?: number | null;
  onboardLabel?: string;
  unlockedBadgeCount: number;
  totalBadgeCount: number;
  className?: string;
};

type GrowthMapMilestone = {
  title: string;
  hint: string;
  icon: LucideIcon;
};

const MILESTONES: GrowthMapMilestone[] = [
  { title: "播种", hint: "初入讲台 · 熟悉节奏", icon: Sprout },
  { title: "破土", hint: "站稳首课 · 融入团队", icon: Sunrise },
  { title: "含苞", hint: "打磨课堂 · 稳步精进", icon: Flower2 },
  { title: "绽放", hint: "独立带班 · 自信发光", icon: Sparkles },
];

const ENCOURAGEMENTS = [
  "把第一步走稳，后面的路会越来越顺",
  "站上讲台的每一天，都在长出新的底气",
  "慢慢打磨自己的课堂风格，你的进步大家看得到",
  "带着这份从容继续发光，也欢迎把经验分享给后来人",
];

const ENDED_STAGES = new Set([
  "职前淘汰",
  "试用期淘汰",
  "短期离职",
  "常规离职",
  "已放弃入职",
]);

export function resolveGrowthMapIndex(
  stage: string,
  onboardWeeks?: number | null
): number {
  if (stage === "独立阶段") return 3;
  if (stage === "项目试用期") return (onboardWeeks ?? 0) >= 5 ? 2 : 1;
  if (stage === "待入职" || stage === "岗前培训中") return 1;
  return 0;
}

export function GrowthPathMap({
  stage,
  onboardWeeks,
  onboardLabel,
  unlockedBadgeCount,
  totalBadgeCount,
  className = "",
}: GrowthPathMapProps) {
  const ended = ENDED_STAGES.has(stage);
  const currentIndex = resolveGrowthMapIndex(stage, onboardWeeks);
  const activeIndex = ended ? -1 : currentIndex;
  const nodeX = [101.25, 303.75, 506.25, 708.75];
  const encouragement = ENCOURAGEMENTS[currentIndex] ?? ENCOURAGEMENTS[0];

  return (
    <BentoCard
      as="section"
      ariaLabel="我的成长路径地图"
      className={`min-w-0 space-y-4 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-bold">
            <MapPin className="size-4 shrink-0 text-brand" aria-hidden="true" />
            我的成长路径地图
          </h2>
          <p className="mt-1 text-xs leading-5 text-secondary">
            沿着四个阶段慢慢往前走，看见你此刻所在的位置。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="surface-brand-soft inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold">
            <Eye className="size-3" aria-hidden="true" /> 新师可见
          </span>
          {onboardLabel && (
            <StatusBadge
              tone="warm"
              label={onboardLabel}
              className="shrink-0 whitespace-nowrap"
            />
          )}
        </div>
      </div>

      {ended && (
        <div className="surface-warm-soft rounded-xl border px-3 py-2 text-xs leading-5">
          你的每一次努力都已留在成长足迹里
        </div>
      )}

      {/* 桌面端：横向曲线与四个阶段节点 */}
      <div className="relative hidden sm:block">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-11"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 810 44"
            preserveAspectRatio="none"
            className="h-full w-full overflow-visible"
          >
            {[0, 1, 2].map((seg) => {
              const x1 = nodeX[seg];
              const x2 = nodeX[seg + 1];
              const midX = (x1 + x2) / 2;
              const controlY = seg % 2 === 0 ? 4 : 40;
              const completed = seg < activeIndex;
              return (
                <path
                  key={seg}
                  d={`M ${x1} 22 Q ${midX} ${controlY} ${x2} 22`}
                  fill="none"
                  stroke={completed ? "var(--brand-color)" : "var(--border-subtle)"}
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={completed ? undefined : "2 8"}
                />
              );
            })}
          </svg>
        </div>

        <ol className="relative z-10 grid grid-cols-4 gap-2">
          {MILESTONES.map((item, index) => {
            const isDone = activeIndex >= 0 && index < activeIndex;
            const isCurrent = activeIndex >= 0 && index === activeIndex;
            const Icon = isDone ? CheckCircle2 : item.icon;
            return (
              <li
                key={item.title}
                className="flex min-w-0 flex-col items-center text-center"
              >
                <span
                  className={`grid size-11 shrink-0 place-items-center rounded-full border transition-colors ${
                    isCurrent
                      ? "border-(--brand-color) bg-(--brand-color) text-white shadow-sm ring-4 ring-(--brand-soft)"
                      : isDone
                        ? "surface-growth-soft"
                        : "surface-subtle text-muted"
                  }`}
                >
                  <Icon
                    className="size-5"
                    aria-hidden="true"
                  />
                </span>
                <div
                  className={`mt-2 text-sm font-bold ${
                    isCurrent ? "text-(--page-text)" : "text-secondary"
                  }`}
                >
                  {item.title}
                </div>
                <div className="mt-0.5 text-[11px] leading-4 text-muted">
                  {item.hint}
                </div>
                <div className="mt-1.5 min-h-6">
                  {isCurrent && (
                    <StatusBadge
                      tone="brand"
                      label="当前在这里"
                      className="whitespace-nowrap text-[10px]"
                    />
                  )}
                  {isDone && (
                    <StatusBadge
                      tone="success"
                      label="已完成"
                      className="whitespace-nowrap text-[10px]"
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      {/* 移动端：纵向时间线 */}
      <div className="relative sm:hidden">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-3 left-[7px] top-3 w-0.5 rounded-full bg-(--border-subtle)"
        />
        <ol className="relative space-y-3 pl-4">
        {MILESTONES.map((item, index) => {
          const isDone = activeIndex >= 0 && index < activeIndex;
          const isCurrent = activeIndex >= 0 && index === activeIndex;
          const Icon = isDone ? CheckCircle2 : item.icon;
          return (
            <li key={item.title} className="relative min-w-0">
              <span
                aria-hidden="true"
                className={`absolute -left-4 top-0 grid size-4 place-items-center rounded-full border ${
                  isCurrent
                    ? "border-(--brand-color) bg-(--brand-color)"
                    : isDone
                      ? "border-(--growth-color) bg-(--growth-color)"
                      : "surface-subtle"
                }`}
              />
              <div className="flex items-start gap-2.5">
                <span
                  className={`grid size-9 shrink-0 place-items-center rounded-full border ${
                    isCurrent
                      ? "border-(--brand-color) bg-(--brand-color) text-white shadow-sm ring-4 ring-(--brand-soft)"
                      : isDone
                        ? "surface-growth-soft"
                        : "surface-subtle text-muted"
                  }`}
                >
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`text-sm font-bold ${
                        isCurrent ? "text-(--page-text)" : "text-secondary"
                      }`}
                    >
                      {item.title}
                    </span>
                    {isCurrent && (
                      <StatusBadge
                        tone="brand"
                        label="当前在这里"
                        className="whitespace-nowrap text-[10px]"
                      />
                    )}
                    {isDone && (
                      <StatusBadge
                        tone="success"
                        label="已完成"
                        className="whitespace-nowrap text-[10px]"
                      />
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-4 text-muted">
                    {item.hint}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
        </ol>
      </div>

      <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <Award className="size-4 shrink-0 text-(--warm-color)" aria-hidden="true" />
          已点亮 {unlockedBadgeCount} / {totalBadgeCount} 枚成长徽章
        </span>
        <span className="text-secondary">{encouragement}</span>
      </div>
    </BentoCard>
  );
}

export default GrowthPathMap;
