"use client";

import { useEffect, useRef, useState } from "react";
import {
  ClipboardCheck,
  EyeOff,
  PlaySquare,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  AI_INTERVIEW_SCORE_FIELDS,
  DEFAULT_VIDEO_SEGMENTS,
  PRE_OFFER_CATEGORIES,
  normalizeTeacherEvalExtras,
  parseAiInterviewText,
  validateSafeVideoUrl,
  type AiInterviewEval,
  type PreOfferCheckCategory,
  type PreOfferCheckItem,
  type ScoreFieldKey,
  type TeacherEvalExtras,
  type TrialVideoReview,
  type VideoReviewSegment,
  type VideoSegmentKind,
} from "@/lib/teacher-eval-extras";
import {
  ScoreStepper,
  SegmentedTabs,
  SelectField,
  SlideDrawer,
  StatusBadge,
  TactileCheckbox,
} from "@/components/ui/Primitives";

type TabKey = "ai" | "video" | "checklist";

export type TeacherEvalExtrasDrawerProps = {
  open: boolean;
  onClose: () => void;
  teacherId: string;
  teacherName: string;
  initialExtras: TeacherEvalExtras;
  defaultPreOfferChecks?: PreOfferCheckItem[];
  canEdit: boolean;
  onSaved: (extras: TeacherEvalExtras) => void;
};

const field = "input-refined w-full px-3 py-2 text-sm";
const fieldLabel = "text-secondary mb-1 block text-xs font-semibold";
const primaryButton =
  "btn-primary-glow inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60";
const secondaryButton =
  "btn-secondary inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60";

function cloneSegments(): VideoReviewSegment[] {
  return DEFAULT_VIDEO_SEGMENTS.map((segment) => ({ ...segment }));
}

function emptyVideoReview(): TrialVideoReview {
  return {
    videoUrl: "",
    durationText: "",
    lessonTitle: "",
    overallSummary: "",
    segments: cloneSegments(),
  };
}

function scoreValue(value: number | null | undefined): number | "" {
  return typeof value === "number" ? value : "";
}

