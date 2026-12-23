"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { BentoCard, EmptyState, SelectField, StatusBadge } from "@/components/ui/Primitives";
import { ModalPortal } from "@/components/ui/MotionPrimitives";
import {
  FilterToolbar,
  StandardListPage,
} from "@/components/ui/StandardListPage";
import { hasTeacherReply, isAnsweredClosure, repeatsPriorReply, supportTicketTaskState } from "@/lib/support-ticket";
import { displayStageLabel } from "@/lib/ui-copy";

type Ticket = {
  id: string; category: string; content: string; status: string;
  isAnonymous: boolean; teacher?: { name?: string; project?: string; stage?: string };
  handlerNote: string; replyToTeacher: string; createdAt: string; updatedAt: string;
};
type Draft = Pick<Ticket, "status" | "handlerNote" | "replyToTeacher">;
const fields = [
  ["status", "跟进状态（新师可见）"],
  ["handlerNote", "内部跟进记录（仅内部可见，新师不可见）"],
  ["replyToTeacher", "给新师的回复（新师可见）"],
] as const;
const groups = [
  ["needs_reply", "待处理"],
  ["answered", "已回复"],
  ["closed", "已结案"],
] as const;
const PAGE_SIZE = 15;
const quickFilters = [
  ["all", "全部"],
  ["needs_reply", "待处理"],
  ["answered", "已回复"],
  ["closed", "已结案"],
] as const;
type QuickFilter = (typeof quickFilters)[number][0];
const draftOf = (t: Ticket): Draft => ({ status: t.status, handlerNote: t.handlerNote, replyToTeacher: t.replyToTeacher });
const teacher = (t: Ticket) => t.isAnonymous ? "匿名新教师" : t.teacher?.name || "新教师";
const cannotOpen = "暂时无法打开这条求助。请返回处理台，查看你能处理的记录。";

const beijingTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function TicketTimes({ ticket }: { ticket: Ticket }) {
  const first = Date.parse(ticket.createdAt);
  const changed = Date.parse(ticket.updatedAt);
  if (!Number.isFinite(first)) return null;
  return <p className="mt-1 text-xs text-muted">
    首次求助 <time dateTime={ticket.createdAt}>{beijingTime.format(first)}</time>
    {changed > first && <> · 最近更新 <time dateTime={ticket.updatedAt}>{beijingTime.format(changed)}</time></>}（北京时间）
  </p>;
}

