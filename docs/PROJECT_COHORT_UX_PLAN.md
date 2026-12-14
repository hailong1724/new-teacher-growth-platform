# 项目色标与三层批次清晰区分升级方案

> 日期：2026-12-14  
> 目标：在不修改数据库结构的前提下，全站统一项目视觉识别（`ProjectBadge`）、明确区分三层批次（`职前批次 / 岗前营期 / 入职月份`）、支持高频列表一键按项目/批次分组，并在强关联页面之间提供带清晰提醒的轻量跨页筛选记忆。

## 1. 公共底座（Stage 0）
- `src/app/globals.css`：定义 6 套双主题兼容的项目色板类（`.project-chip-0..5` / `.project-dot-0..5` / `.project-group-0..5`）与 3 类批次胶囊类（`.cohort-chip-pre` / `.cohort-chip-camp` / `.cohort-chip-month`）。
- `src/lib/project-cohort.ts`：提供 `getProjectToneIndex`、`formatCohortMeta`（明确 `专班`/`联办`）、`groupByProject` 与 `groupByCohort`。
- `src/components/ui/ScopeBadges.tsx`：提供 `ProjectBadge`、`CohortBadge`、`ProjectCohortTags`、`GroupHeader`、`ScopeFilterBar`（含筛选状态条与一键 `恢复查看全部`）和 `useScopedFilters`（`useEffect` 读写 `sessionStorage` + URL 参数，并自动按用户权限重校验）。
- `src/app/api/mentors/route.ts`：在 `unassignedTeachers` 上补充只读 `cohort` 字段。

## 2. 三轨并行改造（Stage 1）
- **Track 1（`codex`，`/tmp/kt-wt-scope-hiring`）**：`teachers/page.tsx`（补齐 `职前批次` 筛选、项目胶囊、分组开关、并排徽章）、`teachers/[id]/page.tsx`（Hero 与转岗并排展示项目+批次徽章）、`admissions/page.tsx`（补齐 `职前批次` 筛选、项目胶囊、分组开关、跨项目转岗双色标）。
- **Track 2（`claude`，`/tmp/kt-wt-scope-camps`）**：`preservice/page.tsx`（项目胶囊、`职前批次` 同步记忆、分组开关、表格/抽屉/期次卡并排徽章）、`final-exam/page.tsx`（项目胶囊、合法 `cohortId` 同步、`不分组/按项目分组`）、`onboarding-camp/page.tsx`（明确标识 `岗前营期` 徽章并增加项目胶囊筛选）。
- **Track 3（`codex`，`/tmp/kt-wt-scope-boards`）**：`mentors/page.tsx`（配对左栏项目胶囊+待配新师批次胶囊、右栏导师项目徽章、弹窗双色对比）、`mentor/page.tsx`（学员列表项目过滤胶囊与并排徽章）、`page.tsx` & `ProjectBoard.tsx` & `ExecutiveBoard.tsx` & `CareerBoard.tsx` & `analytics/page.tsx` & `my-growth/page.tsx`（补全 `<ProjectBadge>`、区分 `职前批次` 与 `入职月份`）。
