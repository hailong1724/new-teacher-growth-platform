import { displayStageLabel } from "@/lib/ui-copy";
import { BentoCard, EmptyState, InfoTip, SegmentedTabs, SelectField } from "@/components/ui/Primitives";
import { CohortBadge, ProjectBadge, ScopeFilterBar } from "@/components/ui/ScopeBadges";
import { DevelopmentBoard } from "./DevelopmentBoard";
import Link from "next/link";
import { useBoardFilter } from "./useBoardFilter";
import { useVisit } from "./ListVisit";
import { useState } from "react";
import { ArrowUpRight, BookOpenCheck, ClipboardCheck, ChevronDown, Search, UsersRound } from "lucide-react";
import { buildQueue, practiceHref, matchesQueueFilter, PRIMARY_QUEUE_GROUPS, queueLabels, type QueueKey } from "@/lib/workbench";
import { meanConversion } from "@/lib/analytics-engine";
import type { DashboardTeacher } from "@/lib/workbench";

const pillClass = "cursor-pointer rounded-full border border-(--border-subtle) px-3 py-1.5 text-xs font-medium text-secondary hover:border-(--brand-color) aria-pressed:border-(--brand-color) aria-pressed:bg-(--brand-color) aria-pressed:text-white";
const modes = ["跟进清单", "培养成效"] as const;

type Props = Parameters<typeof buildQueue>[1] & {
  teachers: DashboardTeacher[];
  examCount: number | null;
  analytics: boolean;
};

