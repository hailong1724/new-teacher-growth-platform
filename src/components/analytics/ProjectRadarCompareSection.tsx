"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Pencil,
  ShieldCheck,
  Target,
  TrendingDown,
  Users,
} from "lucide-react";
import {
  BentoCard,
  EmptyState,
  InfoTip,
  SegmentedTabs,
  SlideDrawer,
  StatusBadge,
} from "@/components/ui/Primitives";
import {
  EVIDENCE_BOUNDARIES,
  type EvidenceBoundaryRow,
  type HiringStandardsConfig,
  type InterviewQuestionRule,
  type PreHireExitSummary,
  type ProjectHiringStandard,
  type ProjectRadarComparison,
  type RadarDimensionPoint,
} from "@/lib/hiring-standards";

const RADAR_VIEW = { width: 300, height: 260, cx: 150, cy: 124, radius: 76 };

function polar(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
}

function axisAngle(index: number, total: number): number {
  return -90 + (index * 360) / total;
}

function ringPoints(count: number, radius: number): string {
  return Array.from({ length: count }, (_, index) => {
    const angle = axisAngle(index, count);
    const point = polar(RADAR_VIEW.cx, RADAR_VIEW.cy, radius, angle);
    return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
  }).join(" ");
}

function valuePoints(dimensions: RadarDimensionPoint[], count: number, radius: number): string {
  return dimensions
    .map((dim, index) => {
      if (dim.actualScore == null) return null;
      const score = Math.max(1, Math.min(5, dim.actualScore));
      const point = polar(
        RADAR_VIEW.cx,
        RADAR_VIEW.cy,
        (score / 5) * radius,
        axisAngle(index, count)
      );
      return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
    })
    .filter((item): item is string => Boolean(item))
    .join(" ");
}

function idealPoints(dimensions: RadarDimensionPoint[], count: number, radius: number): string {
  return dimensions
    .map((dim, index) => {
      const score = Math.max(1, Math.min(5, dim.idealScore));
      const point = polar(
        RADAR_VIEW.cx,
        RADAR_VIEW.cy,
        (score / 5) * radius,
        axisAngle(index, count)
      );
      return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
    })
    .join(" ");
}

