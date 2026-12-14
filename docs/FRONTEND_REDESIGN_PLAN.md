# 前端视觉与交互重塑计划（温润萌芽 · 青墨专注）

> 本文档为新教师成长管理平台（素质素养事业线）前端重塑设计方案与实施蓝图，已在 `/grill-me` 需求对齐中确认全部 6 项核心决策。

---

## 1. 审美定调与设计原则

### 1.1 整体气质：「温润灵动的素养教育风」
- **文化隐喻**：紧扣素养教育与平台「播种 · 破土 · 含苞 · 绽放」的四阶成长脉络，去除机械冰冷的硬白块与灰框线。
- **视觉性格**：
  - **管理侧 & 数据分析侧**：温和可信赖的纸感基底、克制的圆角与呼吸感留白、清晰的 Bento 非对称信息层级、精致的悬停与点击反馈。
  - **新师端 & 训练营端**：适度活泼轻快，用手工生长路径插画、温和的正向鼓励微动效与高质感表单控件，陪伴新师平稳度过融入期。
- **零重型外部依赖**：保持 `package.json` 零新增外部 UI 库依赖，基于现有 Tailwind CSS v4、Framer Motion、Lucide React、Recharts 与现代原生 HTML/CSS（Progressive Enhancement）自研高内聚组件基座 `src/components/ui/*`。

---

## 2. 双主题全链路语义化 Token 体系

整合原有 5 套仅覆盖侧栏与主按钮的半吊子主题，收敛为 **2 套全链路强耦合 CSS 变量主题**（覆盖画布、表面、边框、文字、功能色、图表色、侧栏、顶栏与聚焦环）：

| 主题 Key | 主题名称 | 适用心境 | 核心色彩与氛围 | 历史配置向后兼容映射 |
| :--- | :--- | :--- | :--- | :--- |
| `sprout`（默认） | **温润萌芽** | 日常育人 · 暖调教育 | 暖米纸画布 `#faf8f3` · 松石青绿 `#0f766e` · 生机翠绿 `#059669` · 琥珀点缀 `#d97706` · 浅暖编织侧边栏 | `aurora` / `academy` / `forest` → `sprout` |
| `ink`（备选） | **青墨专注** | 理性分析 · 办公阅读 | 清透冷白画布 `#f5f7fb` · 深海青墨 `#1e40af` / `#2563eb` · 青绿辅助 `#0d9488` · 深曜石青墨侧边栏 | `linear` / `executive` → `ink` |

### 现代 Web 样式与无障碍底线
- **安全混色**：统一使用 `color-mix(in oklab, ...)`（禁用 `in oklch` 混入灰白中性色，避免低彩度下色相偏移偏粉问题）。
- **弹簧缓动降级**：CSS `linear(...)` 弹簧曲线前必须先声明 `transition-timing-function: ease-out;` 兜底，非必要动效严格包裹于 `@media (prefers-reduced-motion: no-preference)`。
- **原生增强 `<select>`**：`.select-refined` 提供一致定制箭头与焦点环，并在 `@supports (appearance: base-select)` 下渐进启用 `::picker(select)` / `option::checkmark`，保留 `<label>` / `aria-label` / `<optgroup>` 原生语义。
- **顺滑 `<details>` 折叠**：`.disclosure-refined` 使用 `interpolate-size: allow-keywords` 与 `details::details-content` 过渡，禁止在 `<summary>` 内放置 `h1`–`h6` 标题，箭头紧邻标签放置。
- **可访问对比度与高对比兼容**：文本对比度 ≥ 4.5:1，控件边界与 `:focus-visible` 聚焦环 ≥ 3:1；状态表达不依赖单一色彩（WCAG 1.4.1）；保留 `@media (forced-colors: active)` 显式边框兜底。
- **移动端横向滑轨**：`.snap-strip` 启用 `scroll-snap-type: x mandatory` 与 `scroll-snap-align: start`。

---

## 3. 零依赖基础组件与插画库 (`src/components/ui/*`)

