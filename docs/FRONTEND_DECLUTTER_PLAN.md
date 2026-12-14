# 界面瘦身、角色菜单收敛与打分交互升级计划

> 针对实时预览反馈「页面信息过多略显杂乱、打分框过小、部分角色菜单与模块露得太满」问题，在保留全部业务逻辑、权限隔离与双主题视觉基座的基础上，开展聚焦式结构减法与录分交互升级。

---

## 1. 核心诊断

1. **信息架构（IA）平铺过载**：首页 `/`（尤其是总监、HR、师训、导师主管视角）将日常待办、批次深度复盘、项目多维对比、追踪指标平铺于单一超长页面；新师端 `/my-growth` 首屏同时叠放打卡、回访、6 项清单、资源、培养计划与求助表单，产生嵌套疲劳。
2. **表格强塞高频表单**：`/preservice` 评分矩阵单行挤入 14 列与 `w-16`（`64px × 28px`）微缩输入框、`11px` 细条评语框，被迫横向拖拽，录入体验局促。
3. **侧边栏主次未分层**：[AppShell.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/components/AppShell.tsx) 将“可访问入口”全部摆为一级导航，导致总监等管理角色左侧同时出现多达 14 个条目。

---

## 2. 角色侧边栏分层（主导航 3~5 项 + 默认折叠「更多视角」）

在保留全部底层权限与路由可达性的前提下，按角色高频主线收敛一级导航，其余跨部门抽查入口收至侧栏底部默认折叠的 **「更多视角」**（`系统管理` 同样默认收起，仅当前访问对应路径时自动展开）：

| 角色 | 一级高频核心菜单（3~5 项） | 收入「更多视角」抽屉 |
| :--- | :--- | :--- |
| 校长 `principal` | 工作台 `/`、录用审批 `/admissions`、人才分析 `/analytics` | 新师档案、终试考核 |
| 总监 `director` | 工作台 `/`、录用审批 `/admissions`、人才分析 `/analytics`、新师档案 `/teachers` | 职前训练营、终试考核、导师管理、岗前训练营、导师带教（若兼任） |
| 教管经理 `teaching_center_mgr` | 工作台 `/`、录用审批 `/admissions`、人才分析 `/analytics`、新师档案 `/teachers`、导师管理 `/mentors` | 职前训练营、终试考核、岗前训练营 |
| 项目经理 / 主管 `project_*` | 工作台 `/`、录用审批 `/admissions`、终试考核 `/final-exam`、导师管理 `/mentors` | 新师档案、岗前训练营、人才分析 |
| HR 主管 `hr_lead` | 工作台 `/`、录用审批 `/admissions`、新师档案 `/teachers`、人才分析 `/analytics` | 职前训练营、岗前训练营 |
| HR 专员 `hr_specialist` | 工作台 `/`、录用审批 `/admissions`、新师档案 `/teachers` | 职前训练营 |
| 师训主管 / 专员 / 培训师 `training_*` / `trainer` | 工作台 `/`、职前训练营 `/preservice`、终试考核 `/final-exam`、岗前训练营 `/onboarding-camp` | 新师档案、录用审批、导师管理、人才分析 |
| 导师主管 `mentor_supervisor` | 工作台 `/`、导师管理 `/mentors`、新师档案 `/teachers` | 终试考核、岗前训练营 |
| 带教导师 `mentor` | 导师带教 `/mentor`、岗前训练营 `/onboarding-camp` | — |
| 新教师 `new_teacher` | 我的成长 `/my-growth`、岗前训练营 `/onboarding-camp`（已入营阶段） | — |

---

## 3. 首页 `/` 与一线页面分 Tab 减负

- **总监 / 校长 / 教管首页**（[ExecutiveBoard.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/components/dashboard/ExecutiveBoard.tsx) + [page.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/app/page.tsx)）：拆分为 3 个顶层分段 Tab：
  1. `今日聚焦`（默认）：核心 4 项 KPI + 留存曲线 + 当前待办 +（仅当存在待处理项时展示的）紧急审批/求助/预警队列；
  2. `批次与项目对比`：`CareerBoard` 入职批次复盘 + 各项目 7 列对比表（共享上方月份/项目筛选）；
  3. `风险与追踪`：全线重点关注新师 + 固定追踪指标 + 档案待补全提醒。
- **HR / 师训 / 导师主管首页**（[page.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/app/page.tsx)）：各拆分 2 个聚焦 Tab，首屏只看核心 KPI 与今日必办队列，其余漏斗、期次全览、负载与风险收进第二 Tab。
- **新师主页 `/my-growth`**：已入职阶段拆分为 `今日聚焦`（路径 + 打卡/回访 + 当前培养目标） | `备课与求助`（6 项接班清单 + 教学资源 + 私密求助） | `成长档案` 三栏，彻底解除首屏压迫感。
- **导师台 `/mentor`**：去除卡片套娃边框，压减单人列表徽章噪音（最多保留 2 个核心状态标签），放大可选评分框。

---

## 4. 「精简扫视列表 + 右侧宽敞打分抽屉」交互升级

- 在 [Primitives.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/components/ui/Primitives.tsx) 新增通用组件：
  - `SlideDrawer`：支持 `Esc`/遮罩关闭、标题与即时汇总徽章、滚动体与固定操作底栏的右侧滑出大抽屉；
  - `ScoreStepper`：高度 `h-11`（`44px`）大号数字步进器（`[-]` / 居中大号输入 / `[+]` + 快捷数值/满分按钮）。
- **`/preservice` 重塑**：主表收敛为 **6 列无横向滚动**（学员、积分/门槛、功底测、带教重点摘要、阶段观察、操作），点击 **「打分与评价」** 打开右侧 `SlideDrawer`，内含宽敞 `ScoreStepper` 网格、一键全满分、完整重点标签与多行评语框，底部提供 **「← 上一位」「保存并关闭」「保存并切下一位 →」**。
- **全站打分输入框同步放大**：`/onboarding-camp` 赛课展课分/磨服分与积分输入、`/final-exam` 评委打分按钮与签号输入、`/teachers/[id]` 转正转化分/日常分与业务月报数字框、`/mentor` 带教评分统一提升至 `≥ 40px` 舒适尺寸。
