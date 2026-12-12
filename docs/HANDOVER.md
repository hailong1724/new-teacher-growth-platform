# 新教师成长管理平台（New Teacher Growth Platform）整体技术与业务交接文档

> **交付版本**：`v2.0`（已完成基线 Phase 0–2 + 组织对齐与业务重构 Stage 1–5）  
> **适用范围**：素养智学部新师全生命周期管理（招聘入库 → 职前培训营 → 终试与四级录用审批 → 入职后岗前培训营《FY27 笃行·蓄力》 → 带教试用期 → 独立阶段 / 离职复盘）  
> **当前定位**：本地研发与全链路验收阶段（默认使用 SQLite `prisma/dev.db`；未接入生产实盘数据，严禁未经生产上线检查清单直接投入真实业务试运行）

---

## 1. 项目定位与阶段演进总览

本平台面向素养智学部「**双语故事、宝贝素养、科学素养、人文素养**」四条核心教学项目线，将原本分散在招聘 Excel、163 邮件多方抄送、腾讯文档抽签表与线下群沟通的新师培养动作收拢为统一、分权、可追溯的数据闭环。

### 1.1 技术栈清单

| 层级 | 选型与版本（依据 `package.json`） | 说明 |
| --- | --- | --- |
| 全栈框架 | `next` (`^15.3.2`) · App Router + TypeScript (`^5.8.3`) | React `^19.1.0`，前后端同构与 API Route Handlers |
| 数据库与 ORM | `prisma` & `@prisma/client` (`^6.6.0`) | 默认 SQLite，内置 `scripts/switch-db-provider.mjs` 一键切换 PostgreSQL |
| 样式与动效 | `tailwindcss` (`^4.1.6`) + `framer-motion` (`^14.14.0`) + `lucide-react` | `PageWrapper` / `ModalPortal` / `ScoreRing` 等统一原语 |
| 图表与导入导出 | `recharts` (`^2.15.3`) + `xlsx` (`^0.18.5`) | 雷达图、折线图、多维交叉归因及 Excel 导入导出 |
| 鉴权与存储 | 自研 HMAC-SHA256 Session Cookie + 可配置 Header SSO + 本地/COS 存储 | 密码与敏感数据脱敏、操作审计留痕 |

### 1.2 阶段交付矩阵

| 阶段 | 核心目标 | 关键产物 |
| --- | --- | --- |
| **基线 v1.1** | 全档案库、GPI PDF 上传解析、双盲终试、导师分配与两段式催办、5 步锁死转正、人才归因分析、匿名求助工单、Webhook 推送 | 见 [SYSTEM_BLUEPRINT.md](./SYSTEM_BLUEPRINT.md) |
| **Stage 1** | **14 类真实组织架构角色与 RBAC 校准**：规范 4 个项目、双角色/多项目归属、解锁导师当评委可选项、收回导师月报编辑权、主管/专员分级、转正升级复核（`待复核`） | `domain.ts`、`rbac.ts`、`auth.ts`、`probation/route.ts` |
| **Stage 2** | **职前训练营模块化重构 + CRUD**：培养方案模板（标准开营版 / 精简直通免门槛版）、期次 CRUD、多轮次报名 `PreServiceEnrollment`、误拉撤回、清空误录、在线心得与请假 | `preservice/templates/route.ts`、`cohorts/route.ts`、`preservice/route.ts`、`/preservice`、`/my-growth` |
| **Stage 3** | **终试重构与四级一票否决录用引擎**：抽签组别字典化、开考前重置抽签、评委删改本人打分、Gate 1–4 审批引擎（含二培回流上限与偶发跨项目接收旁路） | `lib/admissions.ts`、`api/admissions/route.ts`、`/admissions`、`/final-exam` |
| **Stage 4** | **入职后岗前培训模块《FY27 笃行·蓄力》（P1–P5）**：4 日课表与幂等签到积分、周末入班听课任务流、个人/战队积分榜、5 类商品（含 PASS 卡与圆姐 1v1 门槛校验）兑换/撤销、8+7 分钟结营赛课及转正参考联动 | `api/onboarding-camp/route.ts`、`/onboarding-camp`、`/teachers/[id]` 转正参考卡 |
| **Stage 5** | **全站剩余 5 项 CRUD 补齐与安全并发加固**：导师编辑/安全删除、带教日志 24 小时本人/特权修订删除、月度指标误录删除、离职记录修改/撤销恢复账号、追踪指标编辑；全接口引入事务锁与越权防刷校验 | `api/mentors/route.ts`、`api/mentorship/route.ts`、`api/teachers/[id]/route.ts`、`api/analytics/metrics/route.ts` |

