"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Lightbulb, RefreshCw, TrendingUp, Users } from "lucide-react";
import { BentoCard, EmptyState, SegmentedTabs } from "@/components/ui/Primitives";
import type {
  ChurnBreakdownItem,
  HiringPortraitResult,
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

function PatternList({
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
            <th className="w-20 text-right">{kind === "risk" ? "转正率" : `${days} 天内`}</th>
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
                  {row.total < MIN_GROUP_SIZE && (
                    <span className="mt-1 inline-block text-[10px] font-semibold text-(--warm-text)">
                      人数少于 5 人（当前 {row.total} 人），仅供参考
                    </span>
                  )}
                </td>
                <td className="text-right font-semibold tabular-nums text-secondary">
                  {row.total} 人
                </td>
                <td>
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className={kind === "risk" ? "font-bold text-(--danger-text)" : "font-bold text-(--growth-text)"}>
                      {primaryRate}%
                    </span>
                    <span className="text-[11px] text-secondary">{primaryCount} 人</span>
                  </div>
                  <div className="report-bar-track mt-1">
                    <div
                      className={`h-full rounded-full ${kind === "risk" ? "report-bar-danger" : "report-bar-growth"}`}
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
  const [activeTab, setActiveTab] = useState<PanelTab>("retention");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    const query =
      projectFilter && projectFilter !== "全部"
        ? `?project=${encodeURIComponent(projectFilter)}`
        : "";
    fetch(`/api/analytics/hiring-portrait${query}`, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok || !json || json.error) {
          throw new Error(json?.error || "load_failed");
        }
        return json as HiringPortraitPanelData;
      })
      .then((json) => {
        if (!cancelled) setData(json);
      })
      .catch(() => {
        if (!cancelled) {
          setData(null);
          setError("暂时无法加载招人参考画像，请检查访问权限或稍后重试。");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectFilter, reloadKey]);

  return (
    <div className="min-w-0 space-y-4">
      <div>
        <h2 className="text-lg font-extrabold tracking-tight text-(--page-text) flex items-center gap-2">
          <Users className="w-5 h-5 shrink-0 text-brand" />
          招人参考画像
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-secondary">
          把入职后的真实留存与转正表现反哺给招聘，辅助筛选更有潜力的候选人特征组合。
        </p>
      </div>

      {loading && (
        <BentoCard>
          <p className="text-sm text-secondary">正在整理招人参考画像...</p>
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
            const suppressedCount = data.suppressedPatternCount ?? 0;
            const unlinked = data.unlinkedChurnBreakdown;
            const unlinkedHasVisibleItems =
              unlinked.schoolTags.length > 0 ||
              unlinked.graduateStatus.length > 0 ||
              unlinked.leaveReasons.length > 0;

            return (
              <>
                <section className="hero-aurora min-w-0 space-y-3 p-4 text-white sm:p-5" aria-label="招人画像参考范围">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex items-center gap-1.5 text-sm font-bold">
                        <Users className="w-4 h-4" />
                        当前参考人数与数据积累
                      </span>
                      <span className="rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold">
                        {summary.maturityLabel}
                      </span>
                    </div>
                    <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white/90">
                      {data.showSensitiveGpi
                        ? "含测评维度 · 内部视角（新师不可见）"
                        : "当前仅展示背景与经历特征"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums sm:grid-cols-3 lg:grid-cols-5">
                    <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2.5">
                      <div className="text-white/80">已建档人数</div>
                      <div className="mt-1 text-lg font-extrabold">{summary.totalTeachers} 人</div>
                    </div>
                    <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2.5">
                      <div className="text-white/80">已入职人数</div>
                      <div className="mt-1 text-lg font-extrabold">{summary.onboardedCount} 人</div>
                    </div>
                    <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2.5">
                      <div className="text-white/80">已有转正或离职结果</div>
                      <div className="mt-1 text-lg font-extrabold">{summary.closedLoopCount} 人</div>
                    </div>
                    <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2.5">
                      <div className="text-white/80">{days} 天内离职</div>
                      <div className="mt-1 text-lg font-extrabold">{summary.shortChurnCount} 人</div>
                    </div>
                    <div className="col-span-2 rounded-xl border border-white/20 bg-white/10 px-3 py-2.5 sm:col-span-1">
                      <div className="text-white/80">已顺利转正</div>
                      <div className="mt-1 text-lg font-extrabold">{summary.regularizedCount} 人</div>
                    </div>
                  </div>

                  {data.showSensitiveGpi ? (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-white/85">
                      <span className="font-semibold">
                        测评分数覆盖：{summary.gpiScoredCount} / {summary.totalTeachers} 人（
                        {summary.gpiCoveragePct}%）
                      </span>
                      {summary.gpiScoredCount === 0 && (
                        <span className="rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-[11px]">
                          测评分数尚未识别或录入，可重新导入报告或补录关键分值
                        </span>
                      )}
                      {summary.gpiScoredCount > 0 &&
                        summary.gpiAssessedCount > summary.gpiScoredCount && (
                          <span className="rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-[11px]">
                            另有 {summary.gpiAssessedCount - summary.gpiScoredCount} 人缺少关键分值，可按需补录
                          </span>
                        )}
                    </div>
                  ) : (
                    <p className="text-xs text-white/85">
                      当前账号未展示测评维度；以下仅按专业、学历、教资和招聘渠道等背景特征汇总。
                    </p>
                  )}

                  {suppressedCount > 0 && (
                    <div className="flex items-start gap-1.5 text-xs text-white/80">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        为避免少数个案被单独贴标签，{suppressedCount} 组人数少于 {MIN_GROUP_SIZE} 人的特征已自动隐去。
                      </span>
                    </div>
                  )}
                </section>

                <SegmentedTabs
                  ariaLabel="招人参考画像子页签"
                  options={[
                    { value: "retention" as PanelTab, label: "留存与转正规律" },
                    { value: "radar" as PanelTab, label: "分项目能力对比与流失前因" },
                    { value: "standards" as PanelTab, label: "选人标准与面试尺子" },
                  ]}
                  value={activeTab}
                  onChange={setActiveTab}
                />

                {activeTab === "retention" && (
                <>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <BentoCard className="min-w-0 space-y-3">
                    <div>
                      <h3 className="flex items-center gap-2 text-sm font-bold text-(--page-text)">
                        <AlertTriangle className="w-4 h-4 shrink-0 text-(--danger-text)" />
                        需重点留意的背景与性格组合
                      </h3>
                      <p className="mt-1 text-xs text-secondary">
                        这些特征组合中，入职后 {days} 天内离开的人相对集中，面试时可多了解对方的适应与支持需求。
                      </p>
                    </div>
                    <PatternList rows={data.churnSignals} kind="risk" days={days} />
                  </BentoCard>

                  <BentoCard className="min-w-0 space-y-3">
                    <div>
                      <h3 className="flex items-center gap-2 text-sm font-bold text-(--page-text)">
                        <TrendingUp className="w-4 h-4 shrink-0 text-(--growth-text)" />
                        更容易稳定留任与转正的特征
                      </h3>
                      <p className="mt-1 text-xs text-secondary">
                        这些特征组合中，顺利转正留任的人相对集中，可作为筛选候选人时的参考方向。
                      </p>
                    </div>
                    <PatternList rows={data.successSignals} kind="success" days={days} />
                  </BentoCard>
                </div>

                <BentoCard className="min-w-0 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-bold text-(--page-text)">
                      <Lightbulb className="w-4 h-4 shrink-0 text-brand" />
                      给人力招聘团队的动作参考
                    </h3>
                    <span className="text-[11px] text-muted">
                      结合当前范围的新师留存与转正结果整理
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 text-xs lg:grid-cols-3">
                    <TakeawayBlock
                      title="面试与入职初期多留意"
                      tone="warm"
                      items={data.hrTakeaways.watchOut}
                    />
                    <TakeawayBlock
                      title="可以优先关注"
                      tone="growth"
                      items={data.hrTakeaways.prefer}
                    />
                    <TakeawayBlock
                      title="下一步可补齐的数据"
                      tone="brand"
                      items={data.hrTakeaways.dataNextSteps}
                    />
                  </div>

                  {unlinked.total > 0 && (
                    <div className="min-w-0 space-y-2.5 rounded-xl border border-(--border-subtle) bg-(--surface-card) p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--border-subtle) pb-2">
                        <h4 className="font-bold text-(--page-text)">
                          历史离职记录（尚未关联到具体档案）
                        </h4>
                        <span className="text-secondary tabular-nums">共 {unlinked.total} 条</span>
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
