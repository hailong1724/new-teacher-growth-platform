"use client";

import React, { useEffect, useRef, useState } from "react";
import { Search, Sparkles } from "lucide-react";
import { BentoCard, SegmentedTabs, StatusBadge } from "@/components/ui/Primitives";

type PersonScope = "全部档案" | "在职新师" | "已离职新师";

type GroupComparison = {
  key: string;
  label: string;
  total: number;
  suppressedCount: number;
  rows: Array<{
    label: string;
    count: number;
    allowed: boolean;
    suppressed: boolean;
    startedRate: number | null;
    regularizedRate: number | null;
  }>;
};

type InsightResult = {
  mode?: string;
  modeLabel?: string;
  intent?: string;
  title?: string;
  summary?: string;
  highlights?: string[];
  suggestions?: string[];
  metrics?: Record<string, number | string | null>;
  scopeNote?: string;
  insufficientSample?: boolean;
  insufficientSampleNote?: string;
  minGroupSize?: number;
  groupComparisons?: GroupComparison[];
  populationMeta?: {
    totalCount?: number;
    count?: number;
    filters?: Record<string, unknown>;
  };
};

export interface AiGrowthAssistantPanelProps {
  project: string;
  cohortId?: string;
  cohortName?: string;
  startDate?: string;
  endDate?: string;
  scope?: string;
}

const PERSON_SCOPES: ReadonlyArray<PersonScope> = [
  "全部档案",
  "在职新师",
  "已离职新师",
];

const SCOPE_LABELS: Record<string, string> = {
  all_onboarded: "全部已入职新师",
  closed_only: "只看已有结果",
  full_lifecycle: "含职前全部新师",
};

const QUICK_QUESTIONS: ReadonlyArray<{ label: string; intent: string }> = [
  { label: "当前新师带教与授课进展如何？", intent: "teaching_progress" },
  { label: "目前最集中的待改进问题是什么？", intent: "issues" },
  { label: "通勤与适应相关离职原因占比如何？", intent: "commute_adaptation" },
  { label: "已离职新师有哪些结构特征？", intent: "churn_patterns" },
  { label: "入职新师平均课头数和跑校区情况如何？", intent: "class_load" },
  { label: "各项目招聘缺口与目标达成进度如何？", intent: "hiring_progress" },
];

const METRIC_META: Record<string, { label: string; unit?: string }> = {
  totalTeachers: { label: "当前范围档案", unit: "份" },
  startedTeachers: { label: "已入职新师", unit: "人" },
  onboardingTeachers: { label: "岗前成长营", unit: "人" },
  probationTeachers: { label: "带教成长期", unit: "人" },
  regularizedTeachers: { label: "独立授课阶段", unit: "人" },
  validChurnRecords: { label: "已核对离职记录", unit: "人" },
  commuteChurnRecords: { label: "通勤与地域相关离职", unit: "人" },
  conversionAverage: { label: "最近完整月份体验课转化均值", unit: "%" },
  mentorshipRecordCount: { label: "非自打卡带教记录", unit: "条" },
  observationCount: { label: "结构化能力观察", unit: "条" },
  avgClassCount: { label: "平均课头数" },
  multiCampusCount: { label: "跑校区人数", unit: "人" },
  multiCampusRate: { label: "跑校区占比", unit: "%" },
  avgLongRenewalRate: { label: "长续班率均值", unit: "%" },
  avgShortToLongRate: { label: "短续长转化率均值", unit: "%" },
  hiringTargetTotal: { label: "年度招聘目标", unit: "人" },
  hiringGapCount: { label: "招聘缺口", unit: "人" },
  hiringAchieveRate: { label: "招聘达成率", unit: "%" },
};

function scopeStatus(scope: PersonScope) {
  return scope === "全部档案" ? "全部" : scope;
}