---

## 2. 全生命周期业务流程与状态机

```mermaid
flowchart LR
    WaitCamp["待入营"] -->|"批量分班 / 撤回入营"| PreCamp["职前培训中"]
    PreCamp -->|"爽约 / 退营 / Gate 1 否决"| PreDrop["职前淘汰"]
    PreDrop -->|"主管恢复误标"| PreCamp
    PreCamp -->|"Gate 1 培训师拍板: 二培"| Retrain["二培待分班池"]
    Retrain -->|"师训再分班 (受 maxRetrainRounds 限制)"| PreCamp
    PreCamp -->|"Gate 1 通过 + 跨项目建议"| CrossConfirm["跨项目待接收"]
    CrossConfirm -->|"目标项目主管不接收"| PreCamp
    CrossConfirm -->|"目标项目主管接受"| DirGate["待总监审批 (Gate 2)"]
    PreCamp -->|"Gate 1 通过 (本项目)"| DirGate
    DirGate -->|"二培"| Retrain
    DirGate -->|"一票否决"| PreDrop
    DirGate -->|"通过"| HrGate["待人力核验 (Gate 3)"]
    HrGate -->|"核验备注 / 退回补资料"| HrGate
    HrGate -->|"人力主管提交"| PrinGate["待校长终审 (Gate 4)"]
    PrinGate -->|"二培"| Retrain
    PrinGate -->|"一票否决"| PreDrop
    PrinGate -->|"通过"| OnboardWait["待入职"]
    OnboardWait -->|"办理入职(进岗前营) / 营期入营联动"| Camp["岗前培训中 (FY27 P1-P5)"]
    OnboardWait -->|"办理入职(直入带教)"| Prob["项目试用期"]
    Camp -->|"结营转入带教"| Prob
    Prob -->|"导师提交"| WaitSup["转正: 待主管审批"]
    WaitSup -->|"退回重评"| Prob
    WaitSup -->|"常规主管同意"| Indep["独立阶段 (已锁定)"]
    WaitSup -->|"延期/终止/含客诉升级"| EscReview["待复核 (经理/教管/总监)"]
    EscReview -->|"确认延期"| Prob
    EscReview -->|"确认转正"| Indep
    EscReview -->|"确认终止试用"| ChurnOut["试用期淘汰 / 离/退档"]
    Prob -->|"离职登记"| ChurnOut["短期离职 / 常规离职 / 试用期淘汰"]
    ChurnOut -->|"撤销离职并恢复账号"| Prob
```

### 关键流转约束
1. **二培上限保护**：`SystemConfig.maxRetrainRounds` 默认 `1`。当 `trainingRound > maxRetrainRounds` 时，Gate 1 / Gate 2 / Gate 4 不允许再选「二培」，仅可执行「通过」或「不通过」。历轮 `PreServiceEnrollment` 与 `FinalExamRecord`、`AdmissionApproval` 均按轮次完整保留。
2. **Gate 3 人力核验边界**：不设一票否决。专员（`hr_specialist`）可录入「核验备注」与标记「退回补资料」，仅招聘主管（`hr_lead`）可执行「核验通过并提交校长」。
3. **转正升级复核（`待复核`）**：普通项目主管提交的结论不为「同意转正」，或当月存在客诉记录（`teachingComplaints + serviceComplaints > 0`）时，自动进入 `待复核`，须由项目经理、教学管理中心经理或总监执行 `manager_review` 复核锁定。
4. **岗前营刚性约束**：`OnboardingEnrollment` 出勤签到每日首次签完幂等 `+5` 分（基于 `OnboardingPointLog.uniqueKey`）；`圆姐 1v1 指导` 强制要求累计总积分 `>= 90` 且可用积分 `>= 30`；`PASS 卡`（`pass_card`）与 `yue_1v1` 禁止有效期内重复兑换，且并发操作由数据库写锁事务串行化保护。

---

## 3. 系统页面与 API 路由全景索引

### 3.1 前端页面路由（16 个主路由）

