# 业务亮点引入规划：分项目雷达画像、一页式内部综合评估简报与补充评价

本规划吸收业务师训部门两份实践成果的核心精华（《素养智学部·人才招聘画像_雷达对比版》与《赵丹映-新师综合评估报告》），严格保留既有 **43 表数据库契约（零 Schema 迁移）**、角色权限隔离及温和文案规范。

---

## 全局硬性约束

1. **零数据库迁移**：严禁修改 `prisma/schema.prisma`。
   - 全局四项目选人标准与面试尺子存储在 `SystemConfig(id = "hiring_standards").teachingResourcesJson`。
   - 单人补充评估扩展（AI 面试机评 / 终试视频三环节书签 / 录用前核实清单）存储在 `SystemConfig(id = "teacher_eval:" + teacherId).teachingResourcesJson`。
2. **绝不伪造主观分**：
   - 不合成「5.8/10」类加权综合总分；仅呈客观事实、四态岗位匹配度、跨源反差提醒与动作闭环。
   - 分项目雷达图中，有效记录不足 5 人或缺少考察证据的维度一律输出 `actualScore: null`（「暂缺考察记录」），绝不把「未考察」折算成低分误导决策。
   - 聚合层面严格执行 `< 5` 人隐私隐去原则。
3. **绝对隐私与 PII 保护**：
   - 内部评估简报中严禁渲染手机号、详细住址、父母/亲属信息、前直属上级姓名。
   - `new_teacher`（含兼任新师本人查看自己的档案）绝不能读取 `eval-extras` 接口、内部评估简报、AI 面试机评、终试视频审核与录用前核实清单。
4. **UX 与主题规范（`AGENTS.md` + `docs/FRONTEND_UX_RULES.md`）**：
   - 零 `window.confirm` / `window.prompt` / `window.alert`；错误提示带 `role="alert"`。
   - 零禁用词：`一票否决`、`淘汰`、`短离`、`口径`、`样本量`、`留痕`、`签发`、`Gate 1–4`、`视图 B`、`幂等`、`产能对比`、`GPI心理风险`、`API`、`JSON`。
   - 双主题（`sprout` / `ink`）全部走 `src/app/globals.css` 语义变量与 `Primitives.tsx` / `MotionPrimitives.tsx`，禁止 `bg-white`、`slate-*`、`indigo-*` 或 `oklch(`。

---

## 共享类型契约（Track B 与 Track C 共用）

```ts
export interface AiInterviewEval {
  englishScore?: number | null;       // 0–100
  mandarinScore?: number | null;      // 0–100
  behaviorScore?: number | null;      // 0–100
  communicationScore?: number | null; // 0–100
  logicScore?: number | null;         // 0–100
  resilienceScore?: number | null;    // 0–100
  recommendation?: string;            // 推荐 | 谨慎推荐 | 不推荐 | ""
  stabilityFlag?: boolean;
  stabilityNote?: string;
  strengths?: string;
  watchSummary?: string;
  updatedAt?: string;
}

export type VideoSegmentKind = "朗诵环节" | "展课环节" | "答辩环节";

export interface VideoReviewSegment {
  kind: VideoSegmentKind;
  startTime: string;                  // e.g. "00:00"
  endTime: string;                    // e.g. "01:10"
  clipUrl?: string;                   // http/https only
  missingSegment?: boolean;           // 本场视频未呈现此环节
  contentSummary?: string;
  strengths?: string;
  focusWatch?: string;
}

export interface TrialVideoReview {
  videoUrl?: string;                  // http/https only
  durationText?: string;              // e.g. "15:28"
  lessonTitle?: string;
  overallSummary?: string;
  segments: VideoReviewSegment[];     // 固定顺序: 朗诵环节 / 展课环节 / 答辩环节
}

export type PreOfferCheckCategory =
  | "稳定性"
  | "学科功底"
  | "资质核验"
  | "课堂试讲"
  | "其他";

export interface PreOfferCheckItem {
  id: string;
  category: PreOfferCheckCategory;
  title: string;
  done: boolean;
  note?: string;
}

export interface TeacherEvalExtras {
  aiInterview?: AiInterviewEval | null;
  videoReview?: TrialVideoReview | null;
  preOfferChecks: PreOfferCheckItem[];
  updatedAt?: string;
  updatedBy?: string;
}
```

---

## 三路并行工作拆分

| Track | CLI & Model | Worktree / Branch | 负责文件（严格互斥） |
| --- | --- | --- | --- |
| **Track A** | `claude --model menshen/deepseek-v4.1-flash-1214` | `../wt-biz-radar` (`feat/biz-portrait-radar`) | `src/lib/hiring-standards.ts`, `src/app/api/analytics/hiring-standards/route.ts`, `src/app/api/analytics/hiring-portrait/route.ts`, `src/components/analytics/ProjectRadarCompareSection.tsx`, `src/components/analytics/HiringPortraitPanel.tsx`, `tests/hiring-standards.test.ts` |
| **Track B** | `claude --model menshen/deepseek-v4.1-flash-1214` | `../wt-biz-brief` (`feat/biz-eval-brief`) | `src/lib/candidate-eval-brief.ts`, `src/components/CandidateEvalBriefModal.tsx`, `tests/candidate-eval-brief.test.ts` |
| **Track C** | `dsh --profile headless` (`DSH_MODEL=deepseek-v4.1-flash`) | `../wt-biz-extras` (`feat/biz-supplemental-eval`) | `src/lib/teacher-eval-extras.ts`, `src/app/api/teachers/[id]/eval-extras/route.ts`, `src/components/TeacherEvalExtrasDrawer.tsx`, `tests/teacher-eval-extras.test.ts` |

合入 `main` 后再完成联调接线（`src/app/teachers/[id]/page.tsx`、`src/app/api/teachers/[id]/route.ts`、`src/lib/ui-copy.ts`）、跨模型 diff 审查（`pro`）、全量验证门禁及实时浏览器双主题验收。
