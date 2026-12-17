"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { BentoCard, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import { appendSupportSupplement, hasTeacherReply, supportTicketTaskState } from "@/lib/support-ticket";

export type TeacherSupportItem = {
  id: string; category: string; content: string; status: string;
  hideFromMentor: boolean; isAnonymous?: boolean; replyToTeacher: string;
  createdAt: string; updatedAt: string; resolvedAt: string | null;
};
type Detail = { id: string; loading: boolean; ticket?: TeacherSupportItem; error?: string };
type Feedback = { message: string; type: "error" | "success"; review?: boolean };

const SUPPLEMENT_MAX = 300;
const statusLabel = {
  needs_reply: { label: "等支持团队回复", tone: "neutral" },
  answered: { label: "已收到回复 · 可补充", tone: "warm" },
  closed: { label: "已结案", tone: "success" },
} as const;

const timeLabel = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("zh-CN", {
    month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Shanghai",
  }).format(date);
};

export function TeacherSupportHistory({
  records, listStatus, requestedId, onSelect, onRefresh,
}: {
  records: TeacherSupportItem[];
  listStatus: "loading" | "ready" | "error";
  requestedId: string;
  onSelect: (id?: string) => void;
  onRefresh: () => void;
}) {
  const [detail, setDetail] = useState<Detail>({ id: "", loading: false });
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
  const [sending, setSending] = useState("");
  const active = useRef(requestedId);
  active.current = requestedId;
  const request = useRef(0);
  const pending = useRef("");
  const uncertain = useRef<Record<string, { previousVersion: string; expectedThread: string }>>({});
  const region = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const lastFocused = useRef("");
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const read = useCallback(async (id: string, recheck = false) => {
    if (!id || pending.current) return;
    const sequence = ++request.current;
    const current = () => sequence === request.current && id === active.current;
    setDetail(old => ({ id, loading: true, ticket: old.id === id ? old.ticket : undefined }));
    try {
      const response = await fetch("/api/support-tickets?" + new URLSearchParams({ mine: "1", id }), {
        cache: "no-store", signal: AbortSignal.timeout(12000),
      });
      if (!current()) return;
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        setDetail({ id, loading: false, error: "这条求助无法打开。请从自己的求助记录中选择。" });
        return;
      }
      const data = response.ok ? await response.json() : null;
      if (!current()) return;
      if (data?.ticket?.id !== id) throw new Error("case unavailable");
      setDetail({ id, loading: false, ticket: data.ticket });
      if (recheck) {
        const attempt = uncertain.current[id];
        delete uncertain.current[id];
        const delivered = attempt && data.ticket.updatedAt !== attempt.previousVersion &&
          typeof data.ticket.content === "string" && data.ticket.content.startsWith(attempt.expectedThread);
        if (delivered) {
          setDrafts(old => ({ ...old, [id]: "" }));
          setFeedback(old => ({ ...old, [id]: { type: "success", message: "已在这条求助里找到你的补充，不用再发。" } }));
          onRefreshRef.current();
        } else {
          setFeedback(old => {
            if (!old[id]?.review) return old;
            return { ...old, [id]: { ...old[id], review: false, message: "已读取最新进展；草稿仍在。请先核对下方对话，再决定是否提交。" } };
          });
        }
      }
    } catch {
      if (current()) setDetail(old => ({
        id, loading: false, ticket: old.id === id ? old.ticket : undefined,
        error: "暂时没能更新这条求助。请重试；如果草稿还在，可以继续核对。",
      }));
    }
  }, []);

  useEffect(() => {
    if (!requestedId) { lastFocused.current = ""; return; }
    void read(requestedId);
    return () => { ++request.current; };
  }, [requestedId, read]);

  useEffect(() => {
    if (!requestedId) return;
    const onFocus = () => { if (document.visibilityState === "visible") void read(requestedId); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [requestedId, read]);

  const current = detail.id === requestedId ? detail : undefined;
  const ticket = current?.ticket;
  useEffect(() => {
    if (!requestedId || !current || current.loading || lastFocused.current === requestedId) return;
    lastFocused.current = requestedId;
    region.current?.scrollIntoView({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, [requestedId, current]);
  const note = drafts[requestedId] ?? "";
  const message = feedback[requestedId];

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticket || !note.trim() || pending.current || message?.review || current?.loading || current?.error) return;
    const { id, updatedAt } = ticket;
    if (!["待跟进", "跟进中"].includes(ticket.status)) return;
    const attempt = { previousVersion: updatedAt, expectedThread: appendSupportSupplement(ticket, note.trim()) };
    pending.current = id;
    ++request.current;
    setSending(id);
    setFeedback(old => ({ ...old, [id]: { type: "success", message: "" } }));
    try {
      const response = await fetch("/api/support-tickets/supplement", {
        method: "POST", signal: AbortSignal.timeout(12000),
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, updatedAt, note }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.ticket?.id !== id) {
        if (response.status === 409) {
          uncertain.current[id] = attempt;
          setFeedback(old => ({ ...old, [id]: {
            type: "error", review: true, message: "这条求助刚有更新。草稿已保留，请先查看最新进展，核对补充是否已经送达。",
          } }));
        } else if (response.status >= 400 && response.status < 500) {
          setFeedback(old => ({ ...old, [id]: {
            type: "error", message: "补充暂时不能发送，草稿还在。请核对内容和这条求助当前的状态。",
          } }));
        } else {
          throw new Error("receipt unavailable");
        }
        return;
      }
      setDrafts(old => ({ ...old, [id]: "" }));
      setFeedback(old => ({ ...old, [id]: { type: "success", message: "补充已发给支持团队，新回复会显示在这里。" } }));
      if (active.current === id) setDetail({ id, loading: false, ticket: data.ticket });
      onRefresh();
    } catch {
      uncertain.current[id] = attempt;
      setFeedback(old => ({ ...old, [id]: {
        type: "error", review: true, message: "还不能确认补充是否送达。草稿已保留，先查看最新进展核对，避免重复提交。",
      } }));
    } finally {
      pending.current = "";
      setSending("");
      if (active.current !== id && active.current) void read(active.current);
    }
  };

  return (
    <div ref={region} id="my-support-tickets" className="min-w-0 scroll-mt-24">
      <BentoCard as="section" ariaLabel="我的求助记录" className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 ref={heading} tabIndex={-1} className="text-sm font-bold">我的求助记录</h2>
            <p className="mt-1 text-xs text-secondary">查看支持团队的回复；情况有变化，可以在还没结案的求助里补充。</p>
          </div>
          <button type="button" className="btn-secondary text-xs" disabled={listStatus === "loading" || !!sending}
            onClick={() => { onRefresh(); if (requestedId) void read(requestedId, true); }}>刷新求助进展</button>
        </div>
        {listStatus === "loading" && records.length === 0 && <p role="status" className="text-xs text-secondary">正在加载求助记录…</p>}
        {listStatus === "error" && (
          <div className="surface-warm-soft rounded-lg border p-3 space-y-2 text-xs">
            <p role="alert">{records.length ? "未能刷新求助记录，下方显示的是上次成功加载的内容。" : "暂时无法加载求助记录，不代表没有记录。"}</p>
            <button type="button" onClick={onRefresh} className="btn-secondary">重试加载求助记录</button>
          </div>
        )}
        {!requestedId && records.length === 0 && listStatus === "ready" && (
          <EmptyState illustration="caught-up" compact title="暂无求助记录" description="需要支持时，随时可以在上方写下来。" />
        )}
        {!requestedId && records.length > 0 && (
          <ul className="divide-y divide-(--border-subtle)" aria-label="本人求助列表">
            {records.map(item => (
              <li key={item.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-xs">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong>{item.category}</strong>
                    <StatusBadge {...statusLabel[supportTicketTaskState(item)]} />
                    {item.isAnonymous && <StatusBadge tone="neutral" label="匿名提交" />}
                  </div>
                  <p className="text-secondary line-clamp-1 break-words">{item.content}</p>
                  <p className="text-secondary">{timeLabel(item.updatedAt)}</p>
                </div>
                <button type="button" className="btn-secondary" onClick={() => onSelect(item.id)}
                  aria-label={"查看" + item.category + "求助 · " + timeLabel(item.createdAt)}>查看求助</button>
              </li>
            ))}
          </ul>
        )}
        {requestedId && (
          <div className="rounded-xl border border-(--border-subtle) p-3 space-y-3">
            <button type="button" className="btn-secondary text-xs" disabled={!!sending} onClick={() => onSelect()}>返回求助列表</button>
            {(!current || current.loading) && <p role="status" className="text-xs text-secondary">正在查看这条求助…</p>}
            {current?.error && <div className="surface-warm-soft rounded-lg border p-2 text-xs">
              <p role="alert">{current.error}</p>
              <button type="button" className="btn-secondary mt-2" onClick={() => void read(requestedId, true)}>重新查看这条求助</button>
            </div>}
            {ticket && (
              <div className="space-y-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-bold">{ticket.category}</h3>
                  <StatusBadge {...statusLabel[supportTicketTaskState(ticket)]} />
                  {ticket.isAnonymous ? <StatusBadge tone="neutral" label="匿名提交" /> :
                    ticket.hideFromMentor ? <StatusBadge tone="neutral" label="对导师和项目主管保密" /> : null}
                  <time className="text-xs text-secondary" dateTime={ticket.updatedAt}>{timeLabel(ticket.updatedAt)}</time>
                </div>
                <div className="surface-subtle rounded-lg border p-2">
                  <p className="font-semibold text-xs">我的求助与此前对话</p>
                  <p className="whitespace-pre-wrap break-words mt-1">{ticket.content}</p>
                </div>
                {hasTeacherReply(ticket.replyToTeacher) && (
                  <div className="surface-growth-soft rounded-lg border p-2">
                    <p className="font-semibold text-xs">支持团队本次回复</p>
                    <p className="whitespace-pre-wrap break-words mt-1">{ticket.replyToTeacher}</p>
                  </div>
                )}
                {message?.message && <p role={message.type === "error" ? "alert" : "status"} className={message.type === "error"
                  ? "surface-warm-soft rounded-lg border p-2 text-xs" : "surface-growth-soft rounded-lg border p-2 text-xs"}>{message.message}</p>}
                {message?.review && (
                  <button type="button" className="btn-secondary text-xs" disabled={current?.loading}
                    onClick={() => void read(ticket.id, true)}>先查看最新进展</button>
                )}
                {["待跟进", "跟进中"].includes(ticket.status) ? (
                  <form onSubmit={send} className="space-y-2">
                    <label htmlFor="support-supplement" className="block text-xs font-semibold">补充情况</label>
                    <p id="support-supplement-hint" className="text-xs text-secondary">只发给支持团队，不改变原来的匿名或分享设置，最多 {SUPPLEMENT_MAX} 字。</p>
                    <textarea id="support-supplement" aria-describedby="support-supplement-hint" rows={3} maxLength={SUPPLEMENT_MAX}
                      className="input-refined w-full px-3 py-2 text-sm" value={note} disabled={!!sending || !!message?.review}
                      onChange={e => { const value = e.target.value; setDrafts(old => ({ ...old, [ticket.id]: value })); }} />
                    <button type="submit" className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold"
                      disabled={!note.trim() || !!sending || !!message?.review || current?.loading || !!current?.error}>
                      {sending === ticket.id ? "正在发送补充…" : "把补充发给支持团队"}
                    </button>
                  </form>
                ) : (
                  <p className="text-xs text-secondary">这条求助不能直接补充。若收到这条求助的回访，可以在回访里继续；也可在本页发起新求助。</p>
                )}
              </div>
            )}
          </div>
        )}
      </BentoCard>
    </div>
  );
}