| 路由 | 页面名称 | 核心功能 | 主要访问角色 |
| --- | --- | --- | --- |
| `/login` | 登录页 | 账号密码登录、`ENABLE_DEMO_ACCOUNTS=true` 时提供真实组织架构快登列表 | 全部人员 |
| `/` | 角色自适应工作台 | 按角色与兼任身份动态切换：总览/审批待办、项目待复核、导师调度、师训运营、培训师打分、HR 待入职清单 | 除 `sys_admin` / `mentor` / `new_teacher` 外的管理与支持角色 |
| `/teachers` | 新师档案库 | 多条件筛选、新建建档（自动开新师账号）、GPI/面试 PDF 解析与下载 | 全体内部员工（按行级作用域过滤） |
| `/teachers/[id]` | 新师全生命周期详情 | ①基础信息（含离职修改/撤销）②北森 GPI 与多维雷达 ③职前与四级审批轨迹 ④导师带教与月度业务数据 CRUD ⑤五步锁死转正审批与岗前表现参考 | 全体有权访问该档案人员 |
| `/preservice` | 职前训练营工作台 | 4 Tab：动态评分（清空误录/特批）、分班与二培回流池（撤回/调期/退营/恢复）、心得与请假在线审阅、期次与方案模板 CRUD | 师训、培训师、教管、总监、HR |
| `/final-exam` | 终试抽签与评委打分 | 动态抽签组别、分组抽签与开考前重置、顺位微调、盲评打分（删改本人未定稿评分）、Gate 1 培训师拍板、Excel 导出 | 评委、培训师、师训、项目主管/经理 |
| `/admissions` | 四级录用审批工作台 | 7 视图：`待培训师拍板`、`跨项目待接收`、`待总监审批`、`待人力核验`、`待校长终审`、`二培待分班池`、`审批留痕`，支持批量「通过」与决策包一屏阅览 | 培训师、项目主管/经理、总监、人力、校长、教管、师训 |
| `/onboarding-camp` | 岗前训练营（FY27 P1–P5） | 5 Tab：P1 4 日课表与考勤、P2 周末入班听课与心得确认、P3 个人/战队积分榜与流水、P4 积分商城兑换与撤销、P5 8+7 结营赛课评分与奖项 | 师训、导师、教管、导师主管、总监、项目线、新教师 |
| `/mentors` | 导师资源与调度台 | 待分配新师指派、导师库编辑与安全删除、两段式超期催办（前 4 周 / 第 5 周起）、教研/风控亮灯预警解除 | 导师主管、项目主管/经理、教管、总监 |
| `/mentor` | 导师带教工作台 | 我带教的新师清单（含 `岗前培训中`）、磨课/督课提交、24 小时内本人修订/删除记录、新师自打卡提问回复 | 带教导师（含兼任导师的培训师） |
| `/my-growth` | 新师移动端成长中心 | 职前阶段：四级审批进度条 + 心得/请假在线提交；岗前营：积分/PASS 卡快捷卡；带教期：一键自打卡、匿名/实名适应求助与能力雷达 | 新教师（`new_teacher`） |
| `/analytics` | 人才归因与洞察中心 | GPI 三维与离职/转正对照分析、多维组合追踪标签创建/编辑/删除、匿名求助工单汇总、Excel 导出 | 总监、校长、教管、项目线、HR、师训、导师主管 |
| `/settings` | 系统治理概览入口 | 系统配置子页导览 | 具备配置或治理权限角色 |
| `/settings/rbac` | 角色与权限矩阵 | 14 类角色 × 四大分类权限开关管理与安全红线锁定展示 | 系统管理员（`sys_admin`） |
| `/settings/users` | 员工账号管理 | 24+ 账号新增/编辑、多角色 & 多项目复选、关联新师/导师档案、禁用与重置密码 | 系统管理员 / 授权管理 |
| `/settings/rules` | 业务规则与 Webhook 配置 | 转正权重、督办天数、短离窗口、二培上限 `maxRetrainRounds`、项目/抽签组别/28+校区字典、企微/钉钉 Webhook 测试与投递日志 | 配置管理员 |
| `/settings/import` / `/settings/audit` | 批量导入 & 审计日志 | Excel 批量导入；敏感 GPI 查看审计与全局配置变更审计查看 | 授权角色 |

### 3.2 后端 API 路由清单（28 个 Route Handlers）

