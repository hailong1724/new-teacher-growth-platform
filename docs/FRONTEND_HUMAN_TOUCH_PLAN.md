# 人味交互与可视化导师配对升级方案

> 本方案聚焦「人与人交互」全链路体验升级：彻底重构导师配对台，将“盲选下拉框 + 原生弹窗”升级为双栏可视化推荐配对，同时全面去除系统黑话、为每一处对人操作补齐白话用途指引、显式区分「新师可见 / 仅内部团队可见」边界，并统一纳入全站双主题视觉体系。

---

## 1. 导师管理与分配可视化重构（`/mentors`）

- **Tab 1「待配对新师」双栏可视化配对台**：
  - 左侧列表选中某位通过终试的新师，直观展示姓名、项目、意向校区与「前 4 周带教重点」。
  - 右侧自动按匹配度排序展示 **「推荐导师卡片」**（含 `★ 同项目·同校区推荐` / `同项目匹配` / `跨项目借调` 标牌、擅长领域、带教名额进度条、当前在带学员名单与状态），支持按「全部 / 同项目 / 有空余名额」快速筛选。
  - 点击 **「配对这位导师」** 弹出主题化 `ModalPortal` 确认卡片（展现「新师 ↔ 导师」配对关系与同步交接的带教重点；跨项目借调在弹窗内直接温和填写原因，彻底移除原生 `window.prompt()`）。
- **Tab 2「导师团队」去表单化与温度话术**：
  - 移除卡片右上角挤在一起的 3 个行内小表单控件，统一收纳至「编辑档案」弹窗（接入 `SelectField` 与 `ScoreStepper`）。
  - 用语全面温和化：`两段式带教督办规则` → 问号气泡「带教节奏提醒说明」，`当前带教负荷 / 已满载` →「带教名额（还可带 N 位 / 名额已满）」，`一键催办` → **「温和提醒导师」**，`标记已协助 / 消除亮灯` → **「记录已支持并完成协同」**，`短离人数` →「试用期内离职」。

---

## 2. 全站「一眼看懂 + 明确人际边界 + 温暖措辞」清单

| 模块 | 文件 | 关键改造 |
| :--- | :--- | :--- |
| **账号邀请与激活** | [AuthContext.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/components/AuthContext.tsx) | 「签发激活码」→ **「邀请新师激活」**；去除原生 `confirm`/`alert`，弹窗支持 **「一键复制完整欢迎指引」**（含欢迎语、登录网址、账号、激活码与指引）。 |
| **通知与协作中心** | [AppShell.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/components/AppShell.tsx) | 补充「这里汇总了需要你回应或确认的事项」引导语，区分「待你回应与处理」与「最新协作动态」。 |
| **四步接力录用审批** | [admissions/page.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/app/admissions/page.tsx) | 接入双主题；移除 `Gate 1-4` 与写死人名，改用四步接力进度条；「一票否决」→ **「暂不录用」**；跨项目转岗增加弹窗确认与留言框；结论下拉实时预览流转去向。 |
| **终试考核** | [final-exam/page.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/app/final-exam/page.tsx) | 接入双主题；增加分角色三步指引条；评委亮点/建议区明确标示 **`新师可见 · 鼓励与成长建议`**。 |
| **新师档案与详情** | [teachers/page.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/app/teachers/page.tsx)、[teachers/[id]/page.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/app/teachers/[id]/page.tsx) | 接入双主题与 `SegmentedTabs`；软化顶部警报式徽章为「成长关注提示」；转正审批、入职与离职登记弹窗补充白话后果说明与暖心提示。 |
| **带教交接、计划与支持** | [GrowthPlan.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/components/GrowthPlan.tsx)、[PracticePanel.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/components/PracticePanel.tsx)、[mentor/page.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/app/mentor/page.tsx) | 「确认交接 / 设为目标」→ **「确认接棒 / 共创培养目标」**；快录表单鲜明划分 **`写给新师的反馈与鼓励（新师可见）`** 与 **`需要团队一起帮忙？（仅内部可见）`** 两区；师徒回复呈现双气泡对话感。 |
| **心得请假、赛课与私密求助** | [preservice/page.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/app/preservice/page.tsx)、[onboarding-camp/page.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/app/onboarding-camp/page.tsx)、[page.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/app/page.tsx) | 心得批阅、请假审批、听课确认及私密求助回复均内置 **一键暖心起始短语**；清晰隔离「内部协同备忘」与「给新师的暖心回复」；「发放积分 / 执行兑换」→ **「表扬加分 / 帮 TA 兑换」**。 |

---

## 3. 并发调度与验证门禁

- **Track 1（`feat/human-mentors-auth`）**：`mentors/page.tsx`、`AuthContext.tsx`、`AppShell.tsx`
- **Track 2（`feat/human-admissions-teachers`）**：`admissions/page.tsx`、`final-exam/page.tsx`、`teachers/page.tsx`、`teachers/[id]/page.tsx`
- **Track 3（`feat/human-mentoring-camps`）**：`GrowthPlan.tsx`、`PracticePanel.tsx`、`mentor/page.tsx`、`preservice/page.tsx`、`onboarding-camp/page.tsx`、`page.tsx`
- **合并验收**：顺序合入 `main` 后通过 78 项单元测试、`tsc --noEmit`、`npm run build`、25 组端到端回归（`tests/dashboard-flow.mjs`）、静态扫描及 `http://localhost:3099` 实机浏览器双端验收。
