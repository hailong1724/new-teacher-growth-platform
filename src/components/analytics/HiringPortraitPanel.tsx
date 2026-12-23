"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Lightbulb,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import {
  BentoCard,
  EmptyState,
  SegmentedTabs,
  SelectField,
  StatusBadge,
} from "@/components/ui/Primitives";
import type {
  BackgroundContrastItem,
  ChurnBreakdownItem,
  CrossPatternRow,
  GpiGroupComparison,
  HiringPortraitResult,
  OutcomeCommonalityPortrait,
  OutcomeMode,
  PatternRow,
} from "@/lib/hiring-portrait";
import type {
  HiringStandardsConfig,
  PreHireExitSummary,
  ProjectRadarComparison,
} from "@/lib/hiring-standards";
import { DEFAULT_HIRING_STANDARDS } from "@/lib/hiring-standards";
import {
  HiringStandardsSection,
  ProjectRadarCompareSection,
} from "./ProjectRadarCompareSection";

type HiringPortraitPanelData = HiringPortraitResult & {
  batchOptions: string[];
  evaluatedCount: number;
  projectRadars?: ProjectRadarComparison[];
  preHireExitSummary?: PreHireExitSummary;
  hiringStandards?: HiringStandardsConfig;
  canEditStandards?: boolean;
};

type PanelTab = "retention" | "radar" | "standards";

const FALLBACK_EXIT_SUMMARY: PreHireExitSummary = {
  totalExits: 0,
  insufficientSample: true,
  items: [],
  summaryLine: "当前待入营/职前流失记录少于 5 条，暂不展开分布",
};

const MIN_GROUP_SIZE = 5;

function shortLabel(label: string): string {
  return label.replace(/组$/, "");
}

function ContrastRow({
  item,
  positiveLabel,
  negativeLabel,
  canCompareGroups,
}: {
  item: BackgroundContrastItem;
  positiveLabel: string;
  negativeLabel: string;
  canCompareGroups: boolean;
}) {
  const gap = item.shareGapPct;
  const gapIsPos = gap > 0;
  const gapAbs = Math.abs(gap).toFixed(1);
  const posShort = shortLabel(positiveLabel);
  const negShort = shortLabel(negativeLabel);

  return (
    <div className="space-y-1.5 rounded-xl border border-(--border-subtle) bg-(--surface-subtle)/50 px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="rounded border border-(--border-subtle) bg-(--surface-card) px-1.5 py-0.5 text-[10px] font-semibold text-secondary">
            {item.categoryLabel}
          </span>
          <span className="text-xs font-bold text-(--page-text) break-words">{item.label}</span>
          <span className="text-[11px] tabular-nums text-muted">{item.total} 人</span>
        </div>
        {canCompareGroups && Math.abs(gap) > 0 && (
          <span
            className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
              gapIsPos
                ? "bg-(--growth-soft) text-(--growth-text) border border-(--growth-border)"
                : "bg-(--danger-soft) text-(--danger-text) border border-(--danger-border)"
            }`}
          >
            {gapIsPos ? `${posShort}高 +${gapAbs}%` : `${negShort}高 +${gapAbs}%`}
          </span>
        )}
      </div>

      {canCompareGroups ? (
        <div className="space-y-1 text-[11px] tabular-nums">
          <div className="flex items-center gap-2">
            <span className="w-20 shrink-0 truncate text-(--growth-text) font-medium">
              {posShort}
            </span>
            <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-(--surface-card) border border-(--border-subtle)">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${item.positiveSharePct > 0 ? Math.max(4, Math.min(100, item.positiveSharePct)) : 0}%`,
                  backgroundColor: "var(--growth-color)",
                }}
              />
            </div>
            <span className="w-12 shrink-0 text-right font-semibold text-(--growth-text)">
              {item.positiveSharePct}%
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-20 shrink-0 truncate text-(--danger-text) font-medium">
              {negShort}
            </span>
            <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-(--surface-card) border border-(--border-subtle)">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${item.negativeSharePct > 0 ? Math.max(4, Math.min(100, item.negativeSharePct)) : 0}%`,
                  backgroundColor: "var(--danger-color)",
                }}
              />
            </div>
            <span className="w-12 shrink-0 text-right font-semibold text-(--danger-text)">
              {item.negativeSharePct}%
            </span>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-[11px] tabular-nums">
          <span className="shrink-0 text-secondary">组内比率</span>
          <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-(--surface-card) border border-(--border-subtle)">
            <div
              className="h-full rounded-full"
              style={{
                width: `${item.positiveRate > 0 ? Math.max(4, Math.min(100, item.positiveRate)) : 0}%`,
                backgroundColor: "var(--brand-color)",
              }}
            />
          </div>
          <span className="shrink-0 font-semibold text-(--page-text)">
            {item.positiveRate}%（{item.positiveCount}/{item.total}）
          </span>
        </div>
      )}
    </div>
  );
}