| 分组 | 路由 | 支持方法与核心能力 |
| --- | --- | --- |
| **认证与权限** | `/api/auth/login` · `/api/auth/logout` · `/api/auth/me` · `/api/auth/password` | 会话登录/登出、Header SSO 透传、个人改密、`ENABLE_DEMO_ACCOUNTS` 演示列表 |
|  | `/api/rbac` · `/api/users` · `/api/config` · `/api/audit` | 14 角色权限矩阵读写（校验 `LOCKED_ON`/`LOCKED_OFF`）、多角色账号 CRUD、业务字典规则、双审计日志查询 |
| **新师主档** | `/api/teachers` · `/api/teachers/[id]` | 列表检索与建档（`POST` 自动开新师号）；档案修改、GPI 补录、入职 `onboard`、月度指标 `upsert_metrics`/`delete_metrics`、离职 `churn`/`update_churn`/`revert_churn`、误建删除 |
|  | `/api/files` · `/api/files/upload` · `/api/files/parse-gpi` · `/api/import` | PDF 原件上传/鉴权下载预览、北森 GPI/面试表结构化解析、Excel 批量导入 |
| **职前与录用** | `/api/preservice/templates` · `/api/cohorts` · `/api/preservice` | 方案模板 CRUD；期次 CRUD（空班删）；动态打分、清空误录、批量入营/撤回/调期/爽约/退营/恢复/特批、在线心得与请假审批 |
|  | `/api/final-exam` · `/api/admissions` | 抽签锁定与重置、顺位微调、盲评提交与删除本人未定稿评分、跨项目接收确认；Gate 1–4 审批队列与单个/批量提交 |
| **岗前与带教** | `/api/onboarding-camp` | FY27 岗前营 P1–P5 全栈接口（建营、入营、幂等签到、积分增删、商品兑换/撤销、听课任务与心得确认、赛课打分/删除） |
|  | `/api/mentors` · `/api/mentors/assign` · `/api/mentorship` · `/api/probation` | 导师 CRUD（含改名联动与安全删除校验）、导师分配、带教日志提交/24h内编辑删除/解除预警/回复打卡、5 步锁死转正 + `待复核` 升级 + 留痕解锁 |
| **分析与通知** | `/api/analytics` · `/api/analytics/metrics` · `/api/support-tickets` · `/api/notifications` | 多维指标归因分析、自定义追踪标签 CRUD、保密/全匿名求助工单、站内通知与企微/钉钉 Webhook 推送 |

---

## 4. 14 类真实组织角色、RBAC 红线与种子账号速查

系统收敛并规范为 **4 个业务项目**：`双语故事`、`宝贝素养`、`科学素养`、`人文素养`。  
支持用户同时持有多个角色（如 `杜伊婷 = ["project_supervisor", "project_manager"]`，`祁琪`/`宋晓滢 = ["trainer", "mentor"]`）与多个项目范围，鉴权采取**多角色权限并集 + 项目并集过滤**。

### 4.1 角色范围与安全红线

- **全局数据视角（`GLOBAL_SCOPE_ROLES`）**：`sys_admin`、`principal`、`director`、`teaching_center_mgr`、`hr_lead`、`hr_specialist`、`training_lead`、`training_specialist`、`mentor_supervisor`
- **项目级隔离角色**：`project_manager`、`project_supervisor`、`trainer` 严格按 `projectsJson` 隔离（`mentor` 仅看本人名下带教新师；`new_teacher` 仅看本人）
- **核心硬约束（`LOCKED_ON` / `LOCKED_OFF`）**：
  - 导师（`mentor`）与新教师（`new_teacher`）**永久禁止**查看北森 GPI 原值与敏感风险标签（`view_sensitive_gpi` 锁死关闭），且**永久禁止**管理岗前营与修改月度指标（`manage_onboarding_camp`、`manage_metrics` 锁死关闭）；
  - 解锁已锁定转正单（`unlock_locked_records`）仅限 `sys_admin`、`director`、`teaching_center_mgr`；
  - 匿名求助工单正文中不会透出任何提交者姓名与关联 ID，且禁止通过单人档案页面反查匿名记录。

### 4.2 本地种子演示账号表（24 人，默认密码均为 `123456`）

> 以下账号由 `prisma/seed.ts` 生成，**仅用于本地开发与内测验证**。

