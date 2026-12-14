"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, LoaderCircle, Mic, Sparkles, Square } from "lucide-react";
import type { Draft } from "@/lib/growth-assistant";
import type { BriefItem, Evidence } from "@/lib/growth-brief";
import { EmptyState } from "@/components/ui/Primitives";

// 浏览器原生语音识别的最小类型声明（Chromium 系为 webkitSpeechRecognition）
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};
function getSpeechRecognition(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

const action = "btn-primary-glow inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold";
const secondary = "btn-secondary text-xs font-semibold";
function useGeneration<T>() {
  const active = useRef<AbortController | null>(null);
  const [result, setResult] = useState<T & { model: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => () => active.current?.abort(), []);
  const clear = useCallback(() => {
    active.current?.abort();
    setBusy(false);
    setError("");
    setResult(undefined);
  }, []);
  async function run(body: object) {
    clear();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    try {
      const res = await fetch("/api/growth-assistant", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body), signal: controller.signal,
      });
      const data = await res.json();
      if (controller.signal.aborted) return;
      if (res.ok) setResult(data);
      else setError(data.error || "生成失败，请重试。");
    } catch {
      if (!controller.signal.aborted) setError("连接中断，请重试。");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return { run, clear, result, error, busy };
}

function Pending({ cancel }: { cancel: () => void }) {
  return <span role="status" className="text-secondary inline-flex items-center gap-2 text-xs">
    <LoaderCircle className="animate-spin" size={14}/>正在整理，可继续查看记录
    <button type="button" className={secondary} onClick={cancel}>取消</button>
  </span>;
}

export function MentorDraft({ teacherId, course, apply }: {
  teacherId: string; course: string; apply: (draft: Draft) => void;
}) {
  const [note, setNote] = useState("");
  const { result, error, busy, run, clear } = useGeneration<{draft: Draft}>();
  // 换课型只丢弃旧课型的生成结果，保留导师手写内容。
  useEffect(() => { clear(); }, [course, clear]);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [speechHint, setSpeechHint] = useState("");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  // SSR 安全：仅在浏览器挂载后做特性检测
  useEffect(() => { setSpeechSupported(Boolean(getSpeechRecognition())); }, []);
  useEffect(() => () => { recognitionRef.current?.abort?.(); }, []);
  const stopSpeech = useCallback(() => {
    recognitionRef.current?.stop();
    setListening(false);
  }, []);
  function toggleSpeech() {
    if (listening) {
      stopSpeech();
      return;
    }
    const Ctor = getSpeechRecognition();
    if (!Ctor) return;
    setSpeechHint("");
    try {
      const rec = new Ctor();
      recognitionRef.current = rec;
      rec.lang = "zh-CN";
      rec.interimResults = false;
      rec.continuous = true;
      rec.onresult = event => {
        let text = "";
        // 只追加本次新增的识别结果，避免 continuous 模式下重复拼接
        for (let i = event.resultIndex; i < event.results.length; i++) {
          text += event.results[i]?.[0]?.transcript ?? "";
        }
        text = text.trim();
        if (!text) return;
        clear();
        setNote(prev => (prev + (prev.trim() ? "；" : "") + text).slice(0, 1200));
      };
      rec.onerror = event => {
        setListening(false);
        setSpeechHint(event.error === "not-allowed"
          ? "麦克风未授权，可继续手动输入。"
          : "语音识别暂时不可用，可继续手动输入。");
      };
      rec.onend = () => setListening(false);
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      setSpeechHint("语音识别暂时不可用，可继续手动输入。");
    }
  }
  const draft = result?.draft;
  const o = draft?.observation;
  return <details onToggle={e => { if (!e.currentTarget.open) stopSpeech(); }}
    className="surface-warm-soft disclosure-refined rounded-xl border p-3 text-xs leading-5">
    <summary className="cursor-pointer font-semibold">
      <span className="min-w-0 flex-1"><Sparkles className="mr-1 inline" size={14}/>AI 整理课堂口述 · 选填</span>
      <ChevronDown aria-hidden="true" className="disclosure-chevron size-4 shrink-0"/>
    </summary>
    <div className="mt-2 space-y-1">
      <label className="text-secondary block">随手记几句或用语音口述今天的带教感受
        <textarea className="input-refined mt-2 block w-full p-2 text-sm" rows={3} maxLength={1200}
          aria-label="课堂口述" placeholder="例如，今天共同授课，分组时我提醒她先示范再请学生复述，随后各组都开始活动了。"
          value={note} onChange={e => { clear(); setNote(e.target.value); }}/>
      </label>
      <p className="text-muted text-[11px]">仅发送以上文字用于整理草稿；语音口述由浏览器语音识别服务处理，请勿包含学生或家长个人信息。</p>
    </div>
    {speechSupported && <div className="mt-2 flex flex-wrap items-center gap-2">
      <button type="button" onClick={toggleSpeech} aria-pressed={listening}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-semibold ${
          listening ? "surface-danger-soft" : "surface-subtle text-secondary hover:border-(--brand-soft-border)"}`}>
        {listening ? <Square size={13}/> : <Mic size={13}/>}
        {listening ? "停止口述" : "语音口述（中文）"}
      </button>
      {listening && <span role="status" className="inline-flex items-center gap-1.5 font-semibold text-(--danger-text)">
        <span aria-hidden="true" className="motion-safe:animate-ping inline-block h-1.5 w-1.5 rounded-full bg-(--danger-color)"/>正在聆听，识别到的文字会自动追加…
      </span>}
    </div>}
    {speechHint && <p className="text-secondary mt-1">{speechHint}</p>}
    <div className="mt-2 flex flex-wrap items-center gap-3">
      {busy ? <Pending cancel={clear}/> : <button className={action} type="button" disabled={!note.trim()}
        onClick={() => run({ kind:"draft", teacherId, course, note })}>{draft ? "重新整理" : "生成草稿"}</button>}
      <span className="text-secondary">{course} · {note.length}/1200</span>
    </div>
    {error && <p role="alert" className="surface-danger-soft mt-2 rounded-lg border px-2 py-1">{error}</p>}
    {draft && <div className="card-surface mt-3 space-y-2 rounded-lg p-3 text-(--page-text) [overflow-wrap:anywhere]">
      <p className="font-semibold">草稿已整理好，请核对后再保存</p>
      {o && <p><strong>{o.dimension} · {o.setting} · {o.level}</strong><br/>{o.evidence}</p>}
      {draft.strengths && <p><b>亮点　</b>{draft.strengths}</p>}
      {draft.improvements && <p><b>待改进　</b>{draft.improvements}</p>}
      <p className="text-secondary">只填进空白栏目，已勾选的观察保留。评分和协助由你选择。确认保存后，反馈内容会同步给新师查看。</p>
      <div className="flex flex-wrap gap-3">
        <button className={action} type="button" onClick={() => { apply(draft); clear(); }}>填进空白栏目</button>
        <button className={secondary} type="button" onClick={clear}>暂不使用</button>
      </div>
    </div>}
  </details>;
}

type Scope = { kind: "personal"; teacherId: string } |
  { kind: "board"; project: string; role: string; month: string };
export function GrowthBrief({ scope, course, evidence, onMetric }: {
  scope: Scope; course: string; evidence: Evidence[]; onMetric?: (title: string) => void;
}) {
  const { result, error, busy, run, clear } = useGeneration<{ items: BriefItem[] }>();
  if (!evidence.length) {
    if (scope.kind !== "personal") return null;
    return <EmptyState illustration="compass" compact
      title="暂未找到可用于生成建议的带教记录"
      description="导师或主管记录能力观察与支持安排后，这里会生成下次练习重点建议。"/>;
  }
  const title = scope.kind === "personal" ? "成长小结" : "项目周会提要";
  return <section aria-label={title} className="surface-brand-soft space-y-2 rounded-xl border px-4 py-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="flex items-center gap-1.5 font-semibold"><Sparkles size={15}/>{title} · {course}</h3>
        <p className="text-secondary mt-1 text-xs leading-5">{scope.kind === "personal" ? "根据本课型的观察变化、上岗节点和支持复查，建议下次练习重点" : "仅用当前筛选范围的汇总指标"}，AI 建议供讨论，不写入档案。</p>
      </div>
      {busy ? <Pending cancel={clear}/> : <button type="button" className={action}
        onClick={() => run({ ...scope, course, facts: evidence.map(e => e.fact) })}>{result ? "重新生成" : "生成" + title}</button>}
    </div>
    {error && <p role="alert" className="surface-danger-soft rounded-lg border px-2 py-1 text-xs">{error}</p>}
    {result && <div aria-live="polite" className="space-y-2">
      {result.items.map(item => <div key={item.fact} className="card-surface rounded-lg px-3 py-2 leading-6">
        <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-semibold leading-5 text-(--growth-text)">
          {item.fact}
          {item.metric && onMetric && <button className="text-brand hover:underline" type="button" onClick={() => onMetric(item.metric!)}>查看名单 →</button>}
        </div>
        <p className="mt-1 text-(--page-text)">{item.suggestion}</p>
      </div>)}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-secondary">
        <span>根据近阶段带教与观察记录整理</span>
        <button type="button" className="text-brand hover:underline" onClick={clear}>收起</button>
      </div>
    </div>}
  </section>;
}