function hasSegmentContent(seg: VideoReviewSegment): boolean {
  return Boolean(
    seg.startTime?.trim() ||
      seg.endTime?.trim() ||
      seg.clipUrl?.trim() ||
      seg.contentSummary?.trim() ||
      seg.strengths?.trim() ||
      seg.focusWatch?.trim()
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function TeacherEvalExtrasDrawer({
  open,
  onClose,
  teacherId,
  teacherName,
  initialExtras,
  defaultPreOfferChecks,
  canEdit,
  onSaved,
}: TeacherEvalExtrasDrawerProps) {
  const [tab, setTab] = useState<TabKey>("ai");
  const [draft, setDraft] = useState<TeacherEvalExtras>(() =>
    normalizeTeacherEvalExtras(initialExtras)
  );
  const [pasteText, setPasteText] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [newCheck, setNewCheck] = useState<{
    category: PreOfferCheckCategory;
    title: string;
    note: string;
  }>({ category: "稳定性", title: "", note: "" });
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open && !wasOpen.current) {
      const normalized = normalizeTeacherEvalExtras(initialExtras);
      if (
        normalized.preOfferChecks.length === 0 &&
        defaultPreOfferChecks &&
        defaultPreOfferChecks.length > 0
      ) {
        normalized.preOfferChecks = defaultPreOfferChecks.map((item) => ({ ...item }));
      }
      setDraft(normalized);
      setTab("ai");
      setPasteText("");
      setError("");
      setNotice("");
      setRemoveId(null);
    }
    wasOpen.current = open;
  }, [open, initialExtras, defaultPreOfferChecks]);

  const video = draft.videoReview ?? emptyVideoReview();
  const doneCount = draft.preOfferChecks.filter((item) => item.done).length;

  function updateAi(patch: Partial<AiInterviewEval>) {
    setDraft((current) => ({
      ...current,
      aiInterview: { ...(current.aiInterview ?? {}), ...patch },
    }));
  }

  function updateScore(key: ScoreFieldKey, value: number | "") {
    setDraft((current) => {
      const nextAi: AiInterviewEval = { ...(current.aiInterview ?? {}) };
      nextAi[key] = value === "" ? null : value;
      return { ...current, aiInterview: nextAi };
    });
  }

  function updateVideo(patch: Partial<TrialVideoReview>) {
    setDraft((current) => {
      const base = current.videoReview ?? emptyVideoReview();
      return { ...current, videoReview: { ...base, ...patch } };
    });
  }

  function updateSegment(kind: VideoSegmentKind, patch: Partial<VideoReviewSegment>) {
    setDraft((current) => {
      const base = current.videoReview ?? emptyVideoReview();
      return {
        ...current,
        videoReview: {
          ...base,
          segments: base.segments.map((segment) =>
            segment.kind === kind ? { ...segment, ...patch } : segment
          ),
        },
      };
    });
  }

  function updateCheck(id: string, patch: Partial<PreOfferCheckItem>) {
    setDraft((current) => ({
      ...current,
      preOfferChecks: current.preOfferChecks.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    }));
  }

  function addCheck() {
    const title = newCheck.title.trim();
    if (!title) {
      setError("请先填写要核实的事项");
      setNotice("");
      return;
    }
    const item: PreOfferCheckItem = {
      id: `check-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      category: newCheck.category,
      title: title.slice(0, 200),
      done: false,
      note: newCheck.note.trim().slice(0, 1000),
    };
    setDraft((current) => ({
      ...current,
      preOfferChecks: [...current.preOfferChecks, item],
    }));
    setNewCheck({ category: newCheck.category, title: "", note: "" });
    setError("");
    setNotice("");
  }

  function confirmRemove() {
    if (!removeId) return;
    setDraft((current) => ({
      ...current,
      preOfferChecks: current.preOfferChecks.filter((item) => item.id !== removeId),
    }));
    setRemoveId(null);
    setNotice("");
  }

  function closeDrawer() {
    setRemoveId(null);
    onClose();
  }

  function applyPaste() {
    const parsed = parseAiInterviewText(pasteText);
    if (Object.keys(parsed).length === 0) {
      setError("没有识别到分数、结论或摘要，请检查粘贴内容后再试。");
      setNotice("");
      return;
    }
    setDraft((current) => ({
      ...current,
      aiInterview: { ...(current.aiInterview ?? {}), ...parsed },
    }));
    setError("");
    setNotice("已自动识别并填入，请逐项核对后再保存。");
  }

  async function save() {
    if (!canEdit || saving) return;
    setError("");
    setNotice("");

    const fullVideo = draft.videoReview;
    if (fullVideo) {
      const checkedVideo = validateSafeVideoUrl(fullVideo.videoUrl ?? "");
      if (!checkedVideo.ok) {
        setTab("video");
        setError(checkedVideo.error);
        return;
      }
      for (const segment of fullVideo.segments) {
        const checkedClip = validateSafeVideoUrl(segment.clipUrl ?? "");
        if (!checkedClip.ok) {
          setTab("video");
          setError(checkedClip.error);
          return;
        }
      }
    }

    setSaving(true);
    try {
      const response = await fetch(
        `/api/teachers/${encodeURIComponent(teacherId)}/eval-extras`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(draft),
        }
      );
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          isRecord(data) && typeof data.error === "string"
            ? data.error
            : "保存失败，请稍后重试。";
        setError(message);
        return;
      }
      const saved = normalizeTeacherEvalExtras(
        isRecord(data) && data.extras != null ? data.extras : draft
      );
      setDraft(saved);
      onSaved(saved);
      setNotice("已保存，仅内部可见。");
    } catch {
      setError("暂时无法连接服务，请稍后重试。");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <SlideDrawer
        open={open}
        onClose={closeDrawer}
        maxWidth="max-w-2xl"
        title={`候选人内部评估 · ${teacherName}`}
        subtitle="AI 面试机评、终试视频三环节书签与录用前核实清单"
        headerExtra={
          <StatusBadge
            label="仅内部可见，新师不可见"
            tone="warm"
            icon={<EyeOff aria-hidden="true" className="size-3.5" />}
          />
        }
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted text-xs">保存后仍仅团队内部可见</span>
            <div className="flex items-center gap-2">
              <button type="button" className={secondaryButton} onClick={closeDrawer}>
                关闭
              </button>
              <button
                type="button"
                className={primaryButton}
                onClick={() => void save()}
                disabled={!canEdit || saving}
              >
                {saving ? "保存中…" : "保存"}
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {error && (
            <div
              role="alert"
              className="surface-danger-soft rounded-xl border p-3 text-sm font-semibold"
            >
              {error}
            </div>
          )}
          {notice && (
            <div
              role="status"
              className="surface-growth-soft rounded-xl border p-3 text-sm font-semibold"
            >
              {notice}
            </div>
          )}
          {!canEdit && (
            <div className="surface-warm-soft rounded-xl border p-3 text-sm">
              当前账号可以查看这份内部评估，但没有修改权限。如需补充，请联系具备候选人管理或录用审批权限的同事。
            </div>
          )}

          <SegmentedTabs
            ariaLabel="候选人内部评估分区"
            value={tab}
            onChange={setTab}
            options={[
              {
                value: "ai",
                label: "AI 面试机评",
                icon: <Sparkles aria-hidden="true" className="size-4" />,
              },
              {
                value: "video",
                label: "终试视频三环节",
                icon: <PlaySquare aria-hidden="true" className="size-4" />,
              },
              {
                value: "checklist",
                label: "录用前核实清单",
                icon: <ClipboardCheck aria-hidden="true" className="size-4" />,
                badge: `${doneCount}/${draft.preOfferChecks.length}`,
              },
            ]}
          />

          <fieldset disabled={!canEdit || saving} className="min-w-0 space-y-4">
            {tab === "ai" && (
              <div className="space-y-4">
                <section className="surface-subtle space-y-2 rounded-xl border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-extrabold">粘贴报告文本自动识别</h3>
                      <p className="text-secondary mt-0.5 text-xs leading-5">
                        把面试评估原文粘贴进来，系统会尝试识别分数、结论和摘要；识别后仍可逐项手动修改。
                      </p>
                    </div>
                    <button
                      type="button"
                      className={secondaryButton}
                      onClick={applyPaste}
                      disabled={!pasteText.trim()}
                    >
                      <Sparkles aria-hidden="true" className="size-4" />
                      一键识别
                    </button>
                  </div>
                  <textarea
                    value={pasteText}
                    onChange={(event) => setPasteText(event.target.value)}
                    rows={4}
                    className={field}
                    placeholder="例如：英语 93.8（良好）/普通话 80（中等）/行为能力 75.3（高）/沟通 89（高）/逻辑 79（高）/坚韧抗压 58（较高）"
                    aria-label="粘贴面试评估报告文本"
                  />
                </section>

                <div className="grid gap-3 sm:grid-cols-2">
                  {AI_INTERVIEW_SCORE_FIELDS.map((item) => (
                    <ScoreStepper
                      key={item.key}
                      label={item.label}
                      hint="0–100"
                      min={0}
                      max={100}
                      step={0.1}
                      allowEmpty
                      preserveInput
                      value={scoreValue(draft.aiInterview?.[item.key])}
                      onChange={(value) => updateScore(item.key, value)}
                    />
                  ))}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <SelectField
                    label="推荐结论"
                    value={draft.aiInterview?.recommendation ?? ""}
                    onChange={(event) => updateAi({ recommendation: event.target.value })}
                  >
                    <option value="">暂未填写</option>
                    <option value="推荐">推荐</option>
                    <option value="谨慎推荐">谨慎推荐</option>
                    <option value="不推荐">不推荐</option>
                  </SelectField>
                  <div className="surface-subtle rounded-xl border p-3">
                    <TactileCheckbox
                      checked={draft.aiInterview?.stabilityFlag === true}
                      onChange={(checked) => updateAi({ stabilityFlag: checked })}
                      label="存在稳定性关注点"
                      description="如读博、出国、考研、离职或家庭安排冲突等，可在这里记录。"
                    />
                  </div>
                </div>

                {draft.aiInterview?.stabilityFlag && (
                  <label className="block">
                    <span className={fieldLabel}>稳定性说明</span>
                    <textarea
                      value={draft.aiInterview?.stabilityNote ?? ""}
                      onChange={(event) => updateAi({ stabilityNote: event.target.value })}
                      rows={2}
                      maxLength={600}
                      className={field}
                      placeholder="记录需要进一步核实的稳定性信息"
                    />
                  </label>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className={fieldLabel}>亮点摘要</span>
                    <textarea
                      value={draft.aiInterview?.strengths ?? ""}
                      onChange={(event) => updateAi({ strengths: event.target.value })}
                      rows={3}
                      maxLength={1200}
                      className={field}
                      placeholder="记录面试中呈现的优势与亮点"
                    />
                  </label>
                  <label className="block">
                    <span className={fieldLabel}>待关注摘要</span>
                    <textarea
                      value={draft.aiInterview?.watchSummary ?? ""}
                      onChange={(event) => updateAi({ watchSummary: event.target.value })}
                      rows={3}
                      maxLength={1200}
                      className={field}
                      placeholder="记录需要继续了解或核实的方面"
                    />
                  </label>
                </div>
              </div>
            )}

            {tab === "video" && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block sm:col-span-2">
                    <span className={fieldLabel}>外链视频地址</span>
                    <input
                      type="url"
                      inputMode="url"
                      value={video.videoUrl ?? ""}
                      onChange={(event) => updateVideo({ videoUrl: event.target.value })}
                      className={field}
                      placeholder="https://example.com/trial-video"
                    />
                    <span className="text-muted mt-1 block text-xs leading-5">
                      请粘贴以 https:// 或 http:// 开头的云盘或视频直链；系统不会上传大文件。
                    </span>
                  </label>
                  <label className="block">
                    <span className={fieldLabel}>总时长</span>
                    <input
                      value={video.durationText ?? ""}
                      onChange={(event) => updateVideo({ durationText: event.target.value })}
                      className={field}
                      placeholder="15:28"
                      maxLength={40}
                    />
                  </label>
                  <label className="block">
                    <span className={fieldLabel}>课题名称</span>
                    <input
                      value={video.lessonTitle ?? ""}
                      onChange={(event) => updateVideo({ lessonTitle: event.target.value })}
                      className={field}
                      placeholder="本场试讲课题"
                      maxLength={200}
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className={fieldLabel}>总体观感</span>
                    <textarea
                      value={video.overallSummary ?? ""}
                      onChange={(event) =>
                        updateVideo({ overallSummary: event.target.value })
                      }
                      rows={3}
                      maxLength={3000}
                      className={field}
                      placeholder="记录整场视频的整体印象"
                    />
                  </label>
                </div>

                <div className="space-y-3">
                  {video.segments.map((segment) => (
                    <section
                      key={segment.kind}
                      aria-label={`${segment.kind}视频书签`}
                      className="surface-subtle space-y-2 rounded-xl border p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-extrabold">{segment.kind}</h3>
                        <StatusBadge
                          label={
                            segment.missingSegment
                              ? "本场未呈现"
                              : hasSegmentContent(segment)
                                ? "已记录"
                                : "待核对"
                          }
                          tone={
                            segment.missingSegment
                              ? "neutral"
                              : hasSegmentContent(segment)
                                ? "success"
                                : "brand"
                          }
                        />
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <label className="block">
                          <span className={fieldLabel}>开始时间码</span>
                          <input
                            value={segment.startTime}
                            onChange={(event) =>
                              updateSegment(segment.kind, {
                                startTime: event.target.value,
                              })
                            }
                            className={field}
                            placeholder="00:00"
                            maxLength={16}
                          />
                        </label>
                        <label className="block">
                          <span className={fieldLabel}>结束时间码</span>
                          <input
                            value={segment.endTime}
                            onChange={(event) =>
                              updateSegment(segment.kind, {
                                endTime: event.target.value,
                              })
                            }
                            className={field}
                            placeholder="01:10"
                            maxLength={16}
                          />
                        </label>
                      </div>
                      <label className="block">
                        <span className={fieldLabel}>切片外链</span>
                        <input
                          type="url"
                          inputMode="url"
                          value={segment.clipUrl ?? ""}
                          onChange={(event) =>
                            updateSegment(segment.kind, { clipUrl: event.target.value })
                          }
                          className={field}
                          placeholder="https://example.com/clip"
                        />
                      </label>
                      <TactileCheckbox
                        checked={segment.missingSegment === true}
                        onChange={(checked) =>
                          updateSegment(segment.kind, { missingSegment: checked })
                        }
                        label="本场视频未呈现此环节"
                      />
                      <label className="block">
                        <span className={fieldLabel}>实讲内容</span>
                        <textarea
                          value={segment.contentSummary ?? ""}
                          onChange={(event) =>
                            updateSegment(segment.kind, {
                              contentSummary: event.target.value,
                            })
                          }
                          rows={2}
                          maxLength={1200}
                          className={field}
                          placeholder="记录这一环节实际呈现的内容"
                        />
                      </label>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <label className="block">
                          <span className={fieldLabel}>呈现亮点</span>
                          <textarea
                            value={segment.strengths ?? ""}
                            onChange={(event) =>
                              updateSegment(segment.kind, {
                                strengths: event.target.value,
                              })
                            }
                            rows={2}
                            maxLength={1200}
                            className={field}
                          />
                        </label>
                        <label className="block">
                          <span className={fieldLabel}>待关注核实</span>
                          <textarea
                            value={segment.focusWatch ?? ""}
                            onChange={(event) =>
                              updateSegment(segment.kind, {
                                focusWatch: event.target.value,
                              })
                            }
                            rows={2}
                            maxLength={1200}
                            className={field}
                          />
                        </label>
                      </div>
                    </section>
                  ))}
                </div>
              </div>
            )}

            {tab === "checklist" && (
              <div className="space-y-3">
                <section className="surface-subtle space-y-2 rounded-xl border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold">新增核实事项</h3>
                    <StatusBadge
                      label={`${doneCount}/${draft.preOfferChecks.length} 已完成`}
                      tone="brand"
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
                    <SelectField
                      label="分类"
                      value={newCheck.category}
                      onChange={(event) =>
                        setNewCheck((current) => ({
                          ...current,
                          category: event.target.value as PreOfferCheckCategory,
                        }))
                      }
                    >
                      {PRE_OFFER_CATEGORIES.map((category) => (
                        <option key={category} value={category}>
                          {category}
                        </option>
                      ))}
                    </SelectField>
                    <label className="block">
                      <span className={fieldLabel}>核实事项</span>
                      <input
                        value={newCheck.title}
                        onChange={(event) =>
                          setNewCheck((current) => ({
                            ...current,
                            title: event.target.value,
                          }))
                        }
                        className={field}
                        placeholder="例如：确认毕业时间与到岗安排"
                        maxLength={200}
                      />
                    </label>
                  </div>
                  <label className="block">
                    <span className={fieldLabel}>核实说明（选填）</span>
                    <input
                      value={newCheck.note}
                      onChange={(event) =>
                        setNewCheck((current) => ({
                          ...current,
                          note: event.target.value,
                        }))
                      }
                      className={field}
                      placeholder="可先写下计划核实的方式"
                      maxLength={1000}
                    />
                  </label>
                  <button
                    type="button"
                    className={secondaryButton}
                    onClick={addCheck}
                    disabled={!newCheck.title.trim()}
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    添加条目
                  </button>
                </section>

                {draft.preOfferChecks.length === 0 ? (
                  <p className="text-secondary rounded-xl border border-dashed border-(--border-subtle) p-4 text-center text-sm">
                    还没有核实事项，可按分类添加。
                  </p>
                ) : (
                  <div className="space-y-2">
                    {draft.preOfferChecks.map((item) => (
                      <div
                        key={item.id}
                        className="space-y-2 rounded-xl border border-(--border-subtle) bg-(--surface-card) p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <TactileCheckbox
                              checked={item.done}
                              onChange={(checked) =>
                                updateCheck(item.id, { done: checked })
                              }
                              label={
                                <span className={item.done ? "text-muted line-through" : ""}>
                                  {item.title}
                                </span>
                              }
                            />
                            <StatusBadge label={item.category} tone="neutral" />
                          </div>
                          <button
                            type="button"
                            className="btn-secondary !p-2 shrink-0"
                            aria-label={`移除核实事项：${item.title}`}
                            onClick={() => setRemoveId(item.id)}
                          >
                            <Trash2 aria-hidden="true" className="size-4" />
                          </button>
                        </div>
                        <textarea
                          value={item.note ?? ""}
                          onChange={(event) =>
                            updateCheck(item.id, { note: event.target.value })
                          }
                          rows={2}
                          maxLength={1000}
                          className={`${field} text-xs`}
                          placeholder="填写核实说明或结论"
                          aria-label={`${item.title}的核实说明`}
                        />
                        {removeId === item.id && (
                          <div
                            role="group"
                            aria-live="polite"
                            aria-label="移除核实事项确认"
                            className="surface-warm-soft space-y-2 rounded-xl border p-2.5 text-xs"
                          >
                            <p className="font-semibold">
                              确认移除「{item.title}」？保存前只改动当前页面。
                            </p>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                className={secondaryButton}
                                onClick={() => setRemoveId(null)}
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                className={primaryButton}
                                onClick={confirmRemove}
                              >
                                确认移除
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </fieldset>
        </div>
      </SlideDrawer>
    </>
  );
}
