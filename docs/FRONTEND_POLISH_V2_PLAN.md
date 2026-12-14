# 全站人味与「一眼看懂」终极收口计划（V2）

> 日期：2026-12-14  
> 目标：在不新增重型依赖、不修改 `prisma/`、后端 `/api/*` 与 RBAC/统计算法逻辑的前提下，覆盖 P0 + P1 + P2 全部剩余前端页面与组件，统一实现「**一打开就知道能干啥**」「**有人味**」「**双主题一致性**」与「**零原生弹窗 / 零无确认高危操作**」。

## 1. 全局设计约定

1. **统一展示文案映射（`src/lib/ui-copy.ts`）**
   - `displayStageLabel(stage, "teacher" | "staff")`：数据库仍保留 `职前淘汰` / `试用期淘汰` / `待总监审批` 等原枚举，前端展示层对新师温和映射为「本轮培训已结束」「试用期已结束」「入职审核进行中」，对管理视角映射为「职前未通过」「试用期未通过」。
   - `displayRoleLabel(roleKey)`：统一将英文角色 key 映射为中文岗位称呼。
   - `displayRiskBadgeLabel(label)`：将 `GPI心理风险:高/中` 柔和展示为「情绪与适应需重点关注 / 需关注」。
   - `displayAuditActionLabel(action)`：将隐私查看/操作英文动作键映射为自然中文。
2. **导航入口一致（`src/components/AppShell.tsx`）**
   - 「系统管理」下子菜单去黑话：`业务规则与字典` → `业务规则与提醒`、`数据接入与导入` → `批量导入资料`、`敏感数据审计` → `隐私查看记录`，并置顶提供 `设置中心总览`（`/settings`）入口。
3. **两项全局清零**：全站 0 个原生 `window.confirm / window.prompt / window.alert / confirm(`；全站 0 个删号/重置权限/撤销兑换零确认高危按钮。

## 2. 四轨并行改造拆分

- **Track A（`codex`，`/tmp/kt-wt-polish-home`）**：首页 `/` 全角色导语与去 `Gate` / 去黑话 + 经营与培养 4 看板降噪 + `/login` 文案微调（`page.tsx`、`ExecutiveBoard.tsx`、`ProjectBoard.tsx`、`DevelopmentBoard.tsx`、`CareerBoard.tsx`、`login/page.tsx`）。
- **Track B（`claude`，`/tmp/kt-wt-polish-mygrowth`）**：`/my-growth` 温柔化 + 修复请假提示错位 & `AdaptationCheck` 跨 Tab 误导 + `成长小树洞` 低压力重构 + 一线 5 个陪伴小组件（`AdaptationCheck.tsx`、`GrowthTrajectory.tsx`、`CapabilityOverview.tsx`、`GrowthAssistant.tsx`、`ObservationFields.tsx`）。
- **Track C（`dsh`，`/tmp/kt-wt-polish-profile`）**：`/teachers/[id]` 与 `/onboarding-camp` 替换原生弹窗、补齐撤销兑换确认、清光 `留痕/锁定/自动亮灯/幂等发放/P1-P5`、补全数据标签与可见性标识。
- **Track D（`codex`，`/tmp/kt-wt-polish-analytics`）**：`/analytics` 4 文件去重、修序号倒置、`研究中心` 默认折叠、去黑话、替换 `window.confirm`；`/settings` 改成 5 卡设置中心导航页 + 全套 6 子页及 `SettingsNoAccess` 迁入 `sprout`/`ink` 双主题、补齐删号/重置确认、导入页模板上传置顶并修复报错绿勾。

## 3. 验证与验收标准

1. 四轨合并回 `main`，跑 `codex exec review --base <BASE_SHA>` 跨模型审查并修复所有发现的问题；
2. 静态检查全站 0 原生弹窗、0 裸露 `Gate 1-4` / `视图 B` / `幂等发放` / `留痕` / `签发`、`/settings/*` 0 硬编码 `bg-white` / `slate-`；
3. 全量四重门禁：`tsx --test tests/*.test.ts`（78/78）、`tsc --noEmit`（0 错）、`npm run build`（通过）、`node tests/dashboard-flow.mjs`（25/25）；
4. 重启 `http://localhost:3099` 并完成桌面 `1440×900` & 手机 `390×844` 实机浏览器双主题走查，不污染演示数据。