| 模块 | 导出能力 | 核心设计 |
| :--- | :--- | :--- |
| [MotionPrimitives.tsx](file:///Users/shuangci/Desktop/kt-新教师-gemini/src/components/ui/MotionPrimitives.tsx) | `PageWrapper`, `StaggerGrid`, `StaggerItem`, `AnimatedNumber`, `ScoreRing`, `ModalPortal`, **`CelebrateBurst`** | `ScoreRing` 与 `ModalPortal` 接入语义主题变量；新增轻量庆祝粒子微动效 `CelebrateBurst`（尊重 `prefers-reduced-motion`） |
| `Primitives.tsx`（新建） | `SegmentedTabs`, `BentoCard`, `SmoothDisclosure`, `InfoTip`, `TactileCheckbox`, `SelectField`, `StatusBadge`, `EmptyState` | `layoutId` 弹簧滑动分段切换；`InfoTip` 替代大段灰字统计口径说明（支持 Esc/点击外部关闭、视口安全不溢出）；柔和圆角选中态与定制复选框 |
| `Illustrations.tsx`（新建） | `SproutGrowthPath`, `WelcomeCampusIllustration`, `EmptyGardenIllustration`, `AllCaughtUpIllustration`, `CompassIllustration` | 主题 CSS 变量驱动的轻量化内联 SVG 插画；四阶「播种 → 破土 → 含苞 → 绽放」成长路径图 |

---

## 4. 七大核心阵地重塑蓝图

1. **登录与激活页 (`/login`)**：由孤立居中白卡升级为桌面双栏叙事布局（左侧「播种 · 破土 · 含苞 · 绽放」教育画卷与 `WelcomeCampusIllustration`，右侧精致交互卡片 + 顶部紧凑主题切换）。
2. **全局外壳 (`AppShell` & `ThemeSwitcher`)**：彻底消除顶栏按钮、角标、通知弹窗内的硬编码 `indigo-*`/`slate-*` 割裂感；统一两套语义主题；空通知/空待办切换为插画态。
3. **分角色工作台 (`/`)**：`ExecutiveBoard` 打破四等分矩形栏为非对称 Bento 布局；升级留存率 SVG 曲线（贝塞尔平滑曲线 + 梯度面积填充 + 脉冲高亮节点 + 差值徽标）；`ProjectBoard` / `DevelopmentBoard` / `CareerBoard` / `page.tsx` 接入 `SegmentedTabs`、`SelectField`、`InfoTip` 与 `EmptyState`。
4. **新师成长主页 (`/my-growth` & `AdaptationCheck` & `GrowthPlan`)**：顶部嵌入 `SproutGrowthPath` 四阶成长路径；每日打卡与完成六项课前自检触发 `CelebrateBurst`；`TactileCheckbox` 升级清单勾选；自适应暖色系工作适应回访与成长目标时间线。
5. **导师工作台 (`/mentor` & `PracticePanel` & `GrowthTrajectory` & `CapabilityOverview` & `GrowthAssistant` & `ObservationFields`)**：移动端学员横向 `.snap-strip` 滑动卡；快录快捷标签转为温润胶囊筹码；五阶上岗节点升级为连贯进度条；语音听写按钮增加录制脉搏提示。
6. **人才分析三栏 (`/analytics` & `RetentionMatrix` & `CohortComparisonPanel` & `ResearchCenter`)**：`SegmentedTabs` 三栏切换；Recharts 图表配色与 Tooltip 接入语义变量；留存矩阵基于 `color-mix(in oklab, var(--brand-color) ...)` 呈现主题协同热力图；大段统计口径说明统一收敛至 `?` `InfoTip`。
7. **职前与岗前训练营 (`/preservice` & `/onboarding-camp`)**：为「FY27 笃行·蓄力」打造「播种/破土/含苞/绽放」四日成长步进条与积分/兑换 Bento 卡片；重塑职前培训评分矩阵、分班与审批流转界面的可读性与精致度。

> 其余长尾页面（`/teachers`、`/teachers/[id]`、`/final-exam`、`/admissions`、`/mentors`、`/settings/*`）通过向后兼容的 CSS 变量与基础样式类无缝继承全新视觉底座。

---

## 5. 分阶段多 Agent 并发调度 (`/local-agent-dispatch`) 与验收标准

- **Stage 1（Foundation · 单 Worktree `feat/ui-foundation` → `codex`）**：完成 `globals.css`、`ThemeContext`、`ThemeSwitcher`、`MotionPrimitives`、`Primitives`、`Illustrations`、`AppShell`、`login/page.tsx`，通过单元测试与 `tsc --noEmit` 后合并入 `main`。
- **Stage 2（三路零重叠并发 Worktrees，基于 Stage 1 HEAD 分叉）**：
  - Track 2A (`claude` `menshen/glm-5.3`)：`my-growth` + `mentor` + 带教观察/成长计划共享组件
  - Track 2B (`codex` `gpt-6.3-astra`)：`page.tsx` + `dashboard/*` + `analytics/*`
  - Track 2C (`dsh` `glm-5.3`)：`preservice/page.tsx` + `onboarding-camp/page.tsx`
- **合并与全量验收门禁**：
  1. 严格白名单审计 + `tsx --test tests/*.test.ts`（78/78）+ `tsc --noEmit` + `npm run build` + `node tests/dashboard-flow.mjs`（25/25 E2E 回归全过）。
  2. 跨模型审查：`codex exec review --base <BASE_SHA>` 排查视觉回归、对比度、无障碍语义与 `color-mix` 合规性。
  3. 真实浏览器双主题验证：桌面 (`1440x900`) 与移动端 (`390x844`) 实测「温润萌芽」与「青墨专注」切换效果、零控制台错误、零横向溢出。