| 账号（`username`） | 姓名 | 角色（`roles`） | 管辖项目（`projects`） | 部门与职责定位 |
| --- | --- | --- | --- | --- |
| `admin` | 系统管理员 | `sys_admin` | 全局 | 权限矩阵、账号与系统治理 |
| `maochengyi` | 毛成轶 | `principal` | 全局 | 校长 · Gate 4 终审与一票否决 |
| `peiweisen` | 裴维森 | `director` | 全局 | 素养智学部总监 · Gate 2 审批、复核锁定与全局数据 |
| `yueyuanyuan` | 岳圆圆 | `teaching_center_mgr` | 全局 | 教学管理中心经理 · 异常处理、转正复核、1v1 指导 |
| `sunfengyu` | 孙凤宇 | `project_manager` | 全部 4 个素养项目 | 素养项目经理 · 跨项目/升级转正复核 |
| `duyiting` | 杜伊婷 | `project_supervisor`, `project_manager` | 科学素养、宝贝素养 | 科学项目主管 + 低幼与科学项目经理（双角色） |
| `lisiqi` | 李思齐 | `project_supervisor` | 双语故事 | 双语故事项目主管 |
| `wangxue` | 王雪 | `project_supervisor` | 宝贝素养 | 宝贝素养项目主管 |
| `luyi` | 鲁艺 | `project_supervisor` | 人文素养 | 人文素养项目主管 |
| `wangxinrui` | 王欣蕊 | `hr_lead` | 全局 | 人力招聘主管 · Gate 3 提交校长、离职处理 |
| `hanzhiqing` | 韩芷晴 | `hr_specialist` | 全局 | 人力招聘专员 · 建档、入职、Gate 3 核验备注/补资料 |
| `yundan` | 贠丹 | `training_lead` | 全局 | 新师培训主管 · 模板 CRUD、删空班、重抽、特批与淘汰恢复 |
| `fuxin` | 付鑫 | `training_specialist` | 全局 | 师训专员 · 期次管理、批量入营、考勤、岗前营统筹 |
| `mayuwei` | 马钰薇 | `mentor_supervisor` | 全局 | 新师导师主管 · 导师库 CRUD、分配与两段超期督办 |
| `lizhuang` | 李壮 | `trainer` | 双语故事 | 双语故事培训师 · 职前打分与 Gate 1 拍板 |
| `gaoleran` | 高乐然 | `trainer` | 宝贝素养 | 宝贝素养培训师 · 职前打分与 Gate 1 拍板 |
| `qiqi` | 祁琪 | `trainer`, `mentor` | 科学素养 | 科学素养培训师 + 带教导师（双角色） |
| `songxiaoying` | 宋晓滢 | `trainer`, `mentor` | 人文素养 | 人文素养培训师 + 带教导师（双角色） |
| `ganwenhui` | 甘文慧 | `mentor` | 宝贝素养 | 宝贝素养带教导师 |
| `chenmeishan` | 陈美珊 | `mentor` | 宝贝素养 | 宝贝素养带教导师 |
| `wangxinyu` | 王新宇 | `mentor` | 宝贝素养 | 宝贝素养带教导师（可在 `/settings/rbac` 按需开启 `judge_final_exam`） |
| `liujiayi` | 刘嘉翼 | `mentor` | 双语故事 | 双语故事带教导师（带教 `林晓晴`） |
| `linxiaoqing` | 林晓晴 | `new_teacher` | 双语故事 | 在训/试用期新师（含岗前营 95 分、PASS 卡及求助示例） |
| `liuwenjing` | 刘文静 | `new_teacher` | 宝贝素养 | 职前培训中新师（含心得提交与请假申请示例） |

---

## 5. 数据模型与核心事务约束（25 张 Prisma 模型）

- **组织与权限**：`User`、`SystemConfig`、`ConfigAuditLog`、`SensitiveAuditLog`、`Notification`、`WebhookDeliveryLog`
- **职前训练与四级审批**：`PreServiceTemplate`、`Cohort`、`TeacherProfile`、`AssessmentRecord`、`PreServiceScore`（兼容快照）、`PreServiceEnrollment`（`${teacherId}_${cohortId}_${round}` 多轮记录）、`PreServiceSubmission`（培训心得）、`LeaveRequest`（请假）、`FinalExamRecord`、`AdmissionApproval`（不可变 4 关口审批流）
- **岗前训练营（Stage 4）**：`OnboardingCamp`、`OnboardingEnrollment`（`${campId}_${teacherId}`）、`OnboardingPointLog`（`uniqueKey? @unique` 幂等防刷）、`OnboardingRedemption`、`ObservationTask`、`ContestScore`（`[campId, teacherId, judgeName]` 联合唯一）
- **带教、转正与归因**：`MentorProfile`、`MentorAssignmentLog`（`toMentor` 设为 `onDelete: SetNull` 保留历史调度审计）、`MentorshipLog`（含 `authorId` 支持 24h 归属校验）、`TeachingMetrics`、`ProbationReview`、`ChurnRecord`、`TeacherSupportTicket`、`SavedAnalyticsMetric`