function SupportDesk() {
  const { user, can, loading } = useAuth();
  const router = useRouter();
  const allowed = !!user && can("handle_support_tickets");
  const exact = useSearchParams().get("ticket");
  const [list, setList] = useState<Ticket[]>([]);
  const [listState, setListState] = useState<"loading" | "ready" | "error">("loading");
  const [active, setActive] = useState<Ticket | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [latest, setLatest] = useState<Ticket | null>(null);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [openState, setOpenState] = useState<"loading" | "error" | null>(null);
  const [feedback, setFeedback] = useState("");
  const [success, setSuccess] = useState("");
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<QuickFilter>("all");
  const [closedExpanded, setClosedExpanded] = useState(false);
  const [pages, setPages] = useState<Record<string, number>>({});
  const saveLock = useRef(false);
  const listRequest = useRef<AbortController | null>(null);
  const detailRequest = useRef<AbortController | null>(null);

  const refreshList = useCallback(async () => {
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    setListState("loading");
    try {
      const response = await fetch("/api/support-tickets", { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!Array.isArray(data.tickets)) throw new Error();
      if (!controller.signal.aborted) { setList(data.tickets); setListState("ready"); }
    } catch {
      if (!controller.signal.aborted) { setList([]); setListState("error"); }
    }
  }, []);

  const openCase = useCallback(async (id: string) => {
    if (saveLock.current) return;
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setOpenState("loading");
    setActive(null);
    setDraft(null);
    setReview(false);
    setLatest(null);
    setFeedback("");
    setSuccess("");
    try {
      const response = await fetch("/api/support-tickets?" + new URLSearchParams({ id }), { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
      if (!response.ok) throw new Error();
      const { ticket } = await response.json();
      if (ticket?.id !== id) throw new Error();
      if (!controller.signal.aborted) { setActive(ticket); setDraft(draftOf(ticket)); setOpenState(null); }
    } catch {
      if (!controller.signal.aborted) setOpenState("error");
    }
  }, []);

  useEffect(() => {
    if (!allowed) return;
    void refreshList();
    return () => listRequest.current?.abort();
  }, [allowed, refreshList]);
  useEffect(() => {
    if (allowed && exact !== null) void openCase(exact);
    return () => detailRequest.current?.abort();
  }, [allowed, exact, openCase]);
  useEffect(() => {
    setPages({});
  }, [query, categoryFilter, statusFilter]);

  const needle = query.trim().toLowerCase();
  const categories = Array.from(new Set(list.map(t => t.category).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
  // 匿名求助只按公开内容匹配，绝不检索或展示新师姓名。
  const matchesFilters = (t: Ticket) => {
    if (categoryFilter && t.category !== categoryFilter) return false;
    if (!needle) return true;
    const fields = [t.category, t.content, t.handlerNote, t.replyToTeacher];
    if (!t.isAnonymous) fields.push(t.teacher?.name || "");
    return fields.some(value => (value || "").toLowerCase().includes(needle));
  };
  const filteredList = list.filter(matchesFilters);
  const displayedList = statusFilter === "all"
    ? filteredList
    : filteredList.filter(t => supportTicketTaskState(t) === statusFilter);
  const visibleGroups = statusFilter === "all" ? groups : groups.filter(([key]) => key === statusFilter);
  const resetFilters = () => {
    setQuery("");
    setCategoryFilter("");
    setStatusFilter("all");
  };

  const closing = draft?.status === "已解决";
  const text = draft?.replyToTeacher || "";
  const newReply = hasTeacherReply(text) && text.trim() !== active?.replyToTeacher.trim();
  const reopening = !!active && isAnsweredClosure(active) && !closing;
  const problem = closing && !hasTeacherReply(text)
    ? "请先写下本轮给新师的回复。只有内部记录时，可保存为「跟进中」。"
    : active && !hasTeacherReply(text) && hasTeacherReply(active.replyToTeacher) && !reopening
      ? "已有回复不能清空。可以保留原回复，或写下新的回复。"
      : active && newReply && repeatsPriorReply(active.content, text)
        ? "请针对这次求助写一条新回复，不能沿用上次答复。" : "";

  const inspectLatest = async () => {
    if (!active || checking || saveLock.current) return;
    setChecking(true);
    setLatest(null);
    try {
      const response = await fetch("/api/support-tickets?" + new URLSearchParams({ id: active.id }), { cache: "no-store", signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error();
      const { ticket } = await response.json();
      if (ticket?.id !== active.id) throw new Error();
      setLatest(ticket);
    } catch { setFeedback("暂未能加载最新记录。草稿仍在，请稍后再核对。"); }
    finally { setChecking(false); }
  };

  const useLatest = () => {
    if (!latest || !active || !draft) return;
    const next = draftOf(latest);
    // Adapt unchanged fields only. All edits, including overlapping edits, remain
    // visible and are saved only if the handler explicitly submits again.
    for (const [field] of fields) if (draft[field] !== active[field]) next[field] = draft[field];
    setActive(latest);
    setDraft(next);
    setReview(false);
    setLatest(null);
    setFeedback("已切换到最新记录，你填写的内容仍保留。请核对后再保存。");
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!active || !draft || review || problem || saveLock.current) return;
    saveLock.current = true;
    setBusy(true);
    setFeedback("");
    const effectiveStatus = newReply && draft.status === "待跟进" ? "跟进中" : draft.status;
    const payloadDraft = effectiveStatus === draft.status ? draft : { ...draft, status: effectiveStatus };
    try {
      const response = await fetch("/api/support-tickets", {
        method: "PATCH", signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: active.id, updatedAt: active.updatedAt, ...payloadDraft }),
      });
      const data = await response.json().catch(() => null);
      if (response.status === 409 || response.status >= 500 || (response.ok && !data?.ticket)) {
        setReview(true);
        setLatest(null);
        setFeedback(response.status === 409
          ? "这条求助已有新进展。你的草稿还在，请核对最新记录后再保存。"
          : "暂时无法确认是否保存。你的草稿还在，请先打开最新记录核对。");
        void refreshList();
      } else if (!response.ok) {
        setFeedback(data?.error || "没有保存，请核对填写内容后重试。");
      } else {
        setSuccess(closing ? "已结案。" : newReply ? "已回复新师，状态已更新为「跟进中」。" : "跟进已保存。");
        setActive(null);
        setDraft(null);
        window.dispatchEvent(new Event("work-items-changed"));
        if (exact !== null) router.replace("/support", { scroll: false });
        void refreshList();
      }
    } catch {
      setReview(true);
      setLatest(null);
      setFeedback("暂时无法确认是否保存。你的草稿还在，请先打开最新记录核对。");
    } finally {
      saveLock.current = false;
      setBusy(false);
    }
  };

  const close = () => {
    if (saveLock.current || checking) return;
    if (active && draft && fields.some(([key]) => draft[key] !== active[key])) {
      setFeedback("还有未保存的内容。可以继续编辑，或选择「放弃草稿」。");
      return;
    }
    setActive(null);
    setDraft(null);
    if (exact !== null) router.replace("/support", { scroll: false });
  };

  const statusOptionLabel = (value: QuickFilter) =>
    value === "all" ? "全部" : value === "needs_reply" ? "待处理" : value === "answered" ? "已回复" : "已结案";

  return (
    <StandardListPage
      bare
      className="mx-auto max-w-5xl"
      header={{
        title: "求助处理台",
        count: allowed ? filteredList.length : undefined,
        actions: allowed ? (
          <button
            type="button"
            className="btn-secondary inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold"
            onClick={refreshList}
            disabled={listState === "loading"}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            刷新
          </button>
        ) : undefined,
      }}
      toolbar={allowed && listState === "ready" && list.length > 0 ? (
        <FilterToolbar
          onReset={resetFilters}
          resetActive={query.trim() !== "" || categoryFilter !== "" || statusFilter !== "all"}
        >
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            aria-label="搜索求助内容、类别或新师姓名"
            placeholder="内容 / 类别 / 新师姓名"
            className="input-refined h-8 w-full min-w-[180px] !py-0 text-xs sm:max-w-xs"
          />
          <select
            aria-label="按处理状态筛选求助"
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as QuickFilter)}
            className="select-refined h-8 !w-auto !px-2.5 !py-0 text-xs font-medium"
          >
            {quickFilters.map(([value]) => {
              const count = value === "all"
                ? filteredList.length
                : filteredList.filter(t => supportTicketTaskState(t) === value).length;
              return (
                <option key={value} value={value}>
                  {statusOptionLabel(value)} {count}
                </option>
              );
            })}
          </select>
          <select
            aria-label="按类别筛选求助"
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
            className="select-refined h-8 !w-auto max-w-[10rem] !px-2.5 !py-0 text-xs font-medium"
          >
            <option value="">全部类别</option>
            {categories.map(category => <option key={category} value={category}>{category}</option>)}
          </select>
        </FilterToolbar>
      ) : undefined}
      alerts={
        allowed ? (
          <>
            {exact !== null && <Link href="/support" className="text-brand underline text-xs">返回全部求助</Link>}
            {openState === "loading" && <p role="status">正在打开这条求助…</p>}
            {openState === "error" && <p role="alert" className="surface-danger-soft rounded-lg p-3">{cannotOpen}</p>}
            {success && <p role="status" className="surface-growth-soft rounded-lg p-3">{success}</p>}
          </>
        ) : undefined
      }
    >
      {loading ? <p role="status">正在打开求助处理台…</p> : !allowed ? <BentoCard><p role="status">{cannotOpen}</p><Link className="text-brand underline" href="/">返回首页</Link></BentoCard> : <>
        {listState === "loading" ? <p role="status">正在加载求助记录…</p> : listState === "error" ? (
          <BentoCard><p role="alert">暂未能加载求助记录。</p><button type="button" className="btn-secondary mt-2" onClick={refreshList}>重试</button></BentoCard>
        ) : <>
          {displayedList.length === 0 ? (
            <BentoCard as="section" ariaLabel="没有匹配的求助">
              <EmptyState
                illustration="compass"
                title="暂无求助"
                action={list.length > 0
                  ? <button type="button" className="btn-secondary" onClick={resetFilters}>重置筛选</button>
                  : undefined}
              />
            </BentoCard>
          ) : visibleGroups.map(([key, label]) => {
            const items = filteredList.filter(t => supportTicketTaskState(t) === key);
            const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
            const page = Math.min(pages[key] ?? 1, totalPages);
            const start = (page - 1) * PAGE_SIZE;
            const shown = items.slice(start, start + PAGE_SIZE);
            const collapsible = key === "closed";
            const autoExpanded = needle !== "" || categoryFilter !== "" || statusFilter === "closed";
            const expanded = !collapsible || closedExpanded || autoExpanded;
            return <BentoCard key={key} as="section" ariaLabel={label} padding="sm" className="space-y-2">
              <h2 className="flex flex-wrap items-center gap-2 text-sm font-bold">{label}<StatusBadge tone="neutral" label={String(items.length)} /></h2>
              {items.length === 0 ? <p className="text-xs text-muted">暂无记录。</p> : <>
                {collapsible && !expanded ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className="btn-secondary h-8 px-3 text-xs" onClick={() => setClosedExpanded(true)}>
                      展开（{items.length} 条）
                    </button>
                  </div>
                ) : <>
                  <ul className="space-y-1.5">{shown.map(t =>
                    <li key={t.id} className="surface-subtle rounded-xl border border-(--border-subtle) p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <p className="break-words text-sm font-semibold">{teacher(t)} · {t.category}</p>
                          <StatusBadge
                            tone={t.status === "已解决" ? "success" : t.status === "跟进中" ? "warm" : "neutral"}
                            label={t.status || "待跟进"}
                          />
                          <StatusBadge tone="neutral" label="保密" />
                          {t.isAnonymous && <StatusBadge tone="neutral" label="匿名" />}
                          {t.handlerNote?.trim() && <StatusBadge tone="brand" label="内部记录" />}
                          {!t.isAnonymous && (t.teacher?.project || t.teacher?.stage) && (
                            <span className="text-xs text-muted">
                              {[t.teacher?.project, t.teacher?.stage ? displayStageLabel(t.teacher.stage, "staff") : ""].filter(Boolean).join(" · ")}
                            </span>
                          )}
                        </div>
                        <button type="button" className="btn-secondary h-8 px-3 text-xs" onClick={() => openCase(t.id)}>打开</button>
                      </div>
                      <TicketTimes ticket={t} />
                      <p className="mt-1.5 line-clamp-2 break-words text-sm text-secondary">{t.content}</p>
                    </li>
                  )}</ul>
                  {totalPages > 1 && <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-secondary">
                    <span className="tabular-nums">共 {items.length} 条 · 第 {page} / {totalPages} 页（每页 {PAGE_SIZE} 条）</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        className="btn-secondary px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={page <= 1}
                        onClick={() => setPages(prev => ({ ...prev, [key]: page - 1 }))}
                      >
                        上一页
                      </button>
                      <button
                        type="button"
                        className="btn-secondary px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={page >= totalPages}
                        onClick={() => setPages(prev => ({ ...prev, [key]: page + 1 }))}
                      >
                        下一页
                      </button>
                    </div>
                  </div>}
                  {collapsible && !autoExpanded && closedExpanded && (
                    <button type="button" className="btn-secondary mt-2 h-8 px-3 text-xs" onClick={() => setClosedExpanded(false)}>收起已结案</button>
                  )}
                </>}
              </>}
            </BentoCard>;
          })}
        </>}
      </>}
      <ModalPortal open={allowed && !!active && !!draft} onClose={close}>
        {active && draft && <form onSubmit={save} className="max-h-[78dvh] space-y-3 overflow-y-auto pr-1">
          <h2 className="text-lg font-bold">处理求助：{teacher(active)}（{active.category}）</h2>
          <TicketTimes ticket={active} />
          {active.isAnonymous && <StatusBadge tone="neutral" label="匿名保护" />}
          <div className="surface-subtle rounded-xl p-3 text-sm">
            <strong>求助与跟进记录（新师可见）</strong>
            <p className="mt-1 whitespace-pre-wrap break-words">{active.content}</p>
            {review && latest && latest.content !== active.content && <div className="mt-2">
              <strong>最新求助与对话</strong><p className="whitespace-pre-wrap break-words">{latest.content}</p>
            </div>}
          </div>
          <SelectField label={fields[0][1]} value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value })} disabled={busy}>
            <option value="待跟进">待跟进</option><option value="跟进中">跟进中</option><option value="已解决">已解决（需回复新师）</option>
          </SelectField>
          {fields.slice(1).map(([key, label]) => <label key={key} className={key === "handlerNote" ? "surface-subtle block rounded-xl p-3" : "surface-warm-soft block rounded-xl p-3"}>
            <span className="text-sm font-semibold">{label}</span>
            <textarea rows={2} className="input-refined mt-1 w-full px-3 py-2" value={draft[key]} disabled={busy} onChange={e => setDraft({ ...draft, [key]: e.target.value })} />
          </label>)}
          {feedback && <p role={feedback.startsWith("已切换") ? "status" : "alert"} className={feedback.startsWith("已切换") ? "surface-subtle rounded-lg p-2 text-sm" : "surface-danger-soft rounded-lg p-2 text-sm"}>{feedback}</p>}
          {review && <div className="surface-subtle space-y-2 rounded-xl p-3 text-sm">
            {!latest ? <button type="button" className="btn-secondary" disabled={checking} onClick={inspectLatest}>{checking ? "正在读取…" : "查看最新记录"}</button> : <>
              <h3 className="font-bold">最新记录与草稿对照</h3>
              {fields.map(([key, label]) => <div className="space-y-1 border-t border-(--border-subtle) py-1" key={key}>
                <strong>{label}</strong>
                <p className="whitespace-pre-wrap break-words">当前记录：{latest[key] || "（空）"}</p>
                <p className="whitespace-pre-wrap break-words">你的草稿：{draft[key] || "（空）"}</p>
                {draft[key] !== active[key] && latest[key] !== active[key] && latest[key] !== draft[key] &&
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">这一项双方都已修改。</p>
                    <button type="button" className="btn-secondary" onClick={() => setDraft({ ...draft, [key]: latest[key] })}>此项使用当前记录</button>
                  </div>}
              </div>)}
              <button type="button" className="btn-secondary" onClick={useLatest}>以最新记录为准，保留我的编辑</button>
            </>}
          </div>}
          {reopening && !newReply && <p className="text-sm text-secondary">继续跟进会保留此前公开答复；旧答复不计作本轮回复。</p>}
          {problem && <p role="status" className="surface-warm-soft rounded-lg p-2 text-sm">{problem}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={close} disabled={busy || checking}>关闭</button>
            {fields.some(([key]) => draft[key] !== active[key]) && <button type="button" className="btn-secondary" disabled={busy || checking} onClick={() => {
              setActive(null);
              setDraft(null);
              if (exact !== null) router.replace("/support", { scroll: false });
            }}>放弃草稿</button>}
            <button type="submit" className="btn-primary-glow" disabled={busy || review || !!problem}>
              {busy ? "保存中…" : closing ? newReply ? "回复并结案" : "确认结案" : newReply ? "发送回复并保存" : "保存跟进"}
            </button>
          </div>
        </form>}
      </ModalPortal>
    </StandardListPage>
  );
}

export default function SupportPage() {
  return <Suspense fallback={<p role="status">正在打开求助处理台…</p>}><SupportDesk /></Suspense>;
}
