# 回归产品初心与愿景落地计划（VISION_REFOCUS_PLAN）

> **背景**：在保持 14 类真实组织架构角色、兼任分岗隔离、隐私边界与 43 表数据库结构（兼容开发机 PostgreSQL 生产发行版 `0cc3123625ca`）不变的前提下，把研发与体验重心从“重审批治理”拉回手写稿确立的三条核心主干：**真实北森性格分提取与招人反哺 → 基于现有表格自动生成能力评估与成长看板 → 轻量化可开关模式与边界缺陷清零**。

---

## 一、核心原则（不改动数据库迁移，兼容开发机容器版）
1. **保持 43 表 Schema 零新增迁移**：所有新能力复用现有 `AssessmentRecord`、`SystemConfig` 等表结构，不破坏 `prisma/postgresql/migrations` 与 `prisma/sqlite/migrations` 一致性。
2. **数据真实性与隐私隔离红线**：空白信息绝不伪造默认值；5 人以下样本在招人分析中标明小样本提示且不暴露个人姓名；`new_teacher` 视角严格隐藏心理风险、沟通建议原文、单次打分与内部审批备注。
3. **默认全功能向后兼容**：新增的「轻量化运行模式」默认保持全量模块开启，可通过设置页一键切换为轻量聚焦模式（聚焦成长看板、导入接力与招人参考，不强卡重流程）。

---

## 二、三路并行落地任务（`/local-agent-dispatch`：`claude` + `dsh`）

### Track 1（`claude` · `deepseek-v4.1-flash-1214`）：真实北森 GPI 解析升级 + HR 招人参考画像
- **升级 [`src/lib/gpi-parser.ts`](../src/lib/gpi-parser.ts)**：
  - 兼容解析北森「综合简版报告」OCR 文本（教师岗推荐建议、心理风险、教师基础分、最重视价值观、风险明细）与「GPI 升级版报告」OCR 文本（抱负/思维/情绪/人际/任务各维度分及 OCR 缺小数点纠偏）。
  - 新增 `mergeParsedGpiResults(brief, full)` 合并两类报告，缺失项互不覆盖。
- **新建 [`src/lib/hiring-portrait.ts`](../src/lib/hiring-portrait.ts)** 与 **`GET /api/analytics/hiring-portrait`**：
  - 面向人力（王欣蕊/韩芷晴）与管理层输出「样本概览（覆盖率与成熟度）」「短期离职共性特征与双维组合（如专业×未毕业、性格×学历等）」「转正与优秀共性特征」「可执行招人参考结论」。
  - 严格执行小样本提示与项目作用域过滤；个人敏感维度受 `view_sensitive_gpi` 控制并标注 `仅内部可见，新师不可见`。
- **新增 [`src/components/analytics/HiringPortraitPanel.tsx`](../src/components/analytics/HiringPortraitPanel.tsx)** 并接入 [`src/app/analytics/page.tsx`](../src/app/analytics/page.tsx) 顶层「招人参考画像」视图。

### Track 2（`claude` · `deepseek-v4.1-flash-1214`）：导入即得的「教师成长看板与能力评估」+ 新师端聚焦
- **新建 [`src/lib/teacher-growth-board.ts`](../src/lib/teacher-growth-board.ts)** 与 [`src/components/TeacherGrowthBoard.tsx`](../src/components/TeacherGrowthBoard.tsx)**：
  - 仅凭导入的实务 Excel（抽签/评委打分/功底/申请表）及在途带教记录，自动合成可读的「当前阶段与顺利转正清单」「教学内容/形式/状态与学科能力评估」「亮点 vs 当前重点提升项」。
  - 区分 `audience="teacher"` 与 `audience="staff"`，新师端严格隔离内部敏感信息与未公开终试评价。
- **重构 [`src/app/my-growth/page.tsx`](../src/app/my-growth/page.tsx) 与接入 [`src/app/teachers/[id]/page.tsx`](../src/app/teachers/[id]/page.tsx)**：
  - `/my-growth` 首屏默认聚焦「成长看板与转正目标」，响应轻量聚焦开关隐藏非必要重流程卡片；新师档案详情页顶部直接呈现自动合成的能力评估与成长看板（覆盖全部 163 名已导入往期新师与在训学员）。

### Track 3（`dsh` · `deepseek-v4.1-flash` / `deepseek-v4.1-flash-1214`）：零迁移模块开关 + 审计 6 项后端/3 项 UX 缺陷清零
- **新建 [`src/lib/module-flags.ts`](../src/lib/module-flags.ts)** 并接入 `/api/config`、`/settings/rules` 与 `AppShell.tsx`：
  - 利用独立 `SystemConfig` 记录（`id: "module_flags"`）持久化 5 项模块开关与「全功能模式 / 轻量成长看板模式」一键预设，零迁移改造。
  - 修复无待处理工单时 `/support` 在导航缺失的可达性问题。
- **修复前后端审计遗留问题**：
  - 补全兼任 `new_teacher` 在职前打分/心得/请假审批、终试打分、赛课打分中对本人档案的自操作拦截；
  - 解耦 `DELETE /api/final-exam` 对 `judge_final_exam` 的冗余绑定；
  - 修复复合全局+项目角色查看 `terminalDossier` 误隐藏问题；
  - 对齐 `POST /api/onboarding-camp` `submit_contest_score` 的 `manage_onboarding_camp` 作用域；
  - 补齐 `POST /api/import`（月报）`reviewRows`/`reviewDetails` 拒绝明细；
  - 修复 UX 用词与无障碍细节：`原流水保留` → `原积分明细保留`、`Day1–Day3` → `第 1–3 天`、`role="alert"` 告警语义。

---

## 三、合入与真实验收闭环
1. 三路隔离 Git Worktree 并发完成并独立自测后，合入 `main` 并跨视角审查 diff（权限、隐私隔离、双主题 UX）。
2. 利用本地苹果 Vision OCR 对 `~/Documents/FYQ1往期` 的 126 份北森「综合简版报告」+ 126 份「GPI 升级版」提取真实数值，回填本地 43 表 `prisma/dev.db`（不入 Git）。
3. 跑通全部单元测试、`tsc --noEmit`、`npm run build`、`tests/dashboard-flow.mjs` 与核心端到端流程，重启 `3099` 端口在桌面（`1440×900`）及手机（`390×844`）双主题实机验收。