function GpiComparisonCard({
  showSensitiveGpi,
  gpi,
  positiveLabel,
  negativeLabel,
  canCompareGroups,
}: {
  showSensitiveGpi: boolean;
  gpi: GpiGroupComparison | null;
  positiveLabel: string;
  negativeLabel: string;
  canCompareGroups: boolean;
}) {
  if (!showSensitiveGpi) {
    return (
      <BentoCard className="min-w-0 flex flex-col justify-center space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-(--page-text)">
          <ShieldCheck className="h-4 w-4 shrink-0 text-brand" />
          GPI 性格与测评共性对照
        </div>
        <EmptyState
          compact
          illustration="compass"
          title="当前账号仅展示个人背景维度"
          description="具备测评查看权限的岗位可在此同步查看两类人群在教师基础分、抗压性、意志力、同理心、敏锐学习及价值观上的共性差异。"
        />
      </BentoCard>
    );
  }

  if (!gpi || gpi.scoredPoolCount === 0) {
    return (
      <BentoCard className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-(--page-text)">
            <Sparkles className="h-4 w-4 shrink-0 text-brand" />
            GPI 性格与测评共性对照
          </h3>
          <span className="rounded-full border border-(--border-subtle) px-2 py-0.5 text-[10px] font-medium text-secondary">
            仅内部可见，新师不可见
          </span>
        </div>
        <EmptyState
          compact
          illustration="compass"
          title="当前可对比人群暂无 GPI 分值"
          description="导入北森报告或补录关键维度分值后，这里会自动生成双线雷达图与性格差异对照。"
        />
      </BentoCard>
    );
  }

  const posShort = shortLabel(positiveLabel);
  const negShort = shortLabel(negativeLabel);
  const hasPosLine = gpi.coreScores.some((s) => s.positiveAvg !== null);
  const hasNegLine = gpi.coreScores.some((s) => s.negativeAvg !== null);
  const hasOverallOnly = !hasPosLine && !hasNegLine && gpi.coreScores.some((s) => s.overallAvg !== null);

  const radarData = gpi.coreScores.map((s) => ({
    metric: s.label,
    positive: s.positiveAvg ?? undefined,
    negative: s.negativeAvg ?? undefined,
    overall: hasOverallOnly ? (s.overallAvg ?? undefined) : undefined,
  }));

  const biggestGapMetric = gpi.coreScores
    .filter((s) => s.delta !== null)
    .sort((a, b) => Math.abs(b.delta!) - Math.abs(a.delta!))[0];

  const hasValues =
    gpi.topValues.positiveTop.length > 0 || gpi.topValues.negativeTop.length > 0;

  return (
    <BentoCard className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-(--page-text)">
            <Sparkles className="h-4 w-4 shrink-0 text-brand" />
            GPI 性格与测评共性对照
          </h3>
          <p className="mt-0.5 text-xs text-secondary tabular-nums">
            可对比人群有分值 {gpi.scoredPoolCount} 人（{posShort} {gpi.scoredPositiveCount} 人 ·{" "}
            {negShort} {gpi.scoredNegativeCount} 人）
          </p>
        </div>
        <span className="rounded-full border border-(--border-subtle) px-2 py-0.5 text-[10px] font-medium text-secondary">
          仅内部可见，新师不可见
        </span>
      </div>

      {hasPosLine || hasNegLine || hasOverallOnly ? (
        <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-12">
          <div className="sm:col-span-6 min-w-0">
            <div className="h-[220px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData} cx="50%" cy="50%" outerRadius="68%">
                  <PolarGrid stroke="var(--chart-grid)" />
                  <PolarAngleAxis
                    dataKey="metric"
                    tick={{ fill: "var(--text-secondary)", fontSize: 11, fontWeight: 600 }}
                  />
                  <PolarRadiusAxis
                    angle={90}
                    domain={[0, 10]}
                    tick={{ fill: "var(--text-muted)", fontSize: 10 }}
                    tickCount={6}
                  />
                  {hasPosLine && (
                    <Radar
                      name={positiveLabel}
                      dataKey="positive"
                      stroke="var(--growth-color)"
                      fill="var(--growth-color)"
                      fillOpacity={0.18}
                      strokeWidth={2.2}
                    />
                  )}
                  {hasNegLine && (
                    <Radar
                      name={negativeLabel}
                      dataKey="negative"
                      stroke="var(--danger-color)"
                      fill="var(--danger-color)"
                      fillOpacity={0.12}
                      strokeWidth={2}
                      strokeDasharray="5 4"
                    />
                  )}
                  {hasOverallOnly && (
                    <Radar
                      name="当前整体均值"
                      dataKey="overall"
                      stroke="var(--brand-color)"
                      fill="var(--brand-color)"
                      fillOpacity={0.16}
                      strokeWidth={2}
                    />
                  )}
                  <Tooltip
                    formatter={(value: unknown) =>
                      typeof value === "number" ? `${value.toFixed(2)} 分` : "不足 5 人"
                    }
                    contentStyle={{
                      backgroundColor: "var(--surface-card)",
                      borderColor: "var(--border-subtle)",
                      borderRadius: "0.75rem",
                      fontSize: "12px",
                      color: "var(--page-text)",
                    }}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-secondary">
              {hasPosLine && (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-0.5 w-5 rounded-full"
                    style={{ backgroundColor: "var(--growth-color)" }}
                  />
                  {positiveLabel}
                </span>
              )}
              {hasNegLine && (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-0 w-5 border-t-2 border-dashed"
                    style={{ borderColor: "var(--danger-color)" }}
                  />
                  {negativeLabel}
                </span>
              )}
              {hasOverallOnly && (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-0.5 w-5 rounded-full"
                    style={{ backgroundColor: "var(--brand-color)" }}
                  />
                  整体均值
                </span>
              )}
            </div>
          </div>

          <div className="sm:col-span-6 space-y-1.5">
            {gpi.coreScores.map((s) => {
              const isTopGap = biggestGapMetric?.key === s.key && s.delta !== null && Math.abs(s.delta) >= 0.2;
              return (
                <div
                  key={s.key}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs tabular-nums ${
                    isTopGap
                      ? "border-(--brand-soft-border) bg-(--brand-soft)/60"
                      : "border-(--border-subtle) bg-(--surface-subtle)/40"
                  }`}
                >
                  <span className="font-semibold text-(--page-text)">{s.label}</span>
                  <div className="flex items-center gap-2 text-[11px]">
                    {s.positiveAvg !== null || s.negativeAvg !== null ? (
                      <>
                        <span className="text-(--growth-text) font-semibold">
                          {s.positiveAvg !== null ? s.positiveAvg.toFixed(1) : "—"}
                        </span>
                        <span className="text-muted">vs</span>
                        <span className="text-(--danger-text) font-semibold">
                          {s.negativeAvg !== null ? s.negativeAvg.toFixed(1) : "—"}
                        </span>
                        {s.delta !== null && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              s.delta >= 0
                                ? "bg-(--growth-soft) text-(--growth-text)"
                                : "bg-(--danger-soft) text-(--danger-text)"
                            }`}
                          >
                            {s.delta >= 0 ? `+${s.delta.toFixed(2)}` : s.delta.toFixed(2)}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-secondary">
                        整体均值 {s.overallAvg !== null ? s.overallAvg.toFixed(1) : "不足 5 人"}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            {!hasPosLine || !hasNegLine ? (
              <p className="pt-1 text-[11px] leading-relaxed text-muted">
                某一组有效测评少于 {MIN_GROUP_SIZE} 人时，暂不显示该组均值线，避免少数个案干扰判断。
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-(--border-subtle) px-3 py-2.5 text-xs text-secondary">
          当前各核心维度有效分值不足 {MIN_GROUP_SIZE} 人，暂不绘制均值雷达图。
        </p>
      )}

      {gpi.recommendationContrast.length > 0 && (
        <div className="space-y-2 border-t border-(--border-subtle) pt-3">
          <div className="text-xs font-bold text-(--page-text)">测评推荐与情绪适应倾向差异</div>
          <div className="space-y-1.5">
            {gpi.recommendationContrast.slice(0, 4).map((item) => (
              <ContrastRow
                key={item.key}
                item={item}
                positiveLabel={positiveLabel}
                negativeLabel={negativeLabel}
                canCompareGroups={canCompareGroups}
              />
            ))}
          </div>
        </div>
      )}

      {gpi.riskTraits.length > 0 && (
        <div className="space-y-2 border-t border-(--border-subtle) pt-3">
          <div className="text-xs font-bold text-(--page-text)">
            情绪与适应关注特征分值差（均值，{negShort} − {posShort}）
          </div>
          <div className="flex flex-wrap gap-2">
            {gpi.riskTraits.map((trait) => (
              <span
                key={trait.label}
                className={`inline-flex flex-wrap items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] tabular-nums ${
                  trait.delta >= 0.3
                    ? "border-(--warm-border) bg-(--warm-soft) text-(--warm-text)"
                    : "border-(--border-subtle) bg-(--surface-subtle) text-secondary"
                }`}
              >
                <span className="font-bold">{trait.label}</span>
                <span>
                  {trait.negativeAvg.toFixed(1)} vs {trait.positiveAvg.toFixed(1)}
                </span>
                <span className="font-semibold">
                  （{trait.delta >= 0 ? `+${trait.delta.toFixed(2)}` : trait.delta.toFixed(2)}）
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {hasValues && (
        <div className="grid grid-cols-1 gap-2 border-t border-(--border-subtle) pt-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-(--growth-text)">
              {posShort}更看重的价值观
            </div>
            {gpi.topValues.positiveTop.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {gpi.topValues.positiveTop.map((v) => (
                  <span
                    key={v.label}
                    className="rounded-full border border-(--growth-border) bg-(--growth-soft) px-2 py-0.5 text-[11px] font-medium text-(--growth-text) tabular-nums"
                  >
                    {v.label} · {v.pct}%
                  </span>
                ))}
              </div>
            ) : (
              <span className="text-[11px] text-muted">单一标签不足 {MIN_GROUP_SIZE} 人</span>
            )}
          </div>
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-(--danger-text)">
              {negShort}更看重的价值观
            </div>
            {gpi.topValues.negativeTop.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {gpi.topValues.negativeTop.map((v) => (
                  <span
                    key={v.label}
                    className="rounded-full border border-(--danger-border) bg-(--danger-soft) px-2 py-0.5 text-[11px] font-medium text-(--danger-text) tabular-nums"
                  >
                    {v.label} · {v.pct}%
                  </span>
                ))}
              </div>
            ) : (
              <span className="text-[11px] text-muted">单一标签不足 {MIN_GROUP_SIZE} 人</span>
            )}
          </div>
        </div>
      )}
    </BentoCard>
  );
}

function CrossPatternTable({
  rows,
  kind,
  mode,
  days,
}: {
  rows: CrossPatternRow[];
  kind: "risk" | "positive";
  mode: OutcomeMode;
  days: number;
}) {
  if (rows.length === 0) {
    return (
      <EmptyState
        compact
        illustration="compass"
        title={
          kind === "risk"
            ? "暂未发现明显高于均值的风险组合"
            : "暂未发现明显高于均值的优势组合"
        }
        description={`可待更多满 ${MIN_GROUP_SIZE} 人的背景与测评记录积累后自动识别。`}
      />
    );
  }

  const rateHeader =
    kind === "risk"
      ? mode === "exam"
        ? "未通过/二培率"
        : `${days} 天内流失率`
      : mode === "exam"
        ? "终试通过率"
        : "顺利转正率";

  return (
    <div className="overflow-x-auto rounded-xl border border-(--border-subtle)">
      <table className="report-table">
        <thead>
          <tr>
            <th>组合特征</th>
            <th className="w-16 text-right">人数</th>
            <th className="w-36">{rateHeader}</th>
            <th className="w-28 text-right whitespace-nowrap">较整体均值</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const rate = kind === "risk" ? row.negativeRate : row.positiveRate;
            const count = kind === "risk" ? row.negativeCount : row.positiveCount;
            return (
              <tr key={row.key}>
                <td>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                        row.isGpiCross
                          ? "border-(--brand-soft-border) bg-(--brand-soft) text-brand"
                          : "border-(--border-subtle) text-secondary"
                      }`}
                    >
                      {row.categoryLabel}
                    </span>
                    <span className="font-bold text-(--page-text) break-words">{row.label}</span>
                  </div>
                </td>
                <td className="text-right font-semibold tabular-nums text-secondary">
                  {row.total} 人
                </td>
                <td>
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span
                      className={
                        kind === "risk"
                          ? "font-bold text-(--danger-text)"
                          : "font-bold text-(--growth-text)"
                      }
                    >
                      {rate}%
                    </span>
                    <span className="text-[11px] text-secondary">{count} 人</span>
                  </div>
                  <div className="report-bar-track mt-1">
                    <div
                      className={`h-full rounded-full ${
                        kind === "risk" ? "report-bar-danger" : "report-bar-growth"
                      }`}
                      style={{ width: `${Math.max(4, Math.min(100, rate))}%` }}
                    />
                  </div>
                </td>
                <td className="text-right text-xs font-bold tabular-nums">
                  <span
                    className={
                      kind === "risk" ? "text-(--danger-text)" : "text-(--growth-text)"
                    }
                  >
                    +{row.gapVsBaseline.toFixed(1)}%
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function LegacyPatternList({
  rows,
  kind,
  days,
}: {
  rows: PatternRow[];
  kind: "risk" | "success";
  days: number;
}) {
  if (rows.length === 0) {
    return (
      <EmptyState
        compact
        illustration="compass"
        title={kind === "risk" ? "暂未发现集中的离职特征组合" : "暂未发现集中的稳定留任特征组合"}
        description="可以先积累更多入职后的结果，再回来看看。"
      />
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-(--border-subtle)">
      <table className="report-table">
        <thead>
          <tr>
            <th>特征组合</th>
            <th className="w-16 text-right">人数</th>
            <th className="w-36">{kind === "risk" ? `${days} 天内离职` : "顺利转正"}</th>
            <th className="w-28 text-right whitespace-nowrap">
              {kind === "risk" ? "转正率" : `${days} 天内离职率`}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const primaryRate = kind === "risk" ? row.shortChurnRate : row.regularizedRate;
            const primaryCount = kind === "risk" ? row.shortChurnCount : row.regularizedCount;
            return (
              <tr key={row.key}>
                <td>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded border border-(--border-subtle) px-1.5 py-0.5 text-[10px] font-semibold text-secondary">
                      {row.categoryLabel}
                    </span>
                    <span className="font-bold text-(--page-text)">{row.label}</span>
                  </div>
                </td>
                <td className="text-right font-semibold tabular-nums text-secondary">
                  {row.total} 人
                </td>
                <td>
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span
                      className={
                        kind === "risk"
                          ? "font-bold text-(--danger-text)"
                          : "font-bold text-(--growth-text)"
                      }
                    >
                      {primaryRate}%
                    </span>
                    <span className="text-[11px] text-secondary">{primaryCount} 人</span>
                  </div>
                  <div className="report-bar-track mt-1">
                    <div
                      className={`h-full rounded-full ${
                        kind === "risk" ? "report-bar-danger" : "report-bar-growth"
                      }`}
                      style={{ width: `${Math.max(4, Math.min(100, primaryRate))}%` }}
                    />
                  </div>
                </td>
                <td className="text-right text-xs font-semibold tabular-nums text-secondary">
                  {kind === "risk" ? `${row.regularizedRate}%` : `${row.shortChurnRate}%`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const takeawayCalloutClass: Record<"warm" | "growth" | "brand", string> = {
  warm: "report-callout-warm",
  growth: "report-callout-growth",
  brand: "report-callout-brand",
};

function TakeawayBlock({
  title,
  tone,
  items,
}: {
  title: string;
  tone: "warm" | "growth" | "brand";
  items: string[];
}) {
  return (
    <div className={`report-callout space-y-2 ${takeawayCalloutClass[tone]}`}>
      <h4 className="text-xs font-extrabold text-(--page-text)">{title}</h4>
      <ul className="space-y-1.5 pl-4 list-disc text-xs leading-relaxed text-secondary">
        {items.map((item, index) => (
          <li key={`${title}-${index}`} className="break-words text-(--page-text)">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function BreakdownGroup({
  title,
  items,
}: {
  title: string;
  items: ChurnBreakdownItem[];
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="text-[11px] font-semibold text-secondary">{title}</div>
      {items.length === 0 ? (
        <span className="text-[11px] text-muted">暂无记录</span>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {items.map((item) => (
            <span
              key={item.label}
              className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-full border border-(--border-subtle) bg-(--surface-card) px-2 py-0.5 text-[11px] text-secondary"
            >
              <span className="font-semibold text-(--page-text) break-words">{item.label}</span>
              <span className="tabular-nums">
                {item.count} 条 · {item.pct}%
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function HiringPortraitPanel({ projectFilter }: { projectFilter: string }) {
  const [data, setData] = useState<HiringPortraitPanelData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [batch, setBatch] = useState("");
  const [activeTab, setActiveTab] = useState<PanelTab>("retention");
  const [outcomeMode, setOutcomeMode] = useState<OutcomeMode>("retention");
  const [manualOutcomeMode, setManualOutcomeMode] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (projectFilter && projectFilter !== "全部") params.set("project", projectFilter);
    if (batch) params.set("batch", batch);
    const query = params.size ? "?" + params.toString() : "";
    fetch(`/api/analytics/hiring-portrait${query}`, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok || !json || json.error) {
          throw new Error(json?.error || "load_failed");
        }
        return json as HiringPortraitPanelData;
      })
      .then((json) => {
        if (!cancelled) {
          setData(json);
          if (!manualOutcomeMode && json.portraits) {
            const retPool = json.portraits.retention.poolCount;
            const examPool = json.portraits.exam.poolCount;
            if (retPool < MIN_GROUP_SIZE && examPool >= MIN_GROUP_SIZE) {
              setOutcomeMode("exam");
            } else {
              setOutcomeMode("retention");
            }
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setData(null);
          setError("暂时无法加载人才共性与招人画像，请检查访问权限或稍后重试。");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectFilter, reloadKey, batch, manualOutcomeMode]);

  const handleSelectOutcomeMode = (mode: OutcomeMode) => {
    setManualOutcomeMode(true);
    setOutcomeMode(mode);
  };

  return (
    <div className="min-w-0 space-y-4">
      <div>
        <h2 className="text-lg font-extrabold tracking-tight text-(--page-text) flex items-center gap-2">
          <Users className="w-5 h-5 shrink-0 text-brand" />
          人才共性与招人画像
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-secondary">
          自动对比两类人群在个人背景与 GPI 测评上的共性差异，帮助招人与面试提前发现规律；结果仅作群体参考，请勿据此给个人贴标签。
        </p>
      </div>

      {loading && (
        <BentoCard>
          <p className="text-sm text-secondary">正在整理人才共性与招人画像...</p>
        </BentoCard>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="surface-danger-soft flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-sm"
        >
          <span className="break-words">{error}</span>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            className="btn-secondary inline-flex items-center gap-1.5 text-xs font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 重新加载
          </button>
        </div>
      )}

      {!loading && !error && data && (
        <>
          {(() => {
            const summary = data.sampleSummary;
            const days = data.shortChurnDays;
            const portrait: OutcomeCommonalityPortrait =
              data.portraits?.[outcomeMode] ?? data.portraits?.retention;
            const unlinked = data.unlinkedChurnBreakdown;
            const unlinkedHasVisibleItems =
              unlinked.schoolTags.length > 0 ||
              unlinked.graduateStatus.length > 0 ||
              unlinked.leaveReasons.length > 0;

            const hasCrossData =
              portrait.crossCombinations.risk.length > 0 ||
              portrait.crossCombinations.positive.length > 0;
            const useLegacyFallback = outcomeMode === "retention" && !hasCrossData;

            const examPoolCount = data.portraits?.exam?.poolCount ?? 0;

            const verdictLine = !summary.totalTeachers
              ? "请切换批次或项目查看。"
              : !summary.onboardedCount && examPoolCount >= MIN_GROUP_SIZE
                ? `当前批次尚未核实到岗人数，已自动聚焦「招录终试共性」（可对比 ${examPoolCount} 人）；补齐入职名单后即可同步查看留任规律。`
                : !summary.onboardedCount
                  ? "暂不能判断留任情况，请先核对实际到岗名单和入职日期。"
                  : !summary.observedCount
                    ? `暂时无法判断 ${days} 天留任情况，请核对观察期与离职记录。`
                    : summary.observedCount < MIN_GROUP_SIZE
                      ? "可核对留任的人还很少，建议结合招录终试共性一起回看，暂不据此调整招聘条件。"
                      : "可直接对比背景与测评共性；比较前请留意项目、岗位与授课机会是否相近。";

            return (
              <>
                {/* 第 1 层：紧凑分析范围与底盘 */}
                <section
                  className="hero-aurora min-w-0 space-y-3 p-4 text-white sm:p-5"
                  aria-label="人才共性分析范围"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex items-center gap-1.5 text-sm font-bold">
                        <Users className="w-4 h-4" />
                        当前分析底盘
                      </span>
                      <span className="rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold">
                        {summary.maturityLabel}
                      </span>
                      <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white/90">
                        {data.showSensitiveGpi
                          ? "含测评维度 · 仅内部可见"
                          : "当前仅展示背景维度"}
                      </span>
                    </div>

                    {(batch || data.batchOptions.length > 0) && (
                      <div className="flex items-center gap-2 text-xs text-white/90">
                        <span className="shrink-0 font-medium">档案批次</span>
                        <SelectField
                          aria-label="按档案编号批次筛选"
                          value={batch}
                          onChange={(e) => {
                            setManualOutcomeMode(false);
                            setLoading(true);
                            setBatch(e.target.value);
                          }}
                          className="min-w-[130px] text-(--page-text)"
                        >
                          <option value="">全部档案</option>
                          {data.batchOptions.map((value) => (
                            <option key={value} value={value}>
                              {value}
                            </option>
                          ))}
                          {batch && !data.batchOptions.includes(batch) && (
                            <option value={batch}>{batch}（暂无档案）</option>
                          )}
                        </SelectField>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums lg:grid-cols-4">
                    <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2">
                      <div className="text-white/80">已建档</div>
                      <div className="mt-0.5 text-lg font-extrabold">{summary.totalTeachers} 份</div>
                    </div>
                    <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2">
                      <div className="text-white/80">
                        {data.showSensitiveGpi ? "GPI 测评覆盖" : "终试有评分"}
                      </div>
                      <div className="mt-0.5 text-lg font-extrabold">
                        {data.showSensitiveGpi
                          ? `${summary.gpiScoredCount} 人（${summary.gpiCoveragePct}%）`
                          : `${data.evaluatedCount} 份`}
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2">
                      <div className="text-white/80">终试可对比</div>
                      <div className="mt-0.5 text-lg font-extrabold">
                        {examPoolCount ? `${examPoolCount} 人` : "暂不足"}
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2">
                      <div className="text-white/80">满 {days} 天可核对</div>
                      <div className="mt-0.5 text-lg font-extrabold">
                        {summary.observedCount ? `${summary.observedCount} 人` : "待补入职"}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-white/95" role="status">
                    {verdictLine}
                  </p>
                </section>

                <SegmentedTabs
                  ariaLabel="人才共性与招人画像子页签"
                  options={[
                    { value: "retention" as PanelTab, label: "共性画像与招人规律" },
                    { value: "radar" as PanelTab, label: "分项目能力对比与流失前因" },
                    { value: "standards" as PanelTab, label: "选人标准与面试尺子" },
                  ]}
                  value={activeTab}
                  onChange={setActiveTab}
                />

                {activeTab === "retention" && (
                  <>
                    {/* 结果切换条 */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <SegmentedTabs
                        ariaLabel="共性对比结果切换"
                        options={[
                          {
                            value: "retention" as OutcomeMode,
                            label: `入职留存共性（${data.portraits.retention.poolCount} 人）`,
                          },
                          {
                            value: "exam" as OutcomeMode,
                            label: `招录终试共性（${examPoolCount} 人）`,
                          },
                        ]}
                        value={outcomeMode}
                        onChange={handleSelectOutcomeMode}
                      />

                      <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                        <StatusBadge
                          tone="success"
                          label={`${portrait.positiveLabel} ${portrait.positiveCount} 人（${portrait.baselinePositiveRate}%）`}
                        />
                        <StatusBadge
                          tone="danger"
                          label={`${portrait.negativeLabel} ${portrait.negativeCount} 人（${portrait.baselineNegativeRate}%）`}
                        />
                      </div>
                    </div>

                    {/* 第 2 层：两类人群共性对照（一屏双栏主角） */}
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                      <BentoCard className="min-w-0 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h3 className="flex items-center gap-2 text-sm font-bold text-(--page-text)">
                              <Users className="h-4 w-4 shrink-0 text-brand" />
                              个人信息共性差异
                            </h3>
                            <p className="mt-0.5 text-xs text-secondary">
                              {portrait.canCompareGroups
                                ? `已按「${shortLabel(portrait.positiveLabel)}」与「${shortLabel(portrait.negativeLabel)}」占比差距自动排序，差异越靠前越值得留意。`
                                : "任一对比组人数少于 5 人时，暂不展开两组占比差，可先查看已有组内比率。"}
                            </p>
                          </div>
                        </div>

                        {portrait.backgroundContrast.length === 0 ? (
                          <EmptyState
                            compact
                            illustration="compass"
                            title="当前对比组人数不足 5 人"
                            description={
                              outcomeMode === "retention"
                                ? "补齐入职与离职日期后，这里会自动展示两类人群在专业、学历、教资、渠道等维度上的共性差异。"
                                : "补充终试结论后，这里会自动对比通过组与未通过组的背景特征。"
                            }
                          />
                        ) : (
                          <div className="space-y-2">
                            {portrait.backgroundContrast.map((item) => (
                              <ContrastRow
                                key={item.key}
                                item={item}
                                positiveLabel={portrait.positiveLabel}
                                negativeLabel={portrait.negativeLabel}
                                canCompareGroups={portrait.canCompareGroups}
                              />
                            ))}
                          </div>
                        )}
                      </BentoCard>

                      <GpiComparisonCard
                        showSensitiveGpi={data.showSensitiveGpi}
                        gpi={portrait.gpiComparison}
                        positiveLabel={portrait.positiveLabel}
                        negativeLabel={portrait.negativeLabel}
                        canCompareGroups={portrait.canCompareGroups}
                      />
                    </div>

                    {/* 第 3 层：「个人背景 × GPI」交叉共性 Top 榜 */}
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                      <BentoCard className="min-w-0 space-y-3">
                        <div>
                          <h3 className="flex items-center gap-2 text-sm font-bold text-(--page-text)">
                            <AlertTriangle className="w-4 h-4 shrink-0 text-(--danger-text)" />
                            {useLegacyFallback
                              ? "需重点留意的背景与性格组合"
                              : "需提前关注与支持组合（背景 × GPI）"}
                          </h3>
                          <p className="mt-1 text-xs text-secondary">
                            {outcomeMode === "exam"
                              ? "这些组合中终试未通过或进入二培的比例高于整体均值，面试与备考辅导可多提前留意。"
                              : `这些组合中入职后 ${days} 天内流失比例高于整体均值，面试与入职初期可多了解对方的支持需求。`}
                          </p>
                        </div>
                        {useLegacyFallback ? (
                          <LegacyPatternList rows={data.churnSignals} kind="risk" days={days} />
                        ) : (
                          <CrossPatternTable
                            rows={portrait.crossCombinations.risk}
                            kind="risk"
                            mode={outcomeMode}
                            days={days}
                          />
                        )}
                      </BentoCard>

                      <BentoCard className="min-w-0 space-y-3">
                        <div>
                          <h3 className="flex items-center gap-2 text-sm font-bold text-(--page-text)">
                            <TrendingUp className="w-4 h-4 shrink-0 text-(--growth-text)" />
                            {useLegacyFallback
                              ? "更容易稳定留任与转正的特征"
                              : "高留任 / 高通过共性组合（背景 × GPI）"}
                          </h3>
                          <p className="mt-1 text-xs text-secondary">
                            {outcomeMode === "exam"
                              ? "这些组合的终试通过率高于整体均值，可作为简历初筛和渠道投入的参考方向。"
                              : "这些组合的顺利转正率高于整体均值，可作为筛选候选人时的参考方向。"}
                          </p>
                        </div>
                        {useLegacyFallback ? (
                          <LegacyPatternList
                            rows={data.successSignals}
                            kind="success"
                            days={days}
                          />
                        ) : (
                          <CrossPatternTable
                            rows={portrait.crossCombinations.positive}
                            kind="positive"
                            mode={outcomeMode}
                            days={days}
                          />
                        )}
                      </BentoCard>
                    </div>

                    {portrait.crossCombinations.suppressedCount > 0 && (
                      <p className="flex items-center gap-1.5 text-xs text-muted">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        为避免少数个案被单独贴标签，当前视角下已有{" "}
                        {portrait.crossCombinations.suppressedCount} 组不足 {MIN_GROUP_SIZE}{" "}
                        人的细分组合自动隐去。
                      </p>
                    )}

                    {/* 第 4 层：落回业务的 3 栏动作建议 */}
                    <BentoCard className="min-w-0 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="flex items-center gap-2 text-sm font-bold text-(--page-text)">
                          <Lightbulb className="w-4 h-4 shrink-0 text-brand" />
                          给招聘与带教团队的动作参考
                        </h3>
                        <span className="text-[11px] text-muted">
                          基于当前「{outcomeMode === "exam" ? "招录终试" : "入职留存"}」共性整理
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-3 text-xs lg:grid-cols-3">
                        <TakeawayBlock
                          title="简历初筛优先看"
                          tone="growth"
                          items={portrait.actionHints.screening}
                        />
                        <TakeawayBlock
                          title="面试重点追问"
                          tone="warm"
                          items={portrait.actionHints.interview}
                        />
                        <TakeawayBlock
                          title="入职前 30 天重点帮扶"
                          tone="brand"
                          items={portrait.actionHints.onboarding}
                        />
                      </div>

                      {unlinked.total > 0 && (
                        <div className="min-w-0 space-y-2.5 rounded-xl border border-(--border-subtle) bg-(--surface-card) p-3.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--border-subtle) pb-2">
                            <h4 className="font-bold text-(--page-text)">
                              历史离职记录（尚未关联到具体档案）
                            </h4>
                            <span className="text-secondary tabular-nums">
                              共 {unlinked.total} 条
                            </span>
                          </div>
                          <p className="leading-relaxed text-secondary">
                            这些历史记录只用于观察招聘来源的整体分布，不用于评价任何个人。
                          </p>
                          {unlinkedHasVisibleItems ? (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                              <BreakdownGroup title="院校层次" items={unlinked.schoolTags} />
                              <BreakdownGroup title="毕业状态" items={unlinked.graduateStatus} />
                              <BreakdownGroup title="主要原因" items={unlinked.leaveReasons} />
                            </div>
                          ) : (
                            <p className="text-secondary">
                              该部分记录不足 {MIN_GROUP_SIZE} 条或单一标签人数过少，暂不展开细分。
                            </p>
                          )}
                        </div>
                      )}
                    </BentoCard>
                  </>
                )}

                {activeTab === "radar" && (
                  <ProjectRadarCompareSection
                    radars={data.projectRadars ?? []}
                    exitSummary={data.preHireExitSummary ?? FALLBACK_EXIT_SUMMARY}
                  />
                )}

                {activeTab === "standards" && (
                  <HiringStandardsSection
                    standards={data.hiringStandards ?? DEFAULT_HIRING_STANDARDS}
                    projectFilter={projectFilter}
                    canEdit={data.canEditStandards === true}
                    onUpdated={() => setReloadKey((key) => key + 1)}
                  />
                )}
              </>
            );
          })()}
        </>
      )}
    </div>
  );
}