---

## 6. 环境配置、常用命令与上线前必查清单

### 6.1 环境变量（参见 `.env.example`）

| 变量名 | 默认值（开发） | 生产环境要求 |
| --- | --- | --- |
| `DATABASE_URL` | `"file:./dev.db"` | 切换为 PostgreSQL 连接串并启用定时备份 |
| `SESSION_SECRET` | `"ntgp-dev-session-secret-..."` | **必须替换为 >=32 位强随机密钥** |
| `SSO_ENABLED` / `SSO_USER_HEADER` / `SSO_EMAIL_HEADER` | `"true"` / `"x-sso-user"` / `"x-sso-email"` | 按网关实际注入 Header 配置；未走可信反代请置 `SSO_ENABLED="false"` 防 Header 伪造 |
| `STORAGE_PROVIDER` / `STORAGE_LOCAL_DIR` / `COS_*` | `"local"` / `"./data/uploads"` | 容器化多副本部署须切换 `STORAGE_PROVIDER="cos"` 并配置腾讯云 COS 参数 |
| `ENABLE_DEMO_ACCOUNTS` | `"false"` | **生产环境必须严格保持 `"false"`**，禁止泄露登录列表与默认口令 |

### 6.2 本地常用运维命令

```bash
# 1. 安装依赖并同步数据库 Schema + 写入 14 角色全量种子数据
npm install
npx prisma db push && npm run db:seed

# 2. 启动开发服务
npm run dev

# 3. 全量类型检查与生产构建
npx tsc --noEmit && npm run build

# 4. 切换数据库驱动（SQLite <-> PostgreSQL）
npm run db:provider:postgres   # 修改 prisma/schema.prisma datasource 为 postgresql
npm run db:provider:sqlite     # 切回本地 sqlite
```

### 6.3 生产上线前必做检查清单
1. **认证与入口防护**：关闭 `ENABLE_DEMO_ACCOUNTS`，设置高强度 `SESSION_SECRET`，全量修改或替换默认 `123456` 初始密码；若未置于企业统一身份认证网关之后，务必设置 `SSO_ENABLED="false"`。
2. **数据库迁移策略**：切至 PostgreSQL 后使用正式迁移流程与每日快照备份，**严禁在生产库运行 `--force-reset` 或 `npm run db:seed`**（种子脚本含全表清空逻辑）。
3. **文件与通知**：生产环境接入 COS 对象存储，并在 `/settings/rules` 配置企微/钉钉群机器人 Webhook 地址后点击「测试推送」验证连通性。

---

## 7. 验证状态与关联文档索引

### 7.1 当前代码库已通过的验收验证
- **静态检查与编译构建**：`npx tsc --noEmit && npm run build` 退出码 `0`（47 个页面与全部 API 路由构建无报错）。
- **自动化端到端测试与安全回归**：
  - `e2e_stage1_3.mjs`（覆盖 14 角色 RBAC、模板/期次 CRUD、分班/撤回/清空/恢复、心得请假、抽签重置、4 关口录用、二培上限与转正 `待复核`）—— **全通过**；
  - `e2e_stage4_5.mjs`（覆盖岗前营 P1–P5 全部业务、5 项 Stage 5 CRUD，以及非法 `dayKey` 400、重复兑 PASS 卡 400、越权建听课 403、重复确认 400、新师自打卡篡改分数 403、未转正撤离职到独立阶段 400 等安全防线）—— **全通过**。
- **跨模型代码审计与浏览器实机巡检**：已完成 Pro 模型安全审计与全量并发/权限加固，并在浏览器中完成 `yundan`（`/onboarding-camp` 5 Tab）、`mayuwei`（`/mentors` 编辑/删除）、`wangxinrui`（转正参考卡与离职修改/撤销）0 报错实机验收。

### 7.2 关联设计文档
- [职前培训、四级审批与 14 角色组织方案（Stage 1–5 权威设计）](./PRESERVICE_AND_ORG_DESIGN.md)
- [系统总体架构与基线能力蓝图（Phase 0–2 / v1.1）](./SYSTEM_BLUEPRINT.md)
- [下阶段迭代与历史规划路线图](./ROADMAP.md)
