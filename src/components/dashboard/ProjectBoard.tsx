import { practiceTitle } from "@/lib/practice";
import { displayStageLabel } from "@/lib/ui-copy";
import { BentoCard, EmptyState, InfoTip, SegmentedTabs, SelectField } from "@/components/ui/Primitives";
import { CohortBadge, ProjectBadge } from "@/components/ui/ScopeBadges";
import { useProjectScope } from "@/components/ProjectScopeContext";
import { DevelopmentBoard } from "./DevelopmentBoard";
import Link from "next/link";
import { useBoardFilter } from "./useBoardFilter";
import { useVisit } from "./ListVisit";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, BookOpenCheck, ClipboardCheck, ChevronLeft, ChevronRight, Search, UsersRound } from "lucide-react";
import { followUpPage, buildQueue, practiceHref, matchesQueueFilter, PRIMARY_QUEUE_GROUPS, queueLabels, type QueueKey } from "@/lib/workbench";
import { meanConversion } from "@/lib/analytics-engine";
import type { DashboardTeacher } from "@/lib/workbench";

const pillClass = "cursor-pointer rounded-full border border-(--border-subtle) px-3 py-1.5 text-xs font-medium text-secondary hover:border-(--brand-color) aria-pressed:border-(--brand-color) aria-pressed:bg-(--brand-color) aria-pressed:text-white";
const modes = ["跟进清单", "培养成效"] as const;

type Props = Parameters<typeof buildQueue>[1] & {
  teachers: DashboardTeacher[];
  examCount: number | null;
  transferCount?: number;
  analytics: boolean;
};