export function AiGrowthAssistantPanel({
  project,
  cohortId = "全部",
  cohortName = "",
  startDate = "",
  endDate = "",
  scope = "all_onboarded",
}: AiGrowthAssistantPanelProps) {
  const [personScope, setPersonScope] = useState<PersonScope>("全部档案");
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [emptyHint, setEmptyHint] = useState("");
  const [result, setResult] = useState<InsightResult | null>(null);
  const [lastPrompt, setLastPrompt] = useState("");
  const requestSeq = useRef(0);
  const projectLabel = project && project !== "全部" ? project : "全部项目";
  const normalizedScope = scope && scope in SCOPE_LABELS ? scope : "all_onboarded";
  const scopeLabel = SCOPE_LABELS[normalizedScope] ?? normalizedScope;
  const cohortLabel =
    cohortId && cohortId !== "全部" ? cohortName || cohortId : "全部职前批次";
  const dateLabel =
    startDate || endDate ? `${startDate || "不限"} 至 ${endDate || "不限"}` : "不限日期";
  const cohortParam = cohortId && cohortId !== "全部" ? cohortId : "全部";

  useEffect(() => {
    requestSeq.current += 1;
    setResult(null);
    setError("");
    setEmptyHint("");
    setLastPrompt("");
    setLoading(false);
  }, [project, cohortId, startDate, endDate, scope, personScope]);

  const runInsight = async (text: string, intent?: string) => {
    const prompt = String(text ?? "").trim();
    if (!prompt) {
      setEmptyHint("请先输入想了解的问题，或点上面的快捷问题开始分析。");
      setError("");
      return;
    }
    setEmptyHint("");
    setError("");
    setLoading(true);
    setLastPrompt(prompt);
    const seq = ++requestSeq.current;
    try {
      const res = await fetch("/api/analytics/ai-insight", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          scope: normalizedScope,
          populationScope: normalizedScope,
          project: project || "全部",
          cohortId: cohortParam,
          startDate: startDate || "",
          endDate: endDate || "",
          statusFilter: scopeStatus(personScope),
          question: prompt,
          ...(intent ? { intent } : {}),
        }),
      });
      const data = await res.json().catch(() => null);
      if (seq !== requestSeq.current) return;
      if (!res.ok || !data) {
        setError(
          (data && typeof data.error === "string" && data.error) ||
            "暂时无法生成分析，请稍后重试。"
        );
        setResult(null);
        return;
      }
      setResult(data as InsightResult);
    } catch {
      if (seq !== requestSeq.current) return;
      setError("暂时无法生成分析，请检查网络后重试。");
      setResult(null);
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    void runInsight(question);
  };

  const metricEntries = result?.metrics
    ? Object.entries(result.metrics).filter(([key]) => key in METRIC_META)
    : [];
  const modeLabel = result?.modeLabel || "基于系统记录自动汇总";
  const minGroupSize = result?.minGroupSize ?? 5;
  const populationCount =
    typeof result?.populationMeta?.count === "number" ? result.populationMeta.count : null;
  const hasSuppressedGroup = (result?.groupComparisons ?? []).some(
    (group) => group.suppressedCount > 0
  );
  const resultText = [
    result?.summary,
    result?.scopeNote,
    result?.insufficientSampleNote,
    ...(result?.highlights ?? []),
  ]
    .filter((text): text is string => typeof text === "string" && text.trim().length > 0)
    .join(" ");
  const mentionsInsufficientSample =
    /不足\s*5\s*人|各满\s*5\s*人|双边.{0,6}不足|人数不足/.test(resultText);
  const insufficientSample =
    Boolean(result) &&
    (result?.insufficientSample === true ||
      mentionsInsufficientSample ||
      hasSuppressedGroup ||
      (populationCount !== null && populationCount < minGroupSize * 2));

  return (
    <BentoCard className="min-w-0 space-y-4" ariaLabel="成长分析助手">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-base font-bold text-(--page-text)">
            <Sparkles className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
            成长分析助手
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-secondary">
            按当前项目、职前培训批次、日期与统计范围汇总带教、授课和离职记录，选取快捷问题或输入中文问题即可查看分析。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge tone="warm" label="仅内部可见，新师不可见" />
          {result?.mode === "ai_enhanced" ? (
            <StatusBadge
              tone="success"
              label={modeLabel}
              className="surface-growth-soft font-bold"
            />
          ) : (
            <StatusBadge tone="brand" label={modeLabel} />
          )}
        </div>
      </div>

      <div
        className="surface-subtle flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border px-3 py-2 text-xs text-secondary"
        aria-label="当前生效筛选条件"
      >
        <span className="font-bold text-(--page-text)">当前生效筛选</span>
        <span>
          项目：<strong className="text-(--page-text)">{projectLabel}</strong>
        </span>
        <span>
          职前培训批次：<strong className="text-(--page-text)">{cohortLabel}</strong>
        </span>
        <span>
          日期：<strong className="text-(--page-text)">{dateLabel}</strong>
        </span>
        <span>
          统计范围：<strong className="text-(--page-text)">{scopeLabel}</strong>
        </span>
        <span>
          人员范围：<strong className="text-(--page-text)">{personScope}</strong>
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedTabs<PersonScope>
          size="sm"
          ariaLabel="人员范围切换"
          value={personScope}
          onChange={setPersonScope}
          options={PERSON_SCOPES.map((item) => ({ value: item, label: item }))}
        />
        <span className="text-xs text-secondary">
          筛选条件变化后请重新提问，分析结论只对应当前条件。
        </span>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="高频快捷问题">
        {QUICK_QUESTIONS.map((item) => (
          <button
            key={item.label}
            type="button"
            disabled={loading}
            onClick={() => void runInsight(item.label, item.intent)}
            className="btn-secondary max-w-full rounded-xl px-3 py-2 text-left text-xs font-semibold disabled:opacity-50"
          >
            {item.label}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted"
            aria-hidden="true"
          />
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="直接输入中文问题，例如：哪类新师近期更需要带教支持？"
            aria-label="输入想了解的问题"
            className="input-refined w-full py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="btn-primary-glow rounded-xl px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "分析中…" : "分析"}
        </button>
      </form>

      {emptyHint && (
        <p role="status" className="surface-warm-soft rounded-xl border p-3 text-xs font-semibold">
          {emptyHint}
        </p>
      )}
      {error && (
        <div
          role="alert"
          className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold"
        >
          {error}
        </div>
      )}

      {loading && (
        <p role="status" className="surface-subtle rounded-xl border p-3 text-xs text-secondary">
          正在汇总当前范围的分析内容，请稍候…
        </p>
      )}

      {result && !loading && (
        <div className="space-y-3">
          <div className="surface-subtle rounded-xl border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-(--page-text)">
                {result.title || "分析结论"}
              </h3>
              {lastPrompt && (
                <span className="max-w-full break-words text-[11px] text-muted">
                  本次问题：{lastPrompt}
                </span>
              )}
            </div>
            {result.summary && (
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-(--page-text)">
                {result.summary}
              </p>
            )}
          </div>

          {insufficientSample && (
            <p
              role="status"
              className="surface-subtle rounded-xl border p-3 text-xs leading-relaxed text-secondary"
            >
              当前分组与对照各满 5 人时才展示比率对比，保护个人隐私
            </p>
          )}

          {metricEntries.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {metricEntries.map(([key, value]) => {
                const meta = METRIC_META[key];
                const display =
                  value == null
                    ? "—"
                    : typeof value === "number"
                      ? `${value}${meta.unit ?? ""}`
                      : String(value);
                return (
                  <div key={key} className="surface-subtle rounded-xl border p-2.5">
                    <div className="text-[11px] font-semibold leading-snug text-secondary">
                      {meta.label}
                    </div>
                    <div className="mt-1 text-base font-extrabold tabular-nums text-(--page-text)">
                      {display}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {result.highlights && result.highlights.length > 0 && (
              <div className="surface-brand-soft min-w-0 rounded-xl border p-3">
                <h3 className="text-sm font-bold">发现亮点</h3>
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-secondary">
                  {result.highlights.map((item, idx) => (
                    <li key={idx} className="flex min-w-0 gap-1.5">
                      <span aria-hidden="true" className="text-brand">
                        •
                      </span>
                      <span className="min-w-0 break-words">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {result.suggestions && result.suggestions.length > 0 && (
              <div className="surface-warm-soft min-w-0 rounded-xl border p-3">
                <h3 className="text-sm font-bold">可执行建议</h3>
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-secondary">
                  {result.suggestions.map((item, idx) => (
                    <li key={idx} className="flex min-w-0 gap-1.5">
                      <span aria-hidden="true" className="text-(--warm-text)">
                        •
                      </span>
                      <span className="min-w-0 break-words">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {result.scopeNote && (
            <p className="text-[11px] leading-relaxed text-muted">{result.scopeNote}</p>
          )}
        </div>
      )}
    </BentoCard>
  );
}

export default AiGrowthAssistantPanel;
