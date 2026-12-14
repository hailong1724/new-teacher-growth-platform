# 新教师成长管理平台 · AI 开发协作规范

所有修改本项目前端页面的 Agent（Antigravity、Codex、Claude、DSH 等）默认必须遵守以下两条核心体验原则；完整细则与禁词对照见 [`docs/FRONTEND_UX_RULES.md`](./docs/FRONTEND_UX_RULES.md)。

## 核心原则

1. **一打开就知道能干啥（低门槛、少猜测）**
   - 每个页面与角色工作台标题下方必须有 **1 句通俗中文导语**，说明“当前能看什么、点哪里办什么事”。
   - 保持角色聚焦，不把跨部门无关操作硬塞在首屏；冗长的规则与算法说明收敛进 `InfoTip` 或 `SmoothDisclosure`。
   - **禁止使用浏览器原生弹窗**（`window.confirm` / `window.prompt` / `window.alert` / 裸 `confirm(`）；所有删除、重置权限、撤销记录、解锁等高危或不可逆操作必须使用 `ModalPortal` 二次确认。
   - 不得自动改写受控输入框里的用户输入；报错信息使用错误语义样式（`surface-danger-soft` + `role="alert"`），严禁失败提示显示成功绿勾。

2. **有人味（平等陪伴，而非冷冰冰监工表）**
   - 面向新师和带教导师时使用温暖、平实的口吻；支持通道（如「成长小树洞」）避免警示红与公文免责腔。
   - **严禁在 UI 文案中裸露以下两类词汇**：
     - **开发与内部工程黑话**：`Gate 1–4`、`签发`、`留痕`、`自动亮灯 / 消除亮灯`、`幂等`、`视图 B`、`产能`、`反写档案`、`Webhook` / `JSON` / `HTTP` / `RBAC` / `SSO` / `API`、`字典`、`矩阵`、`P1–P5`、`day1`/`day2` 原键名、底层模型名。
     - **冷硬监工与污名化词**：`淘汰`、`一票否决`、`拍板`、`催办` / `跟盯` / `负载` / `剩余空位 X 席`、`口径`、`固定样本` / `样本量`、`短离`、`司龄`、`GPI心理风险`。
   - **只做展示层映射，不破坏数据契约**：数据库枚举（如 `职前淘汰`、`试用期淘汰`、`待总监审批`）、API 请求参数与底层筛选值保持不变，统一通过 [`src/lib/ui-copy.ts`](./src/lib/ui-copy.ts) 的 `displayStageLabel`、`displayRoleLabel`、`displayRiskBadgeLabel`、`displayAuditActionLabel` 在前端渲染层温和转换。

3. **可见性边界透明**
   - 涉及新师反馈、自打卡回复、求助记录、单次评分、跨阶段交接摘要与内部协同提醒时，必须在页面明确标注 **「新师可见」** 或 **「仅内部可见，新师不可见」**，禁止把两类信息混在同一个容易误解的边框或卡片内。

4. **双主题与组件复用**
   - 全站所有页面（含 `/settings/*`）统一使用 `src/app/globals.css` 语义 CSS 变量与 [`src/components/ui/Primitives.tsx`](./src/components/ui/Primitives.tsx) / [`MotionPrimitives.tsx`](./src/components/ui/MotionPrimitives.tsx)（`PageWrapper`、`BentoCard`、`SegmentedTabs`、`SelectField`、`StatusBadge`、`ScoreStepper`、`SlideDrawer`、`ModalPortal`、`EmptyState`），同时兼容 **「温润萌芽 (`sprout`)」** 与 **「青墨专注 (`ink`)」** 双主题。
   - 禁止新增硬编码 `bg-white`、`slate-*`、`indigo-*` 或 `oklch(...)`；禁止在 `<summary>` 内放置 `<h1>–<h6>` 标签；确保桌面（`1440×900`）与移动端（`390×844`）均无横向溢出。

## 提交前必须验证的门禁

修改前端后合入 `main` 前须完成以下验证：

1. 运行四重验证：`node_modules/.bin/tsx --test tests/*.test.ts`、`node_modules/.bin/tsc --noEmit`、`npm run build`、`node tests/dashboard-flow.mjs`。
2. 对照 [`docs/FRONTEND_UX_RULES.md`](./docs/FRONTEND_UX_RULES.md) 第四节执行静态规范扫描（0 原生弹窗、0 禁用裸露词、0 设置页硬编码浅色类、0 `oklch(`）。