export function ProjectBoard({ teachers, examCount, transferCount = 0, analytics, ...options }: Props) {
  const [mode,setMode] = useBoardFilter("projectView",modes,"跟进清单");
  const [filter, setFilter] = useBoardFilter("queue",
    [...PRIMARY_QUEUE_GROUPS.map(g => g.key), ...(Object.keys(queueLabels) as QueueKey[])], "all");
  const { selectedProject, setSelectedProject } = useProjectScope();
  const project =
    selectedProject !== "全部" && options.projects.includes(selectedProject)
      ? selectedProject
      : "";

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
  const scope = JSON.stringify([project, campus, q, filter]);
  const [position, setPosition] = useState(() => ({
    scope: visit?.filters.queueScope ?? scope, page: Number(visit?.filters.queuePage || 1),
  }));
  const { items, page, totalPages, offset } = followUpPage(list, scope, position);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (scope !== position.scope || page !== position.page) setPosition({scope,page});
    if (visit) {
      visit.filters.queueScope = scope;
      visit.filters.queuePage = String(page);
    }
  }, [scope, position, page, visit]);
  const goTo = (next: number) => {
    setPosition({scope,page:next});
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({block:"start"});
  };
  const cards = [
    { label: "待我处理", key: "mine", icon: ClipboardCheck },
    { label: "需协助", key: "assist", icon: UsersRound },
    { label: "带教待跟进", key: "overdue", icon: BookOpenCheck },
  ] as const;

  const groups = PRIMARY_QUEUE_GROUPS.filter(g => g.key !== "mine");
  const details = (Object.keys(queueLabels) as QueueKey[]).filter(k =>
    !PRIMARY_QUEUE_GROUPS.some(g => g.key === k) && !cards.some(c => c.key === k));
  return (
    <div className="space-y-3 tabular-nums sm:space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">项目新师管理</h1>
          <p className="mt-1.5 text-sm leading-6 text-secondary">点「需协助」查看谁需要帮忙，点「待我处理」看由你负责的事项。</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-secondary">
            {options.today}
            {project ? (
              <ProjectBadge project={project} size="xs" />
            ) : options.projects.length === 1 ? (
              <ProjectBadge project={options.projects[0]} size="xs" />
            ) : null}
            {!options.projects.length && "暂无负责项目"}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-semibold">
          {examCount != null && <Link className="btn-secondary" href="/final-exam">终试考核 · {examCount} 人待定</Link>}
          <Link
            className={
              options.approve && transferCount > 0
                ? "btn-primary-glow flex items-center gap-2 rounded-xl px-4 py-2.5"
                : "btn-secondary flex items-center gap-2 rounded-xl px-4 py-2.5"
            }
            href={options.approve ? "/admissions?queue=transfer" : "/admissions"}
          >
            {options.approve
              ? transferCount > 0
                ? `跨项目接收 · ${transferCount} 人待确认`
                : "跨项目接收"
              : "查看录用进度"}
            <ArrowUpRight size={15} />
          </Link>
        </div>
      </header>

      {(analytics || campusSelector) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {analytics && <SegmentedTabs ariaLabel="项目视图" value={mode} onChange={setMode}
            options={modes.map(value => ({ value, label: value }))} />}
          {campusSelector}
        </div>
      )}
      {analytics && mode === "培养成效" ? <DevelopmentBoard project={project} pool={pool} today={options.today}/> : <>
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {cards.map(({label, key, icon: Icon}) => (
          <BentoCard key={key} interactive tone={filter === key ? "brand" : "default"} padding="none">
            <button aria-pressed={filter === key} onClick={() => setFilter(filter === key ? "all" : key)}
              className="group h-full w-full cursor-pointer rounded-2xl p-3 text-left aria-pressed:ring-2 aria-pressed:ring-(--brand-color) sm:flex sm:items-center sm:justify-between sm:px-5 sm:py-4">
              <span className="flex items-center justify-between text-xs font-semibold text-secondary sm:text-sm">
                <Icon size={18} className="mr-2 hidden text-brand sm:block"/>{label}
              </span>
              <span className="mt-1 block text-2xl sm:mt-0 font-bold text-(--page-text) group-aria-pressed:text-(--brand-text)">
                {count(key)}<span className="ml-1 text-xs font-normal text-muted">人</span>
              </span>
            </button>
          </BentoCard>
        ))}
      </div>
      <BentoCard as="section" padding="none" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-1">
            <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 font-bold">新师跟进清单 <span className="ml-1 text-sm font-medium text-muted">{list.length} 人</span></h2>
            <span className="text-xs text-secondary">仅内部可见，新师不可见</span>
            <InfoTip label="查看新师跟进说明" content={<>
              <p>每位新师只列一次，可能有多件事需要跟进。已离职新师尚未完成的协助单独列出，不计入当前人数和待办。</p>
              <p>「需协助」包括带教协助和新师在班级交接中提出的求助。同一人多个班分别回访，处理后再核对其他班。</p>
              <p>带教提醒只看导师记录。尚未首次带教，或前四周超过 {options.early} 天、之后超过 {options.late} 天没有跟进时，会在这里提醒。</p>
            </>} />
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
            <label className="flex w-full items-center gap-2 rounded-lg border border-(--border-subtle) bg-(--surface-card) px-3 py-2 focus-within:border-(--brand-color) focus-within:ring-2 focus-within:ring-(--brand-color)/25">
              <Search size={15} className="text-muted"/>
              <input type="search" aria-label="搜索新师或导师" placeholder="搜索新师或导师" className="w-full min-w-0 text-base outline-none sm:w-40 sm:text-sm"
                value={search} onChange={e => setSearch(e.target.value)}/>
            </label>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 px-4 pb-4 sm:px-6">
          {groups.map(g => (
            <button key={g.key} onClick={() => setFilter(g.key)} aria-pressed={filter === g.key}
              className={pillClass}>
              {g.label} <span className="ml-0.5 opacity-80">{countFilter(g.key)}</span>
            </button>
          ))}
          <SelectField aria-label="按具体事项细分" wrapperClassName="max-w-full"
            value={details.find(k => k === filter) ?? ""} className="!w-auto max-w-full !py-1.5 !text-xs"
            onChange={e => setFilter(e.target.value || "all")}>
            <option value="">更多事项</option>
            {details.map(key => <option key={key} value={key}>{queueLabels[key]} · {count(key)} 人</option>)}
          </SelectField>
        </div>
        <div className="hidden grid-cols-[1.1fr_1fr_1fr_1.45fr_1fr] gap-4 border-y border-(--border-subtle) bg-(--surface-subtle) px-6 py-3 text-xs font-semibold text-secondary lg:grid">
          <span>新师 / 项目</span><span>当前阶段</span><span>导师 / 最近带教</span><span>跟进重点</span><span className="text-right">下一步</span>
        </div>
        <div aria-live="polite" className="divide-y divide-(--border-subtle)">
          {items.map(({teacher: t, actions, date, tenure, note, practice, keys, project: team}) => (
            <article key={t.id} className="grid grid-cols-2 items-center gap-2 [overflow-wrap:anywhere] px-4 py-4 text-sm hover:bg-(--surface-hover) lg:grid-cols-[1.1fr_1fr_1fr_1.45fr_1fr] lg:gap-4 lg:px-6">
              <div><Link className="font-bold hover:text-(--brand-text) hover:underline" href={`/teachers/${t.id}`}>{t.name}</Link>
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
                {practice.some(p => p.helpRequested) && <p className="font-semibold text-brand">
                  有 {practice.filter(p => p.helpRequested).length} 个班提出接班求助，请查看对应交接单
                </p>}
                {note && <p className="line-clamp-2">{note}</p>}
                {!keys.has("departed") && t.growthSummary && <p className="line-clamp-1 text-brand">
                  {t.growthSummary.open ? `进行中 ${t.growthSummary.open} · 最近验证日 ${t.growthSummary.nextDate}` :
                    t.growthSummary.completed ? `已达成 ${t.growthSummary.completed} 项` : "暂无培养目标"}
                </p>}
              </div>
              <div className="col-span-2 flex flex-wrap items-center gap-1.5 lg:col-span-1 lg:justify-end">
                {actions.filter(a => a.key !== "support" && a.key !== "recheck").sort((a,b) => Number(b.mine) - Number(a.mine)).map(a => <Link key={a.key} href={a.href}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ${a.mine ? "bg-(--brand-soft) text-brand" : "bg-(--surface-subtle) text-secondary hover:text-(--brand-text)"}`}>{a.label}</Link>)}
                {practice.map(p => {
                  const mine = p.owner === "项目" && options.managePractice;
                  return <Link key={p.handoffId ?? p.course} href={practiceHref(t.id, p.course, p.handoffId)}
                    className={`w-full rounded-xl border px-3 py-2 text-xs leading-5 ${mine ? "surface-brand-soft text-brand" : "surface-subtle text-secondary"}`}>
                    <span className="block font-semibold">{practiceTitle(p)} →</span>
                    {mine ? "我来处理" : p.owner === "导师" ? t.mentorName || "待配导师" : "项目主管"}
                    {p.dueDate && ` · ${p.dueDate}`}{p.due && (p.dueDate === options.today ? "（今天）" : "（已到期）")}
                  </Link>;
                })}
                {!actions.length && <Link className="text-xs font-semibold text-brand hover:underline" href={`/teachers/${t.id}?tab=mentor`}>查看带教</Link>}
              </div>
            </article>
          ))}
          {!list.length && (q || project || campus || filter !== "all" ?
            <EmptyState illustration="garden" title="当前条件下没有新师" action={
              <button className="btn-secondary text-xs font-semibold" onClick={() => {
                setFilter("all"); setSearch(""); setSelectedProject("全部"); setCampus("");
              }}>清除筛选</button>
            } /> :
            <EmptyState illustration="caught-up" title="当前项目暂无需要跟进或接收的新师" />
          )}
        </div>
        {totalPages > 1 && <nav aria-label="新师跟进清单分页"
          className="flex flex-wrap items-center justify-between gap-2 border-t border-(--border-subtle) p-4 text-xs sm:px-6">
          <span role="status" className="text-secondary">第 {offset+1}–{offset+items.length} 人，共 {list.length} 人</span>
          <div className="flex items-center gap-2">
            <button className="btn-secondary size-10" disabled={page === 1} aria-label="上一页" onClick={() => goTo(page-1)}><ChevronLeft size={16}/></button>
            <SelectField value={page} aria-label="跳至页码" className="!text-xs" onChange={event => goTo(Number(event.target.value))}>
              {Array.from({ length: totalPages }, (_,i) => <option key={i} value={i+1}>{i+1} / {totalPages}</option>)}
            </SelectField>
            <button className="btn-secondary size-10" disabled={page === totalPages} aria-label="下一页" onClick={() => goTo(page+1)}><ChevronRight size={16}/></button>
          </div>
        </nav>}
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