function DimensionRadar({
  dimensions,
  showActual,
}: {
  dimensions: RadarDimensionPoint[];
  showActual: boolean;
}) {
  const count = dimensions.length;
  if (count < 3) {
    return (
      <div className="flex h-56 items-center justify-center rounded-xl border border-(--border-subtle) surface-subtle text-xs text-secondary">
        维度不足，暂无法绘制雷达图
      </div>
    );
  }
  const { cx, cy, radius } = RADAR_VIEW;
  const ideal = idealPoints(dimensions, count, radius);
  const actualValid = dimensions.filter((dim) => dim.actualScore != null);
  const actual = valuePoints(dimensions, count, radius);
  const allActualPresent = actualValid.length === count;
  const actualCoords = dimensions.map((dim, index) => {
    if (dim.actualScore == null) return null;
    const score = Math.max(1, Math.min(5, dim.actualScore));
    return polar(cx, cy, (score / 5) * radius, axisAngle(index, count));
  });
  const adjacentActualEdges = actualCoords.flatMap((from, index) => {
    if (!from) return [];
    const nextIndex = (index + 1) % count;
    const to = actualCoords[nextIndex];
    if (!to) return [];
    return [{ key: `${index}-${nextIndex}`, from, to }];
  });
  const rings = [1, 2, 3, 4, 5];

  return (
    <svg
      viewBox={`0 0 ${RADAR_VIEW.width} ${RADAR_VIEW.height}`}
      className="mx-auto h-auto w-full max-w-[320px]"
      role="img"
      aria-label={`理想模型与当前估算${count}维雷达对比`}
    >
      {rings.map((level) => (
        <polygon
          key={`ring-${level}`}
          points={ringPoints(count, (radius * level) / 5)}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth={level === 5 ? 1.2 : 0.7}
        />
      ))}
      {dimensions.map((dim, index) => {
        const angle = axisAngle(index, count);
        const end = polar(cx, cy, radius, angle);
        const labelPoint = polar(cx, cy, radius + 20, angle);
        const rad = (angle * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const anchor = cos > 0.25 ? "start" : cos < -0.25 ? "end" : "middle";
        const dy = sin > 0.5 ? 4 : sin < -0.5 ? -2 : 3;
        return (
          <g key={`axis-${dim.key}`}>
            <line
              x1={cx}
              y1={cy}
              x2={end.x}
              y2={end.y}
              stroke="var(--border-subtle)"
              strokeWidth={0.7}
            />
            <text
              x={labelPoint.x}
              y={labelPoint.y + dy}
              textAnchor={anchor}
              fontSize={10}
              fontWeight={600}
              fill="var(--text-secondary)"
            >
              {dim.label}
            </text>
          </g>
        );
      })}

      <polygon
        points={ideal}
        fill="var(--brand-color)"
        fillOpacity={0.1}
        stroke="var(--brand-color)"
        strokeWidth={2}
        strokeDasharray="5 4"
      />

      {showActual && actualValid.length > 0 && (
        <>
          {allActualPresent ? (
            <polygon
              points={actual}
              fill="var(--warm-color)"
              fillOpacity={0.16}
              stroke="var(--warm-color)"
              strokeWidth={2.2}
            />
          ) : (
            adjacentActualEdges.map((edge) => (
              <line
                key={`edge-${edge.key}`}
                x1={edge.from.x}
                y1={edge.from.y}
                x2={edge.to.x}
                y2={edge.to.y}
                stroke="var(--warm-color)"
                strokeWidth={2}
                strokeLinecap="round"
              />
            ))
          )}
          {dimensions.map((dim, index) => {
            if (dim.actualScore == null) return null;
            const score = Math.max(1, Math.min(5, dim.actualScore));
            const point = polar(cx, cy, (score / 5) * radius, axisAngle(index, count));
            return (
              <circle
                key={`actual-${dim.key}`}
                cx={point.x}
                cy={point.y}
                r={3}
                fill="var(--warm-color)"
                stroke="var(--surface-card)"
                strokeWidth={1}
              />
            );
          })}
        </>
      )}
    </svg>
  );
}

function RadarLegend({ showActual }: { showActual: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-secondary">
      <span className="inline-flex items-center gap-1.5">
        <svg width="24" height="8" aria-hidden="true">
          <line
            x1="0"
            y1="4"
            x2="24"
            y2="4"
            stroke="var(--brand-color)"
            strokeWidth="2"
            strokeDasharray="5 4"
          />
        </svg>
        理想标准
      </span>
      {showActual && (
        <span className="inline-flex items-center gap-1.5">
          <svg width="24" height="8" aria-hidden="true">
            <line
              x1="0"
              y1="4"
              x2="24"
              y2="4"
              stroke="var(--warm-color)"
              strokeWidth="2.2"
            />
          </svg>
          当前估算
        </span>
      )}
    </div>
  );
}

function ProjectRadarCard({ radar }: { radar: ProjectRadarComparison }) {
  const missingDims = radar.dimensions.filter((dim) => dim.actualScore == null);
  const measuredDims = radar.dimensions.filter((dim) => dim.actualScore != null);

  return (
    <BentoCard className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--border-subtle) pb-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <h3 className="text-sm font-extrabold text-(--page-text)">{radar.project}</h3>
          <span className="text-[11px] text-muted">{radar.segment}</span>
          <InfoTip
            label="项目能力对比说明"
            content={
              <>
                <span className="block">
                  对比仅用于回顾项目情况，请结合原始记录判断个人表现。
                </span>
                {radar.dimensions.some((d) => d.key === "stability") && (
                  <span className="mt-1 block text-secondary">
                    稳定性按实际入职满 90 天后的留任情况估算。日期不明或观察期未满的记录不计入，可统计人数不足 5
                    人时留空。
                  </span>
                )}
              </>
            }
          />
        </div>
        <StatusBadge tone="brand" label={radar.summaryOneLiner} />
      </div>

      <DimensionRadar
        dimensions={radar.dimensions}
        showActual={!radar.insufficientSample}
      />
      <RadarLegend showActual={!radar.insufficientSample} />

      {!radar.insufficientSample && measuredDims.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-(--border-subtle)">
          <table className="report-table">
            <thead>
              <tr>
                <th>已测维度</th>
                <th className="w-28">估算 / 理想</th>
                <th className="w-20 text-right">差值</th>
              </tr>
            </thead>
            <tbody>
              {measuredDims.map((dim) => {
                const actual = dim.actualScore ?? 0;
                const diff = actual - dim.idealScore;
                const pct = Math.max(0, Math.min(100, (actual / 5) * 100));
                return (
                  <tr key={dim.key}>
                    <td className="font-semibold text-(--page-text)">{dim.label}</td>
                    <td className="align-middle">
                      <div className="flex items-center justify-between text-[11px] tabular-nums">
                        <span className="font-bold text-(--page-text)">{actual.toFixed(1)}</span>
                        <span className="text-muted">/{dim.idealScore.toFixed(1)}</span>
                      </div>
                      <div className="report-bar-track mt-0.5">
                        <div
                          className={`h-full rounded-full ${diff < -0.5 ? "report-bar-warm" : "report-bar-growth"}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </td>
                    <td
                      className={`text-right text-xs font-bold tabular-nums ${
                        diff < -0.5
                          ? "text-(--warm-text)"
                          : diff >= 0
                            ? "text-(--growth-text)"
                            : "text-secondary"
                      }`}
                    >
                      {diff >= 0 ? `+${diff.toFixed(1)}` : diff.toFixed(1)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {radar.insufficientSample ? (
        <div className="report-callout report-callout-brand flex items-start gap-2 text-xs">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
          <span className="break-words text-secondary">
            该项目已评估人数不足 5 人，暂不作对比。
          </span>
        </div>
      ) : (
        <>
          {radar.topGaps.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-secondary">
                <TrendingDown className="h-3.5 w-3.5 text-(--warm-text)" />
                重点差距
              </span>
              {radar.topGaps.map((gap) => (
                <span
                  key={gap.key}
                  className="surface-warm-soft inline-flex flex-wrap items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                >
                  <span>{gap.label}</span>
                  <span className="tabular-nums">低 {Math.abs(gap.gap).toFixed(1)} 分</span>
                </span>
              ))}
            </div>
          )}
          {missingDims.length > 0 && (
            <p className="text-[11px] text-muted">
              暂缺考察记录（不折算低分）：{missingDims.map((dim) => dim.label).join("、")}
            </p>
          )}
        </>
      )}
    </BentoCard>
  );
}

function ExitBreakdownBlock({ summary }: { summary: PreHireExitSummary }) {
  return (
    <BentoCard className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-(--page-text)">
          <Users className="h-4 w-4 shrink-0 text-brand" />
          到岗前与培训期退出原因分布
        </h3>
        <StatusBadge tone="warm" label="前移观察入营前与培训中流失" />
      </div>

      {summary.insufficientSample ? (
        <p className="surface-subtle rounded-xl border p-3 text-xs leading-relaxed text-secondary">
          {summary.summaryLine}
        </p>
      ) : (
        <>
          <p className="text-xs leading-relaxed text-secondary">{summary.summaryLine}</p>
          <div className="space-y-2.5">
            {summary.items.map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-(--page-text) break-words">
                    {item.label}
                  </span>
                  <span className="tabular-nums text-secondary">
                    {item.count} 条 · {item.pct}%
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-(--surface-subtle)">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(0, Math.min(100, item.pct))}%`,
                      background: "var(--brand-color)",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </BentoCard>
  );
}

const boundaryTone: Record<EvidenceBoundaryRow["tone"], "neutral" | "warm" | "brand"> = {
  neutral: "neutral",
  warm: "warm",
  brand: "brand",
};

function EvidenceBoundaryBlock() {
  return (
    <BentoCard className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <h3 className="flex items-center gap-2 text-sm font-bold text-(--page-text)">
          <ShieldCheck className="h-4 w-4 shrink-0 text-brand" />
          筛选与面试参考边界表
        </h3>
        <InfoTip
          label="筛选与面试参考边界说明"
          content="明确哪些信息用于设卡、哪些只进入带教参考，避免单一证据替人做决定。"
        />
      </div>
      <div className="overflow-x-auto rounded-xl border border-(--border-subtle)">
        <table className="report-table">
          <thead>
            <tr>
              <th className="w-32">考察信息</th>
              <th className="w-28">定位</th>
              <th>原因与使用方式</th>
            </tr>
          </thead>
          <tbody>
            {EVIDENCE_BOUNDARIES.map((row) => (
              <tr key={row.dimension}>
                <td className="font-bold text-(--page-text)">{row.dimension}</td>
                <td>
                  <StatusBadge tone={boundaryTone[row.tone]} label={row.conclusion} />
                </td>
                <td className="space-y-1 text-xs leading-5 text-secondary">
                  <p>{row.reason}</p>
                  <p className="text-(--page-text)">
                    <strong>怎么用：</strong>
                    {row.usage}
                  </p>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </BentoCard>
  );
}

export function ProjectRadarCompareSection({
  radars,
  exitSummary,
}: {
  radars: ProjectRadarComparison[];
  exitSummary: PreHireExitSummary;
}) {
  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <h3 className="flex items-center gap-2 text-base font-extrabold text-(--page-text)">
          <Target className="h-5 w-5 shrink-0 text-brand" />
          分项目能力对比与流失前因
        </h3>
        <InfoTip
          label="分项目能力对比说明"
          content="虚线为各项目理想选人模型，实线为当前已观察到的估算现状；缺少考察记录的维度留空，不折算低分。"
        />
      </div>

      {radars.length === 0 ? (
        <EmptyState illustration="compass" title="暂无可对比项目" />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {radars.map((radar) => (
            <ProjectRadarCard key={radar.project} radar={radar} />
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ExitBreakdownBlock summary={exitSummary} />
        <EvidenceBoundaryBlock />
      </div>
    </div>
  );
}

function StandardQuestionCard({
  question,
  index,
}: {
  question: InterviewQuestionRule;
  index: number;
}) {
  return (
    <div className="rounded-xl border border-(--border-subtle) bg-(--surface-card) p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="surface-brand-soft inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold">
          第 {index + 1} 题 · {question.dimension}
        </span>
        {question.isRedline && (
          <StatusBadge tone="warm" label="核心红线 · 重点核实" />
        )}
      </div>
      <p className="text-sm font-semibold leading-relaxed text-(--page-text) break-words">
        {question.ask}
      </p>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="report-callout report-callout-growth text-xs leading-relaxed">
          <div className="mb-1 flex items-center gap-1 font-bold text-(--growth-text)">
            <CheckCircle2 className="h-3.5 w-3.5" />
            建议通过
          </div>
          <p className="break-words text-(--page-text)">{question.passCriteria}</p>
        </div>
        <div className="report-callout report-callout-warm text-xs leading-relaxed">
          <div className="mb-1 flex items-center gap-1 font-bold text-(--warm-text)">
            <AlertCircle className="h-3.5 w-3.5" />
            需追问核实
          </div>
          <p className="break-words text-(--page-text)">{question.watchCriteria}</p>
        </div>
      </div>
    </div>
  );
}

type DraftState = {
  project: string;
  summaryOneLiner: string;
  hardCriteriaText: string;
  questions: InterviewQuestionRule[];
};

export function HiringStandardsSection({
  standards,
  projectFilter,
  canEdit,
  onUpdated,
}: {
  standards: HiringStandardsConfig;
  projectFilter?: string;
  canEdit: boolean;
  onUpdated: () => void;
}) {
  const projects = standards.projects;
  const matchedFilter =
    projectFilter && projectFilter !== "全部" && projects.some((p) => p.project === projectFilter)
      ? projectFilter
      : "";
  const [selectedProject, setSelectedProject] = useState(
    matchedFilter || projects[0]?.project || ""
  );
  useEffect(() => {
    if (matchedFilter) {
      setSelectedProject(matchedFilter);
    }
  }, [matchedFilter]);
  const selected = useMemo(
    () => projects.find((item) => item.project === selectedProject) || projects[0],
    [projects, selectedProject]
  );

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  if (!selected) {
    return (
      <EmptyState illustration="compass" title="暂无选人标准" />
    );
  }

  const openEditor = () => {
    setSaveError("");
    setDraft({
      project: selected.project,
      summaryOneLiner: selected.summaryOneLiner,
      hardCriteriaText: selected.hardCriteria.join("\n"),
      questions: selected.interviewQuestions.map((q) => ({ ...q })),
    });
    setDrawerOpen(true);
  };

  const updateQuestion = (
    index: number,
    field: "ask" | "passCriteria" | "watchCriteria",
    value: string
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const nextQuestions = prev.questions.map((q, i) => {
        if (i !== index) return q;
        if (field === "ask") return { ...q, ask: value };
        if (field === "passCriteria") return { ...q, passCriteria: value };
        return { ...q, watchCriteria: value };
      });
      return { ...prev, questions: nextQuestions };
    });
  };

  const handleSave = async () => {
    if (!draft || saving) return;
    setSaving(true);
    setSaveError("");
    const hardCriteria = draft.hardCriteriaText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    const nextProjects: ProjectHiringStandard[] = standards.projects.map((project) => {
      if (project.project !== draft.project) return project;
      return {
        ...project,
        summaryOneLiner: draft.summaryOneLiner.trim() || project.summaryOneLiner,
        hardCriteria: hardCriteria.length > 0 ? hardCriteria : project.hardCriteria,
        interviewQuestions: project.interviewQuestions.map((original, index) => {
          const edited = draft.questions[index];
          if (!edited) return original;
          return {
            ...original,
            ask: edited.ask.trim() || original.ask,
            passCriteria: edited.passCriteria.trim() || original.passCriteria,
            watchCriteria: edited.watchCriteria.trim() || original.watchCriteria,
          };
        }),
      };
    });

    try {
      const res = await fetch("/api/analytics/hiring-standards", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          standards: { ...standards, projects: nextProjects },
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json.error) {
        throw new Error(json?.error || "保存失败，请稍后重试");
      }
      setDrawerOpen(false);
      setDraft(null);
      onUpdated();
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "保存失败，请稍后重试"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <h3 className="flex items-center gap-2 text-base font-extrabold text-(--page-text)">
            <Target className="h-5 w-5 shrink-0 text-brand" />
            四项目选人标准与面试尺子
          </h3>
          <InfoTip
            label="选人标准与面试尺子说明"
            content="每个项目都有一句话关注点、硬性背景参考和 5 道行为面试题，面试时对照「建议通过」和「需追问核实」逐题观察。"
          />
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openEditor}
            className="btn-primary-glow inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold"
          >
            <Pencil className="h-3.5 w-3.5" />
            调整标准与问题
          </button>
        )}
      </div>

      <SegmentedTabs
        ariaLabel="选择项目查看选人标准"
        size="sm"
        options={projects.map((project) => ({
          value: project.project,
          label: project.project,
        }))}
        value={selected.project}
        onChange={setSelectedProject}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)]">
        <div className="space-y-4">
          <BentoCard tone="brand" className="min-w-0 space-y-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-base font-extrabold text-(--page-text)">{selected.project}</h4>
                <StatusBadge tone="neutral" label={selected.segment} />
              </div>
              <p className="mt-2 text-sm font-bold leading-relaxed text-(--page-text)">
                {selected.summaryOneLiner}
              </p>
            </div>

            <div>
              <div className="text-xs font-bold text-secondary">硬性背景参考</div>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-(--page-text)">
                {selected.hardCriteria.map((item, index) => (
                  <li key={`${selected.project}-criteria-${index}`} className="break-words">
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <div className="text-xs font-bold text-secondary">核心关注关键词</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {selected.coreKeywords.map((keyword) => (
                  <span
                    key={keyword}
                    className="surface-brand-soft inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                  >
                    {keyword}
                  </span>
                ))}
              </div>
            </div>
          </BentoCard>

          <BentoCard className="min-w-0 space-y-2.5">
            <h4 className="text-sm font-bold text-(--page-text)">理想能力模型（1–5 分）</h4>
            <div className="overflow-x-auto rounded-xl border border-(--border-subtle)">
              <table className="report-table">
                <thead>
                  <tr>
                    <th>能力维度</th>
                    <th className="w-16 text-right">理想分</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.radarDimensions.map((dim) => (
                    <tr key={dim.key}>
                      <td>
                        <div className="font-semibold text-(--page-text)">{dim.label}</div>
                        <div className="text-[11px] text-muted">{dim.sourceHint}</div>
                      </td>
                      <td className="text-right font-extrabold tabular-nums text-brand">
                        {dim.idealScore.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </BentoCard>
        </div>

        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <h4 className="text-sm font-bold text-(--page-text)">
              行为面试题（{selected.interviewQuestions.length} 道）
            </h4>
            <InfoTip
              label="行为面试题说明"
              content="建议边问边记录具体动作与证据。"
            />
          </div>
          {selected.interviewQuestions.map((question, index) => (
            <StandardQuestionCard
              key={question.id}
              question={question}
              index={index}
            />
          ))}
        </div>
      </div>

      <SlideDrawer
        open={drawerOpen}
        onClose={() => {
          if (!saving) {
            setDrawerOpen(false);
            setDraft(null);
          }
        }}
        title={`调整「${selected.project}」选人标准`}
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setDrawerOpen(false);
                setDraft(null);
              }}
              className="btn-secondary text-xs font-semibold"
            >
              取消
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="btn-primary-glow inline-flex items-center gap-1.5 text-xs font-semibold"
            >
              {saving ? "正在保存..." : "保存并刷新"}
            </button>
          </div>
        }
      >
        {draft && (
          <div className="space-y-4">
            {saveError && (
              <div
                role="alert"
                className="surface-danger-soft rounded-xl border p-3 text-xs leading-relaxed"
              >
                {saveError}
              </div>
            )}

            <div>
              <label
                htmlFor="hiring-standard-summary"
                className="mb-1.5 block text-sm font-semibold text-(--page-text)"
              >
                一句话核心关注点
              </label>
              <input
                id="hiring-standard-summary"
                value={draft.summaryOneLiner}
                onChange={(e) =>
                  setDraft((prev) =>
                    prev ? { ...prev, summaryOneLiner: e.target.value } : prev
                  )
                }
                className="input-refined w-full px-3 py-2.5 text-sm"
                placeholder="用一句通俗中文说明这个项目最看重什么"
              />
            </div>

            <div>
              <label
                htmlFor="hiring-standard-criteria"
                className="mb-1.5 block text-sm font-semibold text-(--page-text)"
              >
                硬性背景条件（每行一条）
              </label>
              <textarea
                id="hiring-standard-criteria"
                rows={3}
                value={draft.hardCriteriaText}
                onChange={(e) =>
                  setDraft((prev) =>
                    prev ? { ...prev, hardCriteriaText: e.target.value } : prev
                  )
                }
                className="input-refined w-full px-3 py-2.5 text-sm"
                placeholder="每行填写一条基础参考条件"
              />
            </div>

            {draft.questions.map((question, index) => (
              <div
                key={question.id}
                className="space-y-2.5 rounded-2xl border border-(--border-subtle) bg-(--surface-subtle) p-3.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="surface-brand-soft inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold">
                    第 {index + 1} 题 · {question.dimension}
                  </span>
                  {question.isRedline && (
                    <StatusBadge tone="warm" label="核心红线 · 重点核实" />
                  )}
                </div>
                <div>
                  <label
                    htmlFor={`question-ask-${question.id}`}
                    className="mb-1 block text-xs font-semibold text-secondary"
                  >
                    面试问题
                  </label>
                  <textarea
                    id={`question-ask-${question.id}`}
                    rows={2}
                    value={question.ask}
                    onChange={(e) => updateQuestion(index, "ask", e.target.value)}
                    className="input-refined w-full px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor={`question-pass-${question.id}`}
                      className="mb-1 block text-xs font-semibold text-secondary"
                    >
                      建议通过
                    </label>
                    <textarea
                      id={`question-pass-${question.id}`}
                      rows={3}
                      value={question.passCriteria}
                      onChange={(e) =>
                        updateQuestion(index, "passCriteria", e.target.value)
                      }
                      className="input-refined w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`question-watch-${question.id}`}
                      className="mb-1 block text-xs font-semibold text-secondary"
                    >
                      需追问核实
                    </label>
                    <textarea
                      id={`question-watch-${question.id}`}
                      rows={3}
                      value={question.watchCriteria}
                      onChange={(e) =>
                        updateQuestion(index, "watchCriteria", e.target.value)
                      }
                      className="input-refined w-full px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </SlideDrawer>
    </div>
  );
}