export function ProjectBoard({ teachers, examCount, analytics, ...options }: Props) {
  const [mode,setMode] = useBoardFilter("projectView",modes,"跟进清单");
  const [filter, setFilter] = useBoardFilter("queue",
    [...PRIMARY_QUEUE_GROUPS.map(g => g.key), ...(Object.keys(queueLabels) as QueueKey[])], "all");
  const [project, setProject] = useBoardFilter("scope", ["", ...options.projects], "");
  const [detail, setDetail] = useBoardFilter("queueDetail", ["on", "off"] as const, "off");
  const showDetailKeys = detail === "on";
  const visit = useVisit();
  const [search, setText] = useState(visit?.filters.projectSearch ?? "");
  const setSearch = (next: string) => {
    if (visit) visit.filters.projectSearch = next;
    setText(next);
  };
  const rows = buildQueue(teachers, options).filter(r => !project || r.project === project);
  const projectPool = teachers.filter(t => options.projects.includes(t.project) && (!project || project === t.project));
  const campuses = Array.from(new Set(projectPool.map(t => t.targetCampus?.trim() || "").filter(Boolean))).sort();
  const [campus, setCampus] = useBoardFilter("campus", ["", ...campuses], "");
  const campusSelector = campuses.length > 0 && (
    <SelectField wrapperClassName="max-w-full" aria-label="按校区筛选" value={campus}
      onChange={e => setCampus(e.target.value)} className="!w-auto max-w-full text-xs">
      <option value="">全部校区</option>
      {campuses.map(c => <option key={c} value={c}>{c}</option>)}
    </SelectField>
  );
  const pool = projectPool.filter(t => !campus || (t.targetCampus?.trim() || "") === campus);
  const avg = meanConversion(pool);
  const q = search.trim().toLowerCase();
  const matches = rows.filter(({ teacher: t }) => (!q || [t.name, t.mentorName].some(v => v?.toLowerCase().includes(q)))
    && (!campus || (t.targetCampus?.trim() || "") === campus));
  const count = (key: QueueKey) => matches.filter(row => row.keys.has(key)).length;
  const countFilter = (value: string) => matches.filter(row => matchesQueueFilter(row.keys, value)).length;
  const list = matches.filter(row => matchesQueueFilter(row.keys, filter));
  const cards = [
    { label: "待我处理", key: "mine", icon: ClipboardCheck },
    { label: "需协助", key: "assist", icon: UsersRound },
    { label: "带教待跟进", key: "overdue", icon: BookOpenCheck },
  ] as const;

  return (
    <div className="space-y-5 tabular-nums">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">项目新师管理</h1>
          <p className="mt-1.5 text-sm leading-6 text-secondary">看看项目里每位新师走到哪一步了，需要你协助或复核的排在最前面。</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-secondary">
            {options.today}
            {options.projects.length === 1 && <ProjectBadge project={options.projects[0]} size="xs" />}
            {!options.projects.length && "暂无负责项目"}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-semibold">
          {examCount != null && <Link className="btn-secondary" href="/final-exam">终试考核 · {examCount} 人待定</Link>}
          <Link className="btn-primary-glow flex items-center gap-2 rounded-xl px-4 py-2.5" href={options.approve ? "/admissions?queue=transfer" : "/admissions"}>{options.approve ? "跨项目接收" : "查看录用进度"} <ArrowUpRight size={15}/></Link>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2">
        {analytics && <SegmentedTabs ariaLabel="项目视图" value={mode} onChange={setMode}
          options={modes.map(value => ({ value, label: value }))} />}
        {options.projects.length <= 1 && campusSelector}
      </div>
      {options.projects.length > 1 && (
        <ScopeFilterBar
          projects={options.projects}
          projectValue={project}
          onProjectChange={setProject}
          allProjectValue=""
          allProjectLabel="全部负责项目"
          extraRight={campusSelector}
          extraFiltered={Boolean(campus)}
          extraActiveBadges={
            campus ? (
              <span className="inline-flex items-center rounded-full border border-(--border-strong) bg-(--surface-card) px-2 py-0.5 text-[11px] font-semibold text-secondary">
                校区：{campus}
              </span>
            ) : null
          }
          onResetAll={() => { setProject(""); setCampus(""); }}
        />
      )}
      {analytics && mode === "培养成效" ? <DevelopmentBoard project={project} pool={pool} today={options.today}/> : <>
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
          {cards.map(({label, key, icon: Icon}) => (
          <BentoCard key={key} interactive tone={filter === key ? "brand" : "default"} padding="none">
            <button aria-pressed={filter === key} onClick={() => setFilter(filter === key ? "all" : key)}
              className="group h-full w-full cursor-pointer rounded-2xl p-3 text-left aria-pressed:ring-2 aria-pressed:ring-(--brand-color) sm:px-6 sm:py-5">
              <span className="flex items-center justify-between text-xs font-semibold text-secondary sm:text-sm">
                {label}<Icon size={18} className="hidden text-brand sm:block"/>
              </span>
              <span className="mt-2 block text-3xl font-bold text-(--page-text) group-aria-pressed:text-(--brand-text)">
                {count(key)}<span className="ml-1 text-xs font-normal text-muted">人</span>
              </span>
            </button>
          </BentoCard>
        ))}
      </div>
      <BentoCard as="section" padding="none" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6">
          <div className="flex items-center gap-1">
            <h2 className="font-bold">新师跟进清单 <span className="ml-1 text-sm font-medium text-muted">{list.length} 人</span></h2>
            <InfoTip label="查看新师跟进说明" content={<>
              <p>每位新师只列一次，可能有多件事需要跟进。已离职新师尚未完成的协助单独列出，不计入当前人数和待办。</p>
              <p>带教提醒只看导师记录。尚未首次带教，或前四周超过 {options.early} 天、之后超过 {options.late} 天没有跟进时，会在这里提醒。</p>
            </>} />
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="flex items-center gap-2 rounded-lg border border-(--border-subtle) bg-(--surface-card) px-3 py-2 focus-within:border-(--brand-color) focus-within:ring-2 focus-within:ring-(--brand-color)/25">
              <Search size={15} className="text-muted"/>
              <input type="search" aria-label="搜索新师或导师" placeholder="搜索新师或导师" className="w-36 text-xs outline-none"
                value={search} onChange={e => setSearch(e.target.value)}/>
            </label>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 px-4 pb-4 sm:px-6">
          {PRIMARY_QUEUE_GROUPS.map(g => (
            <button key={g.key} onClick={() => setFilter(g.key)} aria-pressed={filter === g.key}
              className={pillClass}>
              {g.label} <span className="ml-0.5 opacity-80">{countFilter(g.key)}</span>
            </button>
          ))}
          <button onClick={() => setDetail(showDetailKeys ? "off" : "on")} aria-expanded={showDetailKeys}
            className="group text-brand inline-flex items-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold hover:bg-(--brand-soft)">
            按具体事项细分
            <ChevronDown aria-hidden size={15} className="transition-transform group-aria-expanded:rotate-180" />
          </button>
        </div>
        {showDetailKeys && <div className="surface-subtle flex flex-wrap gap-1.5 border-t border-(--border-subtle) px-4 py-3 sm:px-6">
          {(Object.keys(queueLabels) as QueueKey[]).map(key => (
            <button key={key} onClick={() => setFilter(key)} aria-pressed={filter === key}
              className={pillClass}>
              {queueLabels[key]} <span className="ml-0.5 opacity-80">{count(key)}</span>
            </button>
          ))}
        </div>}
        <div className="hidden grid-cols-[1.1fr_1fr_1fr_1.45fr_1fr] gap-4 border-y border-(--border-subtle) bg-(--surface-subtle) px-6 py-3 text-xs font-semibold text-secondary lg:grid">
          <span>新师 / 项目</span><span>当前阶段</span><span>导师 / 最近带教</span><span>跟进重点</span><span className="text-right">下一步</span>
        </div>
        <div aria-live="polite" className="divide-y divide-(--border-subtle)">
          {list.map(({teacher: t, actions, date, tenure, note, practice, keys, project: team}) => (
            <article key={t.id} className="grid grid-cols-2 items-center gap-3 px-4 py-4 text-sm hover:bg-(--surface-hover) lg:grid-cols-[1.1fr_1fr_1fr_1.45fr_1fr] lg:gap-4 lg:px-6">
              <div><Link className="font-bold hover:underline" href={`/teachers/${t.id}`}>{t.name}</Link>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <ProjectBadge project={team} size="xs" />
                  {t.onboardDate && <CohortBadge kind="month" name={t.onboardDate.slice(0, 7)} size="xs" />}
                </div>
              </div>
              <div className="text-right lg:text-left">{displayStageLabel(t.stage, "staff")}
                <p className="mt-1 text-xs text-muted">{keys.has("departed") ? (tenure ? `离职时在职 ${tenure} 天` : "离职日期待核对") : tenure ? `入职第 ${tenure} 天` : t.stage === "岗前培训中" ? "待核实入职日期" : "尚未入职"}</p></div>
              <div className="text-xs text-secondary"><span className="lg:hidden">导师　</span>{t.mentorName || "未分配"}
                <p className="mt-1 text-muted">{date || "暂无带教记录"}</p></div>
              <div className="min-w-0 space-y-1 break-words text-xs leading-5 text-secondary">
                <p className="line-clamp-2">{note || "暂无补充说明"}</p>
                {practice.map(p => <Link key={p.course} href={practiceHref(t.id, p.course)}
                  className={`block py-1 underline underline-offset-2 ${p.due ? "font-semibold text-(--warm-text)" : "text-brand"}`}>
                  {p.course} · {p.label} · {p.owner === "导师" ? t.mentorName || "待配导师" : "项目"}
                  {p.dueDate && ` · ${p.dueDate} 复查`}{p.due && "（已到期）"}
                </Link>)}
                {!keys.has("departed") && t.growthSummary && <p className="line-clamp-1 text-brand">
                  {t.mentorId && !t.growthSummary.received && "待交接 · "}
                  {t.growthSummary.open ? `进行中 ${t.growthSummary.open} · 最近验证日 ${t.growthSummary.nextDate}` :
                    t.growthSummary.completed ? `已达成 ${t.growthSummary.completed} 项` : "暂无培养目标"}
                </p>}
              </div>
              <div className="col-span-2 flex flex-wrap items-center gap-1.5 lg:col-span-1 lg:justify-end">
                {actions.map(a => <Link key={a.key} href={a.href}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ${a.mine ? "bg-(--brand-soft) text-brand" : "bg-(--surface-subtle) text-secondary hover:text-(--brand-text)"}`}>{a.label}</Link>)}
                {!actions.length && <Link className="text-xs font-semibold text-brand hover:underline" href={`/teachers/${t.id}?tab=mentor`}>查看带教</Link>}
              </div>
            </article>
          ))}
          {!list.length && (q || project || campus || filter !== "all" ?
            <EmptyState illustration="garden" title="当前条件下没有新师" action={
              <button className="btn-secondary text-xs font-semibold" onClick={() => {
                setFilter("all"); setSearch(""); setProject(""); setCampus("");
              }}>清除筛选</button>
            } /> :
            <EmptyState illustration="caught-up" title="当前项目暂无需要跟进或接收的新师" />
          )}
        </div>
      </BentoCard>
      <div className="flex flex-wrap gap-x-6 gap-y-2 px-1 text-sm text-secondary">
        <strong>{project || "所辖项目"}概况</strong>
        <span>试用期 {pool.filter(t => t.stage === "项目试用期").length} 人</span>
        <span>独立阶段 {pool.filter(t => t.stage === "独立阶段").length} 人</span>
        <span>平均体验课转化 {avg == null ? "—" : `${avg}%`}</span>
      </div>
      </>}
    </div>
  );
}
