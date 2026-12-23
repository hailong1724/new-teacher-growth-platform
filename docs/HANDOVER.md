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
| 数据库与 ORM | `prisma` & `@prisma/client` (`^6.6.0`) | 本地默认 SQLite；PostgreSQL 发布用独立构建上下文与版本化初始迁移 |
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
    OnboardWait -->|"办理入职且已排入进行中岗前营"| Camp["岗前培训中 (FY27 P1-P5)"]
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
| `/my-growth` | 新师移动端成长中心 | 职前阶段：四级审批进度条 + 心得/请假在线提交；岗前营：积分/PASS 卡快捷卡；带教期：一键自打卡、自愿回访、匿名/实名适应求助与能力雷达 | 新教师（`new_teacher`） |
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

## 5. 数据模型与核心事务约束（37 张 Prisma 模型）

- **组织与权限**：`User`、`SystemConfig`、`ConfigAuditLog`、`SensitiveAuditLog`、`Notification`、`WebhookDeliveryLog`
- **职前训练与四级审批**：`PreServiceTemplate`、`Cohort`、`TeacherProfile`、`AssessmentRecord`、`PreServiceScore`（兼容快照）、`PreServiceEnrollment`（`${teacherId}_${cohortId}_${round}` 多轮记录）、`PreServiceSubmission`（培训心得）、`LeaveRequest`（请假）、`FinalExamRecord`、`AdmissionApproval`（不可变 4 关口审批流）
- **岗前训练营（Stage 4）**：`OnboardingCamp`、`OnboardingEnrollment`（`${campId}_${teacherId}`）、`OnboardingPointLog`（`uniqueKey? @unique` 幂等防刷）、`OnboardingRedemption`、`ObservationTask`、`ContestScore`（`[campId, teacherId, judgeName]` 联合唯一）
- **带教、转正与归因**：`MentorProfile`、`MentorAssignmentLog`（`toMentor` 设为 `onDelete: SetNull` 保留历史调度审计）、`MentorshipLog`（含 `authorId` 支持 24h 归属校验）、`TeachingMetrics`、`ProbationReview`、`ChurnRecord`、`TeacherSupportTicket`、`SavedAnalyticsMetric`

---

## 6. 环境配置、常用命令与上线前必查清单

### 6.1 环境变量（参见 `.env.example`）

| 变量名 | 默认值（开发） | 生产环境要求 |
| --- | --- | --- |
| `DATABASE_URL` | `"file:./dev.db"` | 发布运行时注入 PostgreSQL 连接串；迁移任务单独执行，定时备份另配 |
| `SESSION_SECRET` | `"ntgp-dev-session-secret-..."` | **必须替换为 >=32 位强随机密钥** |
| `SSO_ENABLED` / `SSO_USER_HEADER` / `SSO_EMAIL_HEADER` | `"true"` / `"x-sso-user"` / `"x-sso-email"` | 按网关实际注入 Header 配置；未走可信反代请置 `SSO_ENABLED="false"` 防 Header 伪造 |
| `STORAGE_PROVIDER` / `STORAGE_LOCAL_DIR` / `COS_*` | `"local"` / `"./data/uploads"` | 当前本地持久目录仅适合单实例验证；COS 未接通，多副本文件存储待验 |
| `ENABLE_DEMO_ACCOUNTS` | `"false"` | **生产环境必须严格保持 `"false"`**，禁止泄露登录列表与默认口令 |

### 6.2 本地常用运维命令

```bash
# 1. 仅限新建且可丢弃的本地 SQLite：安装依赖、同步 Schema、写入演示种子
npm install
npx prisma db push && npm run db:seed

# 2. 启动开发服务
npm run dev

# 3. 全量类型检查与生产构建
npx tsc --noEmit && npm run build

```

PostgreSQL 发布使用[独立构建上下文和版本化迁移](RELEASE_READINESS.md#10-postgresql-初始迁移与无数据发布制品2026-12-15)，不再用 `db:provider:*` 就地改写开发 schema，也不对发布数据库使用演示 seed。

### 6.3 生产上线前必做检查清单
1. **认证与入口防护**：关闭 `ENABLE_DEMO_ACCOUNTS`，设置高强度 `SESSION_SECRET`，全量修改或替换默认 `123456` 初始密码；若未置于企业统一身份认证网关之后，务必设置 `SSO_ENABLED="false"`。
2. **数据库迁移策略**：使用独立迁移任务；启用备份前验证恢复，**严禁在生产库运行 `--force-reset` 或 `npm run db:seed`**（种子脚本含全表清空逻辑）。
3. **文件与通知**：COS 读写、恢复与正式通知投递目前是上线前待验项。使用合成数据先验证；正式服务外发另行授权。

---

## 7. 验证状态与关联文档索引

### 7.1 当前代码库已通过的验收验证
- **静态检查与编译构建**：`npx tsc --noEmit && npm run build` 退出码 `0`（47 个页面与全部 API 路由构建无报错）。
- **自动化端到端测试与安全回归**：
  - `e2e_stage1_3.mjs`（覆盖 14 角色 RBAC、模板/期次 CRUD、分班/撤回/清空/恢复、心得请假、抽签重置、4 关口录用、二培上限与转正 `待复核`）—— **全通过**；
  - `e2e_stage4_5.mjs`（覆盖岗前营 P1–P5 全部业务、5 项 Stage 5 CRUD，以及非法 `dayKey` 400、重复兑 PASS 卡 400、越权建听课 403、重复确认 400、新师自打卡篡改分数 403、未转正撤离职到独立阶段 400 等安全防线）—— **全通过**。
- **跨模型代码审计与浏览器实机巡检**：已完成 Pro 模型安全审计与全量并发/权限加固，并在浏览器中完成 `yundan`（`/onboarding-camp` 5 Tab）、`mayuwei`（`/mentors` 编辑/删除）、`wangxinrui`（转正参考卡与离职修改/撤销）0 报错实机验收。

### 7.2 关联设计文档
- [访谈共识与验收清单](./PRODUCT_DECISIONS.md)（先核对工作适应、系统回访、权限、教学资源及自动报告的未完成项）
- [看板设计、带教交接与个人培养计划](./DASHBOARD_DESIGN.md)（2026-12-13，第 4 节说明统计口径，第 7–14 节说明工作台、上岗支持、个人轨迹、培养成效、双模型助手、跨月复盘、权限与自动回访）
- [职前培训、四级审批与 14 角色组织方案（Stage 1–5 权威设计）](./PRESERVICE_AND_ORG_DESIGN.md)
- [系统总体架构与基线能力蓝图（Phase 0–2 / v1.1）](./SYSTEM_BLUEPRINT.md)
- [下阶段迭代与历史规划路线图](./ROADMAP.md)

### 7.3 工作适应回访（2026-12-13）

本地已完成「我的成长」节点问答、个人记录、授权求助合并和结案复问。为避免增设岗位，仅在新师打开页面时询问，沿用保密处理团队。开发库已新增 AdaptationResponse 表和两个唯一索引，其他环境未部署。构建、类型检查、34 项单测、14 组接口回归及 390/1440 像素浏览器检查通过。下一步验证实际覆盖与工时，补接班准备、未回复处理与按接收人授权。试点天数见看板设计第 14 节。

### 7.4 留存和履职分析首版（2026-12-13）

经营驾驶舱 → 入职批次复盘增加固定样本分段对照、履职用时中位数和样本核对名单。月度矩阵新增 180 天。未来离职日期按待核对处理。指标定义与限制见[看板设计第 15 节](./DASHBOARD_DESIGN.md)。无数据库变更或新权限。构建、类型检查、37 项单测、14 组接口回归与 390/1440 像素浏览器检查通过。使用演示数据，未部署。本地记录覆盖核对见第 7.5 节。第 7.3 节的接班准备等功能暂缓，待真实需求验证。

### 7.5 教师群体共性研究（2026-12-13）

长期研究短离与转正后持续优异两类结果。见[数据生产审计与研究方案](./TEACHER_COHORT_AUDIT.md)。已只读核对建档、导入、培训、履职、审批和分析代码与开发库。19 条离职仅 1 条关联档案，2 人有效转正均在审批时获评优秀，无法作真实推断。缺全局历史时从下一批完整名单前瞻积累。阶段探索修正见第 7.6 节。访谈组合不可当成真实结论。

### 7.6 经营分析阶段对比（2026-12-13）

已在本地修正多维表、自动探索、GPI 对比、摘要和 Excel。详见[审计第 4 节](./TEACHER_COHORT_AUDIT.md)。当前阶段占比和固定天数留存分开使用。构建、类型检查、40 项单测、15 组接口回归、390/1440 像素浏览器与导出回读通过。测试覆盖样本不足及两组各 5 人的合成边界，不代表实际业务结果。未部署，无数据库变更。入职背景首版见第 7.7 节。

### 7.7 入职背景与结果对照（2026-12-13）

已去除新档案及候选人导入中专业类别、学校标签和毕业年的猜测值。首次办理入职时可核实背景。人才分析页新增 90 天内离开和转正时获评优秀对照，详见[研究方案第六节](./TEACHER_COHORT_AUDIT.md)。开发库 CareerEvent 已追加 4 个可空字段，无历史回填。其他环境需先同步表结构及 Prisma Client，未部署。构建、类型与 schema 检查、44 项单测、16 组接口回归、390/1440 像素合成对照及手机入职流程通过。月报及研究配置进展见第 7.8 节。真实人群结论尚无依据。

### 7.8 研究中心与业务月报（2026-12-14）

人才分析页已支持个人研究配置、6 类目标、观察窗口、分组和对照。月报手填和导入已区分缺失、无机会、实际零值，保护审批月份并开放有效转正次月后的记录。详见[研究方案第七节](./TEACHER_COHORT_AUDIT.md)。SQLite 开发库已备份、演练并同步 ResearchPlan 与 TeachingMetrics 可空字段和原始计数，8 条旧月报逐字段核对一致。未部署，其他环境先备份核对迁移并生成 Prisma Client。构建、类型检查、Prisma 校验、49 项单测、18 组隔离接口回归以及桌面和手机合成场景通过。真实月报归属及原数覆盖仍待核实，岗位观察见第 7.9 节。当前研究仅个人保存、手动运行，无真实群体结论。

### 7.9 六维带教观察与研究（2026-12-14）

导师新增带教观察，复用日常记录，按岗位和课型提示 6 类 11 项。成长页可展开证据，研究中心新增入职头 14 天分组和连续独立表现，口径与修订限制见[研究方案第八节](./TEACHER_COHORT_AUDIT.md)。无新增数据库变更，兼容旧配置。构建、类型检查、54 项单测、18 组隔离接口回归通过。390/1440 像素浏览器验证合成研究，手机端验证成长证据与导师无评分录入。未部署。真实观察覆盖、月报机会归属和跨批次差异移至上线后验证。时间窗口为试点设定，尚无真实群体结论。

### 7.10 上线前产品审计（2026-12-14）

见[上线前审计与验收条件](./RELEASE_READINESS.md)。本轮只做审计，未修改业务代码或部署。构建、类型、Prisma、54 项单测、18 组接口回归、7 角色 26 次页面检查通过。额外合成场景复现未达标仍可录用、重复分班清汇总分及入职后回退、未来离职提前停号、同名同日归档冲突。主管在途名单混入有遗留预警的离职人员。终试和重复分班修复见第 7.11 节。开通真实账号前仍需完成初始化和发布演练。暂不要求真实数据连续积累。

### 7.11 终试资格与职前分班（2026-12-14）

[上线审计第五节](./RELEASE_READINESS.md)记录 A、B 本地修复。统一按期次和轮次核验终试资格，分班按人事务处理，拒绝已入职等后续阶段回退。未设最低评委数，首轮无报名历史的旧档兼容汇总。生产构建、类型检查、57 项单测、20 组隔离接口回归和 Chrome 390/1440 像素的培训师首页、终试、录用、师训分班页面检查通过。未部署、未回填旧数据，无 schema 改动。离职和在途口径修复见第 7.12 节。

### 7.12 离职管理与留存（2026-12-14）

[上线审计第六节](./RELEASE_READINESS.md)记录 C、D 和 F 的离职部分。正式归档按教师 ID，未来离职不予登记或更正。历史导入支持固定来源编号，未关联记录仅作历史统计。项目主管在途和离职遗留分列。生产构建、类型检查、58 项单测、23 组隔离接口回归、390/1440 像素浏览器检查与 git diff --check 通过。未部署、无 schema 改动或历史回填。F 的月报审批部分见 7.13。E 见 7.14，正式启用前仍需演练迁移恢复。

### 7.13 月报、转正与带教成效（2026-12-14）

[上线审计第七节](./RELEASE_READINESS.md)记录 F 剩余修复。暂取初审前一自然月，跨月复核保留月份。缺报、客诉漏填或已有客诉交现有复核人记录依据。初审两项分数须手填或明确选用测算值。总监可下钻缺报，项目按安排区分导师反馈与复查结果。构建、类型检查、62 项单测、24 组隔离接口回归、Chrome 390/1440 像素及 git diff --check 通过。无数据库结构变更、历史回填或部署。账号整改见 7.14，预发布需演练迁移恢复并核实月报出数时间。真实成效待上线积累。

### 7.14 新师本地账号激活（2026-12-14）

[上线审计第八节](./RELEASE_READINESS.md)记录 E 的本地修复。停用历史新师统一口令，名册不再返回密码。企业登录入口保留，账号管理员可按人签发一次性激活码，暂定 24 小时有效。登录页自行设密。新师旧版本地会话需重新登录。生产构建、类型检查、63 项单测、25 组隔离接口回归及 Chrome 390/1440 像素签发到登录通过。未修改数据库结构、真实账号或部署。下一步在隔离副本演练初始化、迁移与备份恢复，再核对预发布 SSO、会话密钥、演示数据隔离及交付渠道。

### 7.15 三轨并行改造：P0 权限与通知、P1 一线减负与人味回归、P2 看板与分析瘦身（2026-12-14）

通过隔离 Git Worktree 并行调度本地 `codex`（Track A）、`claude`（Track B）与 `dsh`（Track C）完成合并交付，并经 `codex exec review` 跨模型审查与修复（`c387803`）：

- **Track A（P0 权限解死锁与通知对齐）**：`hr_*` / `training_*` 可为单角色 `new_teacher` 签发激活码（保留多角色账号保护与 `manage_users` 隔离），`/preservice` 与 `/teachers/[id]` 新增一次性激活码弹窗；新师本地密码门槛调整为 8–128 位（12 位以下须含字母与数字）；`/api/import` 与 `/settings/import` 按导入类型细分授权（注：`training_lead` 因自带 `manage_teachers` 权限，除抽签/评委外亦可见候选人与离职导入）；移除总监默认 `record_mentorship` 权限与未入职新师/校长/招聘专员侧边栏的「岗前训练营」噪音；通知中心修正跨项目跳转链接（`/admissions?queue=transfer`）、去污名化措辞并补齐交接/验证/上岗支持/心得请假待办。
- **Track B（P1 一线减负与人味找回）**：`SystemConfig` 新增 `teachingResourcesJson` 及规则页可配置「新师教学资源快捷链接」（校验 HTTP/HTTPS）；`AdaptationCheck` 与 `/api/adaptation` 改为日常对话语气、增加可选 300 字心里话输入框并在合并未结工单时原子追加；`/my-growth` 删除重复里程碑卡片、分阶段展示并拆分为「今日与本周 / 成长档案与轨迹」2 Tab，新增本地持久化「首次接班准备清单」与「教学资源快捷入口」，修复离职/淘汰阶段迎新文案；`/mentor` 拆分为「1 分钟快录与今日待办 / 培养计划与成长轨迹」2 Tab 并替换第 4 KPI 为待办动作汇总，各子面板统计免责小字收敛进折叠口径说明；`parseBrief` 放行教学建议合理数字并保留统计拦截，新增带权限说明与折叠自动停止的浏览器原生语音口述按钮。
- **Track C（P1/P2 看板场景对齐与分析页瘦身）**：`ProjectBoard` 在保留底层 16 键 `QueueKey` 基础上聚合为 6 个高频大组（支持「按具体事项细分」展开与按校区联动过滤 `matches`/`pool`/培养成效）；校长首页收折 `CareerBoard` 与隐藏待补全噪音，HR 新增「视图 B：招聘渠道转化漏斗」与基于终审通过日期的等待天数，师训/培训师新增「各期次训练营概况」与动态模板分环，导师主管补充交接/验证/复查执行汇总，训带双角色新增 `/mentor` 直达入口；`/mentors` 新增校区筛选与供需条；`/analytics` 拆分为「经营与留存 / 归因研究实验室 / 自由透视与 GPI 深挖」3 个顶层视图 Tab。
- **验证状态**：`node_modules/.bin/tsx --test tests/*.test.ts` 78/78 通过、`npx tsc --noEmit` 退出码 0、`npm run build`（51 页）成功、`node tests/dashboard-flow.mjs` 25 组 E2E 回归全部通过；本地 `http://127.0.0.1:3099` 浏览器实机巡检 `maochengyi`、`peiweisen`、`wangxinrui`、`yundan`、`lisiqi`、`liujiayi`、`linxiaoqing` 共 7 个角色（含 `1440x900` 桌面与 `390x844` 手机端），零脚本报错与零横向溢出。未修改生产库，下一步仍待补齐 PostgreSQL 正式迁移目录、COS 对象存储实现与真实小范围试运行验证。

### 7.16 前端视觉与交互重塑（温润萌芽 · 青墨专注双主题与灵动组件底座，2026-12-14）

依据[前端视觉与交互重塑计划](./FRONTEND_REDESIGN_PLAN.md)（`1e24c6f`），在保持 `package.json` 零新增重型 UI 依赖及业务/RBAC/隐私逻辑零改动前提下，分两阶段通过隔离 Git Worktree 调度本地 CLI Agent 完成全站视觉基座升级与七大核心阵地重塑（代码审查与对比度/结构修复提交 `eaee22c`）：

- **Stage 1（双主题底座、自研基础组件、外壳与登录页 · `bff1f8f`）**：
  - 将原 5 套半联动主题收敛为 **「温润萌芽」（`sprout` 默认暖调教育风）** 与 **「青墨专注」（`ink` 理性办公风）** 两套全链路语义 CSS 变量主题（`ThemeContext.tsx` 自动兼容迁移旧版 `localStorage` 配置；`ThemeSwitcher.tsx` 重塑为双色弹性胶囊切换器；`globals.css` 统一使用 `color-mix(in oklab, ...)`、带 `ease-out` 兜底的 `linear(...)` 弹簧曲线、`@supports (appearance: base-select)` 原生下拉增强、`interpolate-size: allow-keywords` 顺滑 `<details>`、`prefers-reduced-motion` 与 `@media (forced-colors: active)` 高对比兼容）。
  - 新建 `src/components/ui/Primitives.tsx`（`SegmentedTabs` 弹簧分段切换、`BentoCard`、`SmoothDisclosure`、`InfoTip` 可访问问号气泡、`TactileCheckbox`、`SelectField`、`StatusBadge`、`EmptyState`）与 `src/components/ui/Illustrations.tsx`（`SproutGrowthPath` 四阶「播种→破土→含苞→绽放」路径插画、`WelcomeCampusIllustration`、`EmptyGardenIllustration`、`AllCaughtUpIllustration`、`CompassIllustration`），并在 `MotionPrimitives.tsx` 新增 `CelebrateBurst` 打卡微庆祝粒子动效。
  - 同步焕新 `AppShell.tsx` 侧边栏/顶栏/通知弹窗，并将 `/login` 升级为桌面双栏叙事布局与移动端友好堆叠卡片。
- **Stage 2（三路并发七大核心页面重塑 · `468d9ff` / `2c8be3c` / `9cab1af`）**：
  - **新师与导师端（`feat/ui-frontline`）**：`/my-growth` 嵌入 `SproutGrowthPath`、六项接班自检与每日打卡触发 `CelebrateBurst`、`TactileCheckbox` 与主题耦合雷达图；`AdaptationCheck`、`GrowthPlan`、`PracticePanel`、`GrowthTrajectory`、`CapabilityOverview`、`GrowthAssistant`、`ObservationFields` 统一接入语义变量与微交互；`/mentor` 移动端支持 `.snap-strip` 横向滑动选人、胶囊快捷短语与无硬编码对比度样式。
  - **管理工作台与人才分析（`feat/ui-dashboards`）**：`ExecutiveBoard` 重构为非对称 Bento KPI 布局、平滑贝塞尔 SVG 留存曲线与梯度填充；`ProjectBoard` / `DevelopmentBoard` / `CareerBoard` / `page.tsx` 统一采用 `SegmentedTabs`、`SelectField`、`InfoTip` 与 `EmptyState`；`/analytics` 三栏图表、`RetentionMatrix`（`oklab` 热力色阶）、`CohortComparisonPanel` 与 `ResearchCenter` 全面响应双主题。
  - **职前与岗前训练营（`feat/ui-camps`）**：`/onboarding-camp` 为「FY27 笃行·蓄力」打造「播种 · 破土 · 含苞 · 绽放」四日成长步进条与兑换/积分 Bento 卡片；`/preservice` 重塑评分矩阵、分班与心得请假审批交互（保留 `<IssueActivationButton />` 与全部业务校验）。
- **验证状态**：修复代码审查发现的悬停态过深、`my-growth` Hero 对比度与列表 DOM 结构问题（`eaee22c`）后，复跑全量门禁：`node_modules/.bin/tsx --test tests/*.test.ts` **78/78** 通过、`npx tsc --noEmit` 0 错误、`npm run build`（51 路由）通过、`node tests/dashboard-flow.mjs` **25/25** E2E 回归全部通过；临时演示服务（`ENABLE_DEMO_ACCOUNTS=true PORT=3099`）实机浏览器验收 `/login`、`/`（`peiweisen` / `lisiqi`）、`/analytics`、`/my-growth`、`/onboarding-camp`、`mentor`、`/preservice` 在桌面 (`1440×900`) 与手机 (`390×844`) 切换「温润萌芽」与「青墨专注」双主题均渲染正常、零控制台报错与零横向溢出，已清理全部临时工作树与功能分支。

### 7.17 界面结构瘦身、角色菜单收敛与打分大抽屉升级（2026-12-14）

针对实时预览反馈的“信息铺陈过多显得杂乱、行内打分框偏小、各角色导航给得太满”问题，依据[界面瘦身与打分升级方案](./FRONTEND_DECLUTTER_PLAN.md)（`7593343`）分两阶段完成结构减法与录分交互升级（保留全部业务接口、RBAC 权限与双主题变量）：

- **Stage 1（通用滑出抽屉与打分器 + 侧边栏按角色收敛 · `965efde`）**：
  - `src/components/ui/Primitives.tsx` 新增 `SlideDrawer`（支持 Esc/遮罩关闭、锁定背景滚动与平滑进出动画）与 `ScoreStepper`（`h-11` 44px 大号 `−`/`+` 步进器与快捷满分胶囊）。
  - `src/components/AppShell.tsx` 新增 `ROLE_PRIMARY_NAV` 角色主次分层：各角色侧栏仅直出 3~5 项本职高频入口，其余跨部门抽查入口收至默认折叠的「更多视角」（同时默认折叠「系统管理」，访问对应路由时自动展开）。
- **Stage 2（三路并发结构减负与录分重构 · `dc0ed88` / `7fc6606` / `b5bc5a8`）**：
  - **首页 `/` 拆分（`feat/declutter-home`）**：`ExecutiveBoard.tsx` 与 `page.tsx`（总监/校长）拆分为「今日聚焦」「批次与项目对比」「风险与追踪」3 栏 `SegmentedTabs`；HR、师训与导师主管首页各收拢为 2 栏聚焦 Tab；`ProjectBoard.tsx` 行内信息做文本截断与视觉减噪。
  - **打分体验重构（`feat/declutter-scoring`）**：`/preservice` 主评分矩阵由 14 列收敛为 6 列无横向滚动扫视表，点击「打分与评价」弹出右侧宽敞 `SlideDrawer`（全套 `ScoreStepper` + 一键全满分 + 完整标签与多行评语 + 「保存并切下一位」）；同步将 `/onboarding-camp` 赛课分与积分框、`/final-exam` 评分按钮与签号框、`/teachers/[id]` 转正及月报数字框放大至 ≥ 40px 舒适尺寸。
  - **新师与导师端减负（`feat/declutter-frontline`）**：`/my-growth` 已入职阶段拆分为「今日聚焦」「备课与求助」「成长档案」3 栏，将 6 项清单、教学资源与私密求助移出首屏；`/mentor` 压平嵌套边框、收敛学员列表徽章为至多 2 项核心提示，并将带教评分升级为 `ScoreStepper`。
- **验证状态**：`node_modules/.bin/tsx --test tests/*.test.ts` **78/78** 通过、`npx tsc --noEmit` 0 错误、`npm run build`（51 路由）成功、`node tests/dashboard-flow.mjs` **25/25** E2E 回归全部 `PASS`；已重启 `http://localhost:3099` 演示服务并经实机浏览器多角色双端验收（总监 4 主菜单+折叠抽屉、`/preservice` 6 列表零溢出+抽屉 `ScoreStepper` 实测高度 `44px`、`Esc` 关闭无误、`/my-growth` 三栏切换、0 控制台错误、0 横向溢出），已清理全部临时工作树与分支。当前 `3099` 端口服务继续保持运行以便用户随时体验。

### 7.18 导师配对重塑、全站交互直观化与人味升级（2026-12-14）

针对实机体验中“导师分配不够直观、部分交互术语偏技术化且不够一眼看懂”的反馈，依据[人味与直观交互升级计划](./FRONTEND_HUMAN_TOUCH_PLAN.md)（`f1f2daa`），在零新增依赖、零修改数据库结构与后端/RBAC 逻辑的前提下，分 3 条隔离 Git Worktree 轨道并发完成全站人机交互与文案重塑（`92e23b2` / `5fcd2eb` / `5e23d20`），并经 `codex exec review` 跨模型审查后完成全部 11 项准确性与可见性对齐修复（`0e6e4c0`）：

- **Track 1（可视化导师双栏配对台与友好激活邀请 · `feat/human-mentors-auth` -> `92e23b2`）**：
  - `src/app/mentors/page.tsx`：将「待配对新师」重构为**左选新师（含归属项目、目标校区与前 4 周带教重点）、右挑推荐导师（按同项目/同校区/余量智能排序、直观展示「还可带 X 位 / 名额已满」与擅长标签）**的双栏配对台；配对确认与改派全部改用自定义 `ModalPortal`，彻底移除原生 `window.prompt/confirm/alert`；清理「消除亮灯」「负荷/已满载」等机械术语，统一改用人味表达与 `EmptyState`。
  - `src/components/AuthContext.tsx` & `src/components/AppShell.tsx`：`IssueActivationButton` 升级为「邀请新师激活」确认与引导弹窗（支持一键复制整段「欢迎词 + 登录地址 + 账号 + 24 小时一次性激活码」），并同步优化通知中心的温暖与清晰提示。
- **Track 2（录用审批接力条、终试与新师档案直观化 · `feat/human-admissions-teachers` -> `5fcd2eb`）**：
  - `src/app/admissions/page.tsx` & `src/app/final-exam/page.tsx` & `src/app/teachers/page.tsx` & `src/app/teachers/[id]/page.tsx`：全量接入双主题语义配色与人话指引；`/admissions` 新增 4 步审批接力进度条（准确反映通过、跨项目待接收、退回二培、暂不录用状态）及动态「操作结果预览」与冷静措辞（「暂不录用」替代「淘汰/一票否决」）。
- **Track 3（可见性边界分明与温暖共情交互 · `feat/human-mentoring-camps` -> `5e23d20`）**：
  - `src/components/GrowthPlan.tsx`、`src/components/PracticePanel.tsx`、`src/app/mentor/page.tsx`、`src/app/preservice/page.tsx`、`src/app/onboarding-camp/page.tsx`、`src/app/page.tsx`：清晰拆分隔离「新师可见反馈区」「仅内部可见管理评分（`ScoreStepper` 单次隐藏）」与「内部管理协同提醒区」；新师自打卡与导师回应改用对话气泡呈现并消除重复文本；新增暖心快捷短语胶囊（请假回复保持结论中立）与跟进状态对外可见提示。
- **验证状态**：修复全部 11 项代码审查意见并提交（`0e6e4c0`）后，全量四重门禁通过：`node_modules/.bin/tsx --test tests/*.test.ts` **78/78** 通过、`node_modules/.bin/tsc --noEmit` 0 错误、`npm run build`（51 路由）通过、`node tests/dashboard-flow.mjs` **25/25** E2E 全流程 `PASS`；已重启 `http://localhost:3099` 演示服务并完成只读浏览器双端走查（桌面 `1440×900` 与手机 `390×844` 验证 `/mentors` 双栏配对台与确认弹窗、`/admissions` 接力进度与预览、`/preservice` 与 `/teachers/[id]` 「邀请新师激活」安全弹窗、`/final-exam` 及 `/mentor` 分区可见性卡片，零控制台报错、零横向溢出，测试数据零污染），已清理全部临时 worktree 与功能分支。`3099` 端口服务继续保持运行供用户实时查看。

### 7.19 全站「人味 + 一眼看懂」终极收口（V2）与设置/分析全面改造（2026-12-14）

依据[全站人味与一眼看懂终极收口计划（V2）](./FRONTEND_POLISH_V2_PLAN.md)（`bfcae8a`），针对全站剩余 P0/P1/P2 体验缺口（首页残余黑话、`/my-growth` 温柔化与交互错位、全站 4 处原生弹窗与 3 处无确认高危按钮、`/teachers/[id]` 与 `/onboarding-camp` 审计/开发术语、`/analytics` 重复卡片与统计腔、`/settings/*` 6 页旧配色及工程词），通过 4 条隔离 Git Worktree 轨道并发完成全站收口（`aec897d` / `f5947c7` / `452fc13` / `3614a63`），并经 `codex exec review --base bfcae8a` 审查与修复（`3d4b252`）：

- **Stage 0（展示层温和映射与菜单整理 · `bfcae8a`）**：新增 `src/lib/ui-copy.ts`（提供 `displayStageLabel` 区分新师/管理两套展示映射、`displayRoleLabel`、`displayRiskBadgeLabel`、`displayAuditActionLabel`，保持数据库枚举与后台统计口径零改动）；`AppShell.tsx` 优化「系统管理」子菜单文案并置顶 `设置中心总览`（`/settings`）。
- **Track A（首页多角色导语与看板降噪 + 登录页 · `feat/polish-home-login` -> `aec897d`）**：`page.tsx` 为各角色首页增加 1 句人话导语，清理 `Gate 1–4`、`视图 B`、`催办/负载/席`、`淘汰`、`拍板`，导师主管可用名额排除暂停/暂休/停用导师；`ExecutiveBoard`、`ProjectBoard`、`DevelopmentBoard`、`CareerBoard` 收纳算法说明、重构「支持后的变化」与「同批次分段对照」表头，去除所有 `口径`；`login/page.tsx` 清晰区分老同事登录与新师找师训/HR 激活引导。
- **Track B（新师成长页与一线陪伴小组件 · `feat/polish-mygrowth-frontline` -> `f5947c7`）**：`my-growth/page.tsx` 使用 `displayStageLabel(..., "teacher")` 与温和入职审核文案，修复请假表单提示错位 bug，重构「成长小树洞 · 适应与求助」为温暖低压力配色与真实按钮文案；`AdaptationCheck.tsx` 改称「近况小关怀」、区分主次按钮并支持直达求助记录；`GrowthTrajectory.tsx`、`CapabilityOverview.tsx`、`GrowthAssistant.tsx`、`ObservationFields.tsx` 去除模型名裸露、`口径` 术语与必填矛盾。
- **Track C（新师档案与岗前训练营 · `feat/polish-profile-camp` -> `452fc13`）**：替换 `teachers/[id]`（转正解锁、删除未入职档案）与 `onboarding-camp`（删营期/积分/赛课评分，并补齐撤销兑换确认）全部原生浏览器弹窗为自定义 `ModalPortal`；将「删除营期」移出 Hero 主按钮栏；清光「留痕」「锁定」「亮灯」「幂等发放」「P1–P5」「day1/day2」与硬编码财年标题，并标明档案卡片可见性及职前 3 日分项标签。
- **Track D（人才分析降噪 + 设置中心 6 页双主题重塑 · `feat/polish-analytics-settings` -> `3614a63`）**：`analytics/*` 去除总览重复卡片、移除 `①②③` 序号倒置、`ResearchCenter` 默认折叠并隐藏独立筛选视图下的全局筛选/导出误导、替换移除指标的 `window.confirm`、翻译 `归因/口径/闭环/产能/短离/反写档案` 为日常经营语言并保持用户输入原样；`/settings` 改建为按权限渲染的 5 卡「设置中心总览」，`settings/users`、`rules`、`rbac`、`import`、`audit` 与 `SettingsNoAccess` 全面迁入 `sprout`/`ink` 双主题，补齐删号与重置权限二次确认、`import` 模板上传置顶并修复失败却亮绿勾的反馈 bug、清理 `Webhook/JSON/HTTP/RBAC/SSO/签发/字典`。
- **验证状态**：修复审查指出的受控输入改写、专题页导出入口、留存矩阵副标题与 V1 零星「留痕」用语（`3d4b252`）后，全站静态自检（0 原生弹窗、0 `/settings` 硬编码 `bg-white`/`slate-`、0 `oklch`）与全量四重门禁全部通过：`node_modules/.bin/tsx --test tests/*.test.ts` **78/78** 通过、`node_modules/.bin/tsc --noEmit` 0 错误、`npm run build`（51 路由）成功、`node tests/dashboard-flow.mjs` **25/25** 全流程 `PASS`。重启 `http://localhost:3099` 后完成 6 类账号视角桌面 `1440×900` 与手机 `390×844` 只读实机走查，含设置页双主题切换、确认弹窗与移动端 0 横向溢出；已清理全部临时 worktree 与功能分支，`3099` 端口服务持续保持运行供随时预览。

### 7.20 全站项目色标徽章、三层批次区分与轻量跨页筛选联动（2026-12-14）

依据[项目色标与三层批次区分升级方案](./PROJECT_COHORT_UX_PLAN.md)（`5afc6d2`），在不修改数据库结构的前提下，分公共底座与三轨隔离 Worktree 并发落地全站「**项目色标 + 三层批次体系 + 分组切换 + 轻量跨页筛选记忆**」并完成全部审查修复（`4d13393` / `afc7490` / `4ddf3a7` -> `2956629` -> `ab087dc`），同时固化了[AGENTS.md](../AGENTS.md) 与[FRONTEND_UX_RULES.md](./FRONTEND_UX_RULES.md)（`46d0fc4`）：

- **公共底座（Stage 0 · `5afc6d2`）**：
  - `src/app/globals.css`：新增 6 套兼容 `sprout` / `ink` 双主题的项目色板（`.project-chip-0..5` / `.project-dot-0..5` / `.project-group-0..5`）与 3 类批次语义胶囊（`.cohort-chip-pre` / `.cohort-chip-camp` / `.cohort-chip-month`）。
  - `src/lib/project-cohort.ts` & `src/components/ui/ScopeBadges.tsx`：提供固定+确定性哈希配色 `getProjectToneIndex`、`formatCohortMeta`（明确 `专班` / `联办`）、`groupByProject` / `groupByCohort`，以及 `ProjectBadge`、`CohortBadge`、`ProjectCohortTags`、`GroupHeader`、`ScopeFilterBar`（带活跃筛选状态提示条与一键 `恢复查看全部`）与 `useScopedFilters`（`useEffect` 内读取 `sessionStorage` 与 URL 参数并自动校验用户权限/可选批次列表，零 SSR 水合风险）。
  - `src/app/api/mentors/route.ts`：在 `unassignedTeachers` 上补充只读 `cohort` 字段。
  - `tests/project-cohort.test.ts`：新增 4 项单元测试校验色板稳定性、专班/联办格式化与项目/批次分组顺序。
- **三轨业务页面全量贯通（`4d13393` / `afc7490` / `4ddf3a7`）**：
  - **新师档案与录用审批（`/teachers`、`/teachers/[id]`、`/admissions`）**：`/teachers` 与 `/admissions` 补齐缺失的 `职前批次` 下拉筛选、项目快捷胶囊、`不分组 / 按项目分组 / 按批次分组` 切换；档案详情与录用卡片并排展示 `[ProjectBadge]` + `[CohortBadge]` 及跨项目转岗双色标（待接收列表在按目标项目筛选时同时匹配 `pendingTransferProject`）。
  - **职前营、终试考核与岗前营（`/preservice`、`/final-exam`、`/onboarding-camp`）**：`/preservice` 与 `/final-exam` 接入项目胶囊、跨页同步的 `职前批次` 筛选及分组视图（终试保留必选批次兜底并适配自定义模板）；`/onboarding-camp` 明确标注 `岗前营期` 徽章区别于 `职前批次`，并补齐项目胶囊与 `/api/config` 自定义项目保留。
  - **导师配对、带教台、首页看板、人才分析与成长页**：`/mentors` 待配对新师与导师卡片并排呈现项目与批次徽章、配对弹窗展示双色标对比；`/mentor` 多项目导师支持胶囊过滤；首页多角色、`ProjectBoard`、`ExecutiveBoard`、`CareerBoard`、`analytics/page.tsx` 与 `my-growth/page.tsx` 统一引入 `<ProjectBadge>` 并明确区分 `职前批次` 与 `入职月份`（注：`analytics` 筛选下拉数据源尚未返 `mode`，暂显示名称与状态）。
- **验证状态**：修复代码审查指出的跨项目转岗目标项目筛选、终试空态判定、营期自定义项目、隐藏表单校验及 `ScopeFilterBar` 参数解构（`ab087dc`）后，全站静态规范扫描通过，四重自动化门禁通过：`node_modules/.bin/tsx --test tests/*.test.ts` **82/82** 通过、`node_modules/.bin/tsc --noEmit` 0 错误、`npm run build`（51 路由）通过、`node tests/dashboard-flow.mjs` **25/25** 全流程 `PASS`。重启 `http://localhost:3099` 完成桌面 `1440×900` 与移动端 `390×844` 实机浏览器验收（涵盖双主题色标对比、`/teachers → /admissions → /preservice` 跨页项目与批次记忆及 `恢复查看全部`、三层批次展示与零控制台报错/零根视图横向溢出），已清理全部临时 worktree 与功能分支，服务继续运行供体验。

### 7.21 批量导入系统升级与 FY27Q1 二期–九期全量往期数据入库验收（2026-12-15）

围绕真实业务档案目录（`~/Documents/FYQ1往期`，二期–九期共 127 份 Excel、153 份应聘申请表、52 份初复试 PDF、169 份北森 GPI 测评 PDF）开展导入器实战测试并补齐 4 项关键能力，最终保留全部 16 名演示新师的同时追加导入全量往期档案：

- **解析器与 PDF 加固（`src/lib/import-parser.ts`、`src/lib/gpi-parser.ts`）**：
  - 新增 `normalizeProjectName`、`cleanCandidateName`、`inferCohortMetaFromFilename`、`normalizeExamResult`、`splitEvaluationComment` 与 `parseWorkbookForImport`，支持直接解析实务「抽签助手」导出表与多页签竖版「职前培训&终试评价表」（兼容评委视角/候选人视角页签、`✓`/`✅`/`1` 勾选与自动跳过空白页签），同时映射历史项目别名（`宝贝素质全能`、`双语一对一`、`人文素质`、`科学素质` 等）。
  - 加固 `extractTextFromPdfBuffer` 跳过 PDF 图像与字库二进制流并限制文本上限，新增 `extractGpiNarrativeSummary` 提取北森报告文字行为特点摘要。
- **后端导入与前端设置页升级（`src/app/api/import/route.ts`、`src/app/settings/import/page.tsx`）**：
  - `POST /api/import` 新增 `options` 支持：按 `职前批次` 自动查找或建期、同批次内重名精确消歧（避免跨期次误碰撞演示档案）、项目列表自动合并、为非待入营候选人补建 `PreServiceEnrollment`、保留模板兼容别名（「测评推荐等级」「情绪适应评估」）并支持 `已结营` / `allowHistoricalJudge` 往期评委打分导入。
  - `/settings/import` 新增「归属期次与历史归档设置」面板、多文件同时选择上传、解析识别徽章条与 7 列预览表格，以及仅跳过无效行时的告警拦截。
- **全量往期清洗导入结果（保留原始 16 位演示新师 + 3 个演示期次）**：
  - 先将 `prisma/dev.db` 备份至会话 `scratch` 后，经真实 `/api/import` 接口自动新建 **9 个历史结营期次**并复用已有 `FY27Q1-五期`（系统合计 **12 个期次**：二期–九期共 10 个往期 + 2 个 FY27Q2 在训期次），跨目录去重剔除误放与重复副本后导入 **163 名往期候选人**（含 `.doc`/`.docx`/`.pdf` 申请表院校专业与教资字段、**95 条抽签顺位**、**134 条终试评委打分记录**，合计系统在库 **179 人 / 147 条终试打分**），并关联保存 **122 份北森 GPI PDF + 52 份初复试 PDF 原件**至本地 `data/uploads/`。
- **验证状态**：新增 `tests/import-parser.test.ts`（7 项测试），全量单元测试 **89/89** 通过、`node_modules/.bin/tsc --noEmit` 0 错误、`npm run build`（51 路由）通过、`node tests/dashboard-flow.mjs` **25/25** 通过；接口实测重复导入 `candidates`/`draw`/`judge` 均 0 新增幂等跳过，空表（400）、`mentor` 越权（403）及未达线在训期次未勾历史模式（`skippedInvalid=1`）均正确拦截，总监账号调用 `GET /api/files` 在线读取真实 PDF（200）；浏览器实机在 `/settings/import` 直接上传原始未改名真表（九期科学素养抽签助手 & 八期人文素养评委打分表）确认自动识别期次/项目/评委与 0 新增幂等跳过、双主题与 `1440×900`/`390×844` 零溢出，并在 `/teachers/[id]` 验证往期候选人详情与 PDF/打分渲染正常。

### 7.22 全局业务审计与评委成绩归属修复（2026-12-15）

- 当前入口为[全局审计](PRODUCT_AUDIT.md)、[业务地图](BUSINESS_MAP.md)、[验收案例](ACCEPTANCE.md)和[产品决策](PRODUCT_DECISIONS.md)。上文 3–5 节数量为早期快照。本次按 14 类角色、18 页、33 个接口文件、38 个模型核对。已有接班自检和资源入口，个人勾选仅存浏览器。
- 在 7.21 的未提交导入改动上补充评委评分的真实批次、人员和在训资格核对，拒绝错误归档与冲突批次，返回待复核行号；修正标准平铺表被判为空白竖版。未触碰历史库、附件或部署。交付时注意保留当前尚未跟踪的解析器及新增测试。
- 独立副本 90 项单测、类型检查、构建、26 组隔离流程通过。另跑 `node tests/dashboard-flow.mjs --business-audit`，同人建档到离职撤销的扩展断言通过。浏览器 48 个视图无整页溢出；另测 6 次合成评分表上传。阶段图、用词及登录页图标问题见验收库。
- 审计时 D02–D04 规则已确认方向，尚未实施。D03 后续进度见 7.23。先完善缺评例外、延期提前重提和求助处理，分别把 H0、H1、G 的现状观察转为独立验收。补齐放弃入职的处理方式并核对历史资料、迁移恢复和账号交付后再评估真实试运行。

### 7.23 终试缺评时停止录用推进（2026-12-15）

- D03/H0 先守住常规路径：单人、批量、终试页、跨项目发起/接收和在途四级审批共用[本期本轮评分判定](../src/lib/final-exam-score.ts)。取得终试资格不等于已经评分。三项评级须明确选择，导入缺项或多选须核对。通过仍由审批人决定。转岗退回、二培、暂不录用、补资料和核验备注可正常办理。
- 同轮调期以报名状态、原期调出时间和现期报名时间隔离，补评不覆盖原期数据。旧库无评分批次列，已默认填为合格的旧分无法只凭字段还原。未迁移、回填或改动业务库，不自动处理在途旧档。缺评例外暂不放行，待业务明确最低份数、有效性、复核人和环节。
- 在独立副本和临时合成库完成 93 项单测、类型检查、构建、27 组默认接口回归、扩展 A/F 断言和 28 个双主题界面状态检查。详见[验收 H0](ACCEPTANCE.md)。未部署。下一步仍有 G（仅内部备注可结案）和 H1（延期未到期可重提），两项在扩展演练中仍为观察，不算通过。

### 7.24 求助先有本人可见的回复再结案（2026-12-15）

- D02/G：工作台和服务端都要求本轮有新师本人能查到的回复。可先保存内部跟进，也可先答复再结案；原单重开保留旧对话，重新回复后才能结案。新师本人页、兼岗、匿名和允许分享原求助的档案均核对了可见范围。经营总览只把已回复并结案的记录计入结案数，不把结案当成改善。
- [回复判定](../src/lib/support-ticket.ts)与[专项回归](../tests/business-audit.mjs)沿用原表，不回填历史。旧单没有回复时显示等待回复，不计结案、不触发复问。线下帮助能否单独结案、48 小时承诺如何兑现、超时如何接替仍待确认，未增加例外或对外通知。
- 独立副本和临时合成库：97 项单测、类型检查、构建、28 组默认流程、扩展 A/F 和 28 个双主题界面状态通过。详见[验收 G](ACCEPTANCE.md)。没有部署。H1 延期未到期仍可重提，仅保留观察，未在本轮修改。

### 7.25 延期观察至截止日结束再重提转正（2026-12-15）

- D04/H1 确认：延期包括截止日当天，北京时间次日 00:00 起才可提。服务端按有效的已存截止日检查，不接受请求中的替代日期或例外字段。导师工作台不把未到期延期计为待办，档案页明确下一步日期。旧单缺有效日期待核对，不自动回填或放行。
- 延期确认时开启下一轮，到期重提沿用该轮，保留原截止日及历史。原来的普通退回重评、角色和审批边界不变；旧表单被拒时保留填写内容，不新增通知。提前例外的复核人和恢复方式待确认，暂未开放。
- 在独立副本与合成库完成 101 项单测、类型检查、构建、29 组默认接口流程、扩展 A/F 和双主题桌面手机 28 个界面状态。见[验收 H1](ACCEPTANCE.md)。未动业务数据、未部署。

### 7.26 录用后本人明确放弃入职（2026-12-15）

- D05/R08 确认：有既有档案权限的招聘专员和招聘主管均可直接登记。须本轮校长终审通过、尚未实际入职、本人明确放弃；只释放无使用证据的导师预配与岗前预排。保留档案、终试、录用审批和内部说明，不添加离职、不计入职或离职。仅停用可明确识别的专属候选人账号；员工或兼岗账号不动。
- 已参与岗前、历史证据不全或状态不一致先核对。取消后的预排不被重开营期带回；未开放撤销、延期报到或重返。原数据库表不变，未回填历史、未触及业务库或外部通知，未部署。
- 隔离合成环境：105 项单测、类型检查、构建、30 组默认接口流程、扩展 A/F、双主题桌面手机 25 个界面状态通过。H0、G、H1 均复跑。下一步不重做全局审计，先做 R26 隔离备份和恢复，核对审批、附件、账号范围及回退，再进入 R25 的实际身份验证；见[验收 D](ACCEPTANCE.md)及[审计复盘](PRODUCT_AUDIT.md)。

### 7.27 隔离备份与恢复复演（2026-12-15）

- 从当前源码干净副本构建，真实上传并关联 3 份合成 PDF。停源后备份 SQLite 与附件；在独立目录、数据库、附件根和进程中恢复。38 张表、200 行的内容指纹、3 个引用与 SHA-256 全部一致。恢复端 9 类角色重登，旧源会话、跨范围和缺失附件均按预期拒绝。
- 恢复库通过 30 组接口回归和扩展 A/F，原来 H0、G、H1、D 均实跑。核对失败不落目标，测试完成后从原快照另行恢复并核实源库未被改动。合成操作不访问外部，不使用业务数据或真实备份。复跑入口：`node tests/restore-drill.mjs`。
- 详见[上线审计第九节](RELEASE_READINESS.md#9-r26-隔离备份恢复演练2026-12-15)。已验证的是 SQLite 与本地文件，不是 PostgreSQL、COS、企业身份或实际投递。空 PostgreSQL 初始迁移见下一节；生产等价存储和托管恢复仍需单独复演。


### 7.28 PostgreSQL 空库迁移与无数据发布制品（2026-12-15）

- 保留默认 SQLite 开发与恢复路径。发布从 `scripts/prepare-postgres-release.mjs` 创建独立上下文，生成 PostgreSQL schema；新增版本化初始 SQL，应用镜像与一次性迁移镜像分开。运行时外部注入连接与会话密钥、分离挂载附件目录；不夹带开发库、已有附件或配置，不自动迁移或 seed。
- PostgreSQL 17.12 空库迁移／重跑／结构核对通过（38 张业务表）；官方 Node 22.24.0 macOS 独立包解包后，合成账号登录、候选人读写及统计通过。SQLite 109 项单测、类型检查、构建、30 组接口回归和 38 表／200 行／3 附件的恢复演练通过。
- 实际 Linux OCI 构建、层扫描及启动仍待在受准许的容器环境完成；这一步未接 COS、未迁旧数据或部署。命令和验收边界见[上线审计第十节](RELEASE_READINESS.md#10-postgresql-初始迁移与无数据发布制品2026-12-15)。


### 7.29 候选人只读检查、职前调期和跨项目退回复验（2026-12-15）

- **R01** 新增候选人导入「只检查候选人，不导入」。多份首个页签的原行号可定位问题；读取最少候选字段并按权限匹配，不上载附件、不写入或保存预览。正式导入、稳定编号策略和历史归属未改。
- **R04** 请假和心得停留在原报名可追溯；有效当前期次/轮次才能提交，调期前草稿不写入新期且页面保留原文。退营和恢复保留过去期次与原账号，旧库无归属记录未回填。
- **R07** 目标主管可退回，原培训师可重判；终试和录用两处接收/退回同时发送记录版本，同轮同目标重新提议不被旧请求处理，并发仅一次完成。缺评仍不能确认接收，可退回补评。
- **R27** 成长图按制度阶段显示，试用与独立阶段分开；已发生的独立授课事实不改。其他文案扫描项未宣称关闭。
- 114 项单测、类型检查、构建、33 组接口及扩展 A/F、SQLite 恢复复跑、双主题桌面/移动端 Chrome 13 个状态通过。详见[验收](ACCEPTANCE.md)；Linux OCI/真实测试机、身份、通知、COS、历史核对与业务例外仍未放行。


### 7.30 终试抽签重置、旧期次与并发保护（2026-12-15）

- **R05**：针对合成复现的旧期评分误挡、跨期顺位写入、锁后分组重抽和批量错期，终试抽签/重置/微调固定当前期次与名单版本，顺位、锁定及重置审计在同一事务处理。开始本期本轮评分后不能重置，仍可按原权限有理由地微调；旧评分及审批记录不改。
- 在线评分明确核对期次、轮次和所见锁定时间；并发首评与重置仅一次生效，调期不会把旧顺位带入新期。批量须核对期次及现轮，错期/错轮/不符合资格的行不写，正确的已结营历史补录保留。无版本的同批同轮旧表仍需人工核对。
- 类型、构建、114 单测、35 组默认和扩展 A/F、SQLite 合成恢复及桌面/手机双主题 Chrome 通过。证据见[验收 R05](ACCEPTANCE.md#终试抽签与期次并发-r05)。本轮未改业务库、评分/录用制度或部署；生产等价 PostgreSQL 并发和真实历史归属待验。


### 7.31 前端交互审计首轮修复（2026-12-15）

- 三项易错流程均已处理：候选人预检、确认和正式导入共用实际期次规则，明写冲突逐行跳过；成长小树洞保留草稿并安全重试同一次，请求结果不确定不会误报成功；权限保存和重置需要所见版本，发生变化时保留草稿、先对照再主动保存，权限与操作记录一起保存。
- 同步修复空期次和未用模板删前确认、共享弹窗键盘与焦点、档案与岗前营错误重试、导师快录防重复和综合工作簿下载前的操作记录校验。工作簿数据范围、角色授权、匿名/可见性、48 小时响应规则、其他业务边界未改。
- 没有数据库结构迁移。权限版本放在现有配置的专用版本键，旧配置可读；求助及快录按本人和单次发送标识去重，旧历史保持不变。此轮启用前已经打开的旧求助或权限页面须刷新后操作；发送页需要 HTTPS 或本机安全连接。
- [验收证据](ACCEPTANCE.md#本地专项前端交互修复2026-12-15)含 118 项单测、类型和构建、40 条有输出的接口回归及额外的删除专项，扩展 A/F 与 SQLite 恢复复跑，以及桌面/手机宽度共 8 条 Chrome 入口流程。未接触业务库，不代表真实投递、托管并发或发布就绪。剩余体验建议包括任务导航和跨视图分析的范围说明，不与业务例外合并处理。


### 7.32 角色求助闭环（2026-12-15）

- 首页和站内待办到求助处理台；新站内消息可直达具体单，服务端按当前求助处理权限及原角色范围校验。首页不再下载私密正文。专属工作台可原地刷新、过期时保留并对照草稿；处理按组，未新增指派责任或新师确认制度。
- 「我的成长」只读本人原单，支持准确回执、原地刷新、本轮公开回复和未结案补充。补充正文仅本人和已授权支持组可见；旧回复移入对话历史，新师补充后回本组待处理。服务端按版本条件写入，同次丢回执可在本人原单核对，禁止旧窗口把前次回复当作新回复结案。已结案仍沿用原回访与处理规则。
- 沿用现有角色、匿名、分享选项及企业提醒选项。原外部通知仍是通用入口；新增补充或者回访继续跟进的消息仅在站内，不带身份和正文。没有数据库结构变更。详见[角色求助闭环验收](ACCEPTANCE.md#本地专项角色求助闭环r17--r18)；不代表真实试点放行，48 小时接替、线下结案、真实投递及真实并发仍待核对。

### 7.33 新师档案的低幼课堂互动观察（S1，2026-12-15）

- 已在宝贝素养的新师档案加一张只读观察卡，走原有培养范围。复用现有终试、履职事实和带教观察，合并当前阶段、最多两阶段证据和下一次建议。前 4 周与专项日期是计划或缺失说明，配对外不新增负责人。负责人或相关证据无法核对时保留待补状态。
- 终试模拟的已有评分只证明提交了对应记录，不证明单项行为；真实授课和课堂组织观察分开，模拟或换项目旧证据不补成事实。未新增持久化、评价流程、媒体访问、课程文件或招聘评分。要做 S2，先单独确定片段来源、角色范围、授权及留存，再用合成数据验收；S1 不代替上述判断。
- 规则与测试见[专项验收](ACCEPTANCE.md#本地专项新师档案低幼课堂互动s12026-12-15)，同步范围只含该观察卡、有限服务端数据、测试及现有文档。


### 7.34 新师档案本期终试小结（2026-12-16）

- 原「职前与终试」页只读展示可确认报名的本期职前积分、功底测、培训师终试结论、评委评分与原话。评委建议不等于终试结论或录用结果；没有当期依据不从旧轮、调期前记录、内部审批备注补出。积分零与未录入分开。
- 小结走原档案且仅向相应师训和管理角色开放；待转岗、新项目继承旧期、报名无法确认时不展示证据。原历史记录权限未变；未新增入口、表、AI、视频、待办或交接填写项。刷新可读到源记录更正。
- 独立合成 SQLite：129 单测、类型、生产构建、43 条默认接口场景通过（含小结权限与原文修正）；合成档案入口双主题 Chrome 桌面 1440×900／手机 390×844 通过。未读业务库、未发布；实际历史与测试机仍待核对。


### 7.35 新师档案首屏与终试阅读层次（2026-12-16）

- 仅调整现有档案页。姓名、当前阶段、项目/角色和导师在首屏；档案编号、学历、合同、培训师与批次仍在基础信息，原管理动作、页签与权限不变。关注提示和首 4 周重点可就地展开；有终试小结时，原低幼课堂互动观察紧随小结，不遮挡当前结论。
- 正式终试结论、来源、评委原话与积分各有层次。已由本轮小结取代的重复评分不再重复显示，其他评分可展开；只有原评分可看的角色仍能直接读原记录。未换主题、未增模块、未改接口或数据库。
- 隔离合成 SQLite：129 单测、类型检查、构建、43 条默认接口验证。合成 Chrome 桌面 1440×900 和手机 390×844 均按萌芽、青墨检查；手机四页签两行、控件至少 44 px，档案正文无横向溢出。未读业务资料、未部署。

### 7.36 新师档案·职前与终试改版（2026-12-16）

- 原档案页保留四分区、管理操作和两套主题。姓名旁展示当前阶段；仅有小结权限时，在“职前与终试”展示四步只读进度。正式终试通过不代表录用已批；不从营期预约推断结营，不从项目阶段倒推入职日期。历史或归属不足时提示待核对。
- 本期小结突出正式结论、积分与功底测，0 分和未记录分开；来源、批次、轮次和内部可见说明保留。有本期小结时，评委意见与其他轮次记录默认收起，键盘可展开查看；只能看原评分的角色仍直接读原记录。未改角色授权、接口、数据库或导航。
- 隔离合成数据验证：133 个单测、类型检查、生产构建、43 组默认接口通过。Chrome 11 个场景覆盖从档案列表进入、1440×900 与 390×844 双主题、结论未记录或归属不清、评委意见不同、角色范围与键盘交互。未接业务库、未实机测试、未部署。

### 7.37 角色审计后修复与复验（2026-12-16）

基线是 Mac 的 `main@a787025` 加当时未提交的工作树（起始 99 条状态），不是干净的 HEAD。A/B/C 分别在上一批实测源码上集成；记录的是增量，不要把测试数或修改文件数相加。以下是隔离合成验证，不是生产验收。

- A（44 项，补丁 `4b020ea772fb`）：正式候选导入不再凭空补齐未知特征或生成临时身份，既有编号跳过，不自动合并；区分未评和真实零。终试与赛课按账号及评估上下文判断，不以同名认领历史评分。补件不能直接批量通过。去掉未经确认的 48 小时回复承诺，求助台区分首次求助和最近更新。站内消息先按用户、角色、项目及求助权限过滤再分页，未读数不只算首页。`prisma/seed.ts` 移除清表，拒绝普通数据库、已有数据和不明目标，仅用于测试程序新建的空白临时库。
- B（30 项，补丁 `ff75c0dc624a`）：补充资料编辑冲突保护、激活邀请、带教入口、入营回执、个人赛课展示、终试导出前核查和权限改动记录。转正审批、退回、复核绑定实际看过的导师评估及历史，同一轮退回再提也会拒绝旧窗口；延期仍按北京时间截止日的次日 00:00 起可提下一轮。
- C（16 项，补丁 `f78fcc9ab683`）：职前批注与请假审批保护；新师打卡按北京时间，重试同次提交不重复记，主动再次打卡仍允许。分配与调低上限争用同一导师时复核名额。人力核验明确存疑时，校长需逐人说明，旧页、批量及空理由均不推进、不通知。A/B/C 共涉及 76 个不同路径，未提交或推送。
- D（独立后续）：迁移镜像按 node 用户复制 PostgreSQL 迁移，不放宽目录权限。SQLite 旧库只新增离线方案：在已停机的独立快照上，用 `python3 scripts/prepare-sqlite-upgrade.py --snapshot <旧版独立副本> --output <不存在的新路径>` 先应用候选字段、再应用评委绑定迁移。只适用于两次变更前的版本，先另备数据库及附件；只产生候选文件，不替换运行库。本次未连接或迁移 Mac 旧库，不能把新源码直接指向未验证的旧库。

**复验**：各批隔离目录使用本地生成的 Prisma 客户端。`node_modules/.bin/tsx --test tests/*.test.ts` A/B/C 分别 151、158、160 项通过；`node_modules/.bin/tsc --noEmit`、`npm run build` 通过。`node tests/dashboard-flow.mjs --business-audit` 及 `node tests/restore-drill.mjs` 回放各为 43/45/45 条 PASS。C 另跑 `node tests/<文件>`：`admissions-review-flow.mjs` 4 组、`judge-binding-flow.mjs` 2 组、`camp-receipt-flow.mjs` 3 组、`mentor-capacity-flow.mjs` 2 组（最后一席两账号并发重复 4 次）。恢复演练比对 38 表 200 行、3 份合成 PDF 哈希、9 类角色及损坏拒绝和回滚。D 的 4 项发布测试通过；离线工具用另一份 38 表 10 行合成旧库验证，Prisma 对比无差异，拒绝原地覆盖、已有目标和重复升级。

**尚未证明或待业务确认**：缺编号只能核对后重导，不做身份归并；历史录用来源与历史默认值不能靠新逻辑还原。小组数据不等于完全匿名。倍率按原始人数算（1/10 对 1/300 为 30 倍，整体零事件不报倍率），不据此推断个人去留。常规导师分配的并发结果不覆盖撤销离职或解锁后恢复占位；真实读屏、企业登录、外部投递、生产持久卷与灾备及对象存储仍须分别验收。测试机版本与运行结果以独立部署记录为准。

### 7.38 既有开发档案浏览器复验：终试反馈与新师本人视角（2026-12-16）

- 在「我的成长」显示当期当轮正式通过后可交给本人的终试文字，仅含亮点与练习建议，不含评委身份、评分和内部审批意见；不把二培、跨项目或归属不明的历史内容自动发布。培训师正式通过不是最终录用。
- 档案列表、详情以及职前档案、候分班列表统一收敛新师本人能看到的内部材料；兼岗查看本人也适用。本人原有阶段、报名、真实零分、成长反馈、心得批注和请假结果保留，教职处理他人档案的权限不变。
- 用已有 Mac 开发档案的隔离副本走正常业务流程：原版本正式通过后仍无反馈，修复后同一档案显示两条反馈。Chrome 桌面 1440 与移动视口 390 下未出现横向溢出。职前读取见正确期次、积分、一条既有心得与一条既有请假；该样本无已批注或已审批记录，这两项仅有纯单测，不称浏览器已验。
- 158 项不接数据库的纯单测、TypeScript、生产构建通过。本轮未新增业务测试档案、未写 Mac 原库、未升级数据库或更新测试机；所有浏览器变更仅发生在可丢弃副本。无新增模块、权限角色或数据库迁移。

### 7.39 撤销离职：先恢复在岗，名额不足时待配导师（2026-12-16）

- 只改既有「新师档案 → 撤销离职并恢复账号」。恢复到岗前培训或项目试用时，在同一事务内锁原导师并按在带人数重新核算。原导师可继续则沿用原安排；满员、暂停或原关联无法确认时先恢复在岗，解除当前关联（含旧姓名），由导师主管在「待配对新师」安排。不自动扩容、改派或新建账号。恢复独立阶段不重新占位。
- 保留历史带教与配对。解除记录不填写接任导师，只写带教调整原因，不转发人力撤销理由；有无关联账号分别提示。新弹窗绑定离职记录及档案版本，错误在弹窗内可见。未改重开转正审批、人工改阶段及其他返岗政策。
- Mac 开发库隔离副本，Chrome 桌面 1440 与移动视口 390、双主题：同一离职档案分别验证有空位、满员、暂停、与另一次配对竞争最后一席；无超额、待配不重复，原带教记录保留。另核对重复提交、不符合独立阶段条件、无撤销权限及有关联与无关联账号的提示。163 项纯单测、类型检查、生产构建通过；未跑会造业务样本的回归，本轮未在 PostgreSQL 或实体手机复测，未部署。

### 7.40 本期培训师与待点评心得（2026-12-16）

- 「职前培训 → 学员分班」内，有期次管理权限的师训主管按期次、项目、岗位筛选，勾选具体报名，预览后指派已有在岗培训师。改派和解除要说明原因，批量逐人反馈。培训师从首页或「心得与请假 → 我负责」看自己当前的待点评心得，先筛归属再分页；其他有权同事仍可协助。「我的成长」区分培训师、班务联系人和实际点评人；档案区分历史姓名与本期安排。
- `PreServiceTrainerChange` 按报名 ID 与版本追加历史，不从旧姓名、抽签或兼岗推断责任。人员管理中的停用、移出项目、撤销培训师身份或删除会解除相关分工；临时关闭权限、其他业务自动停启兼岗账号只影响当下可用性，恢复资格后安排可能重新可见。不改变原点评、请假、考试、录用或通知规则，不新建账号。
- **切换前**：旧库不能直接按本版使用。先停写并分别备份数据库和附件，在隔离工程用 `python3 scripts/prepare-sqlite-upgrade.py --snapshot <已停机独立快照> --output <不存在的新路径>` 补齐缺少的迁移，只产候选副本。生成同版 Prisma Client，显式连接候选库验收；不要覆盖原库或用 seed、db push 代替迁移。PostgreSQL 用白名单脚本准备发布目录并先迁至 `20261216000200_preservice_trainer`。本轮未切 Mac 开发库、未部署。
- 18 项代码、测试和迁移文件（清单 `9a162fb6b537`）：179 项单测、类型检查、生产构建通过。SQLite 三条升级路径保留原 38 表 807 行，新增分工为空。既有开发数据副本复验 API 和 Chrome 16 个界面状态，不是实体手机；大分页另用查询测试，未执行会造整批业务数据的 dashboard-flow。
- PostgreSQL 17.12 隔离库：空库全量及既有三版增量均得到 39 张业务表，四版迁移校验一致，重跑无待迁移项，结构无差异。用原开发库一份报名和心得、两名现有工作人员的必要字段在本地 PG 直接调用同版分工服务。首次分派出现一条待评；两个真实事务同时竞争同一版本的解除，一次成功、一次过期拒绝，仅增一条历史、队列清零。重放不重复写，重新分派后旧窗口不能覆盖，待评恢复一条。未用 PG 做浏览器或跨实例联测。

### 7.41 正式员工身份、兼岗项目与终试初判（2026-12-16，分步启用）

**现状**：代码和迁移已备好，未改实际账号、岗位、权限模板、环境变量或部署。三项独立启用，不新增培训师账号、登录页或报告中心。登录确认本人，岗位限定可办的事，分工指定这一期具体负责谁。**主带、评分、初判、最终录用互不授予权限。**

1. **公司身份**。员工继续使用原统一登录。另一位有账号管理权限的系统管理员，用本人密码进入「设置 → 员工与新师账号 → 姓名与状态 → 公司身份」核对员工和最近五次变动。只给已在岗、未兼用新师档案、工号唯一者绑定。用固定发行方和稳定主体组合摘要唯一认人，工号只作交叉核对，不按姓名、邮箱或第一条匹配，不存原始凭证。新师激活不变。人员管理修改工号、混入新师、停用或删除均解除绑定；完成迁移后，明确停用员工还会使旧密码会话失效，复职需重新登录，绑定不自动恢复。不追溯旧库历史停用或其他自动业务停启。
2. **岗位项目**。另一位有账号管理权限的系统管理员在同页「岗位项目」分别确认培训师与带教导师负责的项目，导师还须关联导师档案。未保存的人员沿用旧范围；已确认后的空选、异常配置均不回退为共享范围。举例：甲项目做培训、乙项目做导师，乙只按关联带教对象办理，不能凭同名或培训角色认领。后台复核项目、岗位和相应权限，不靠前端切工作台。人员管理撤岗、移项目、停用会收回相关分工，主管重新安排；原记录保留。个人消息仍按原收件人处理，不改外部投递规则。只对培训师与导师及本次覆盖的职前、带教、评审等入口作分岗限制，不能据此声明全系统其他权限或历史授权已全部清查。
3. **指定初判**。有期次管理权限的师训主管在「终试 → 初判培训师安排」按期次、项目、轮次逐人核对。兼岗跨项目者先核实岗位项目。进行中批次内每份有效待判报名都有合格人选后，写原因、二次确认才启用。未试点的组仍走原方式。启用后，只有对应的初判人可以经单人或批量入口提交；变更分工须刷新，人员失效或新增报名则待指定。改派和「恢复原初判方式」均记录经办人和原因。原项目建议转岗被退回时可按原有效安排重新判断。通过后仍交总监、人力、校长；评分人员范围与同项目原盲评豁免不是此次试点开关，未增加逐场评委名单。

**上线前与回退**

- SQLite：沿用 §7.40 的离线候选库命令。独立备份数据库和附件，指定不存在的新文件；脚本校验迁移顺序、完整性、旧数据指纹和最终结构。不生成或推断任何员工绑定、岗位范围和初判安排。PostgreSQL：用 `node scripts/prepare-postgres-release.mjs <项目外的新目录>` 准备白名单内容，依次部署到 `20261216000500_trainer_gate`，新增 `StaffIdentityBinding`、`RoleProjectPolicy`、`TrainerGatePolicy`、`TrainerGateChange`。两库都用同版结构和重新生成的 Prisma Client。不要把半迁移库接入运行服务，不要用 seed 或直接推模型替代升级。
- 公司网关**未联调**。不设 `STAFF_IDENTITY_MODE` 时保留原配置；旧入口若未显式关闭仍可能用原有头部匹配，这不等于已启用实名核验。预备模式 `prepare` 配 `SSO_ENABLED=false` 仅核对；验收后 `verified` 配 `SSO_ENABLED=true` 才验签登录。显式模式配置错误不回退旧网关；原密码入口仍可用。两模式需公司确认 `STAFF_IDENTITY_ISSUER`（HTTPS）、`STAFF_IDENTITY_AUDIENCE` 和 `STAFF_IDENTITY_PUBLIC_KEY`（RSA 公钥）。当前只在 Node 22 加载锁定 Next 15.5.29 随附的验签实现；Node 26 仅支持原登录，不用于新验签。上线前须验证网关隔离、密钥轮换、工号冲突和真实员工联调，升级 Next 须复测。
- 公司绑定凭证文件和登录凭证（`x-kt-staff-assertion`）用途严格区分，分别为 `kt-staff-bind+jwt` / `kt-staff-login+jwt`；要求 RS256 和 `iss/aud/sub/employee_code/iat/exp`，最长 300 秒。凭证应只经可信通路传递，不写入日志、仓库或交接记录。
- 试点次序：先验证备份、隔离候选库和原密码登录，再由业务核对一个兼岗员工和一组初判名单；企业身份另行验收，不能自动开通。回退优先在同版代码中停止相关初判试点、按经审核的原分工逐项修正；公司登录可先退回 `prepare` 且关闭旧入口。已启用分岗/绑定后不可直接换回忽略限制的旧代码。整版回退须先停写，保存当前增量和审计记录，核对回退期间的权限、会话和新增业务，再成套恢复匹配的程序、客户端、数据库及附件，复验后再开放。

**隔离验收**：代码清单 `da7188af113a`。Node 22.23.5 / 26.13.1 各 201 项单测通过，Node 22 类型检查和生产构建通过。SQLite 空库及从最早 38 表到初判迁移前的六种快照均到 43 表；原 807 行指纹一致，错误顺序、半套初判、重复和原地覆盖均拒绝。PostgreSQL 17.12 空库和上版 39 表增量均到 43 表，七版迁移校验一致，重跑无待办，结构对比无差异。未用 PG 做此次业务并发或浏览器联测。

**入口复验**：旧 38 表离线副本在 Node 26 用 10 个既有账号登录并读取本人信息，人员列表仍为 24 人；只证明原登录与查人兼容，不说明旧库能用新功能。升级后的隔离开发数据副本：Node 26 复验 113 次本机请求、46 组断言，包括停用、恢复后旧会话失效；Node 22 完整演练 114 次请求、49 组断言，另测录用审批单件及单人批量入口。「终试」实际确认、撤岗再复职、主管重新指定、初判、总监、人力、校长至待入职通过。Chrome 桌面 1440×900 和移动视口 390×844 双主题 30 个状态，无页面横向溢出或控制台错误；不是实体手机。静态扫描无新增禁词、原生弹窗或硬编码主题问题。未运行会创建整批业务样本的 dashboard-flow；上述结果不代表公司网关、所有兼岗或所有评委流程已完成验证。

### 7.42 培训期次维护：查期、结营、保留旧标准（2026-12-16）

- 原「职前培训 → 班期与模板管理」可分别查看进行中、已结营或全部期次，搜索名称、期号、项目或日期；同一简称展示全名和起止日期。进入指定期次的学员分班重选目标并清除旧勾选。首页「我负责的待点评心得」默认不沿用其他页面留下的项目和期次；在本人待点评内可筛选及一键恢复显示全部在训期次。
- 结营、重开在原位置先核对同一期名单和未办事项，要求有整期管理及例外审批权限、填写原因并确认。人数不等于资格或审批结论；待点评和待审只统计关联已确认报名的记录。普通新入营、调入与状态变化检查同一期间，抽签仍按原规则。结营后待点评和待审仍从「心得与请假」明确选择原期次处理，往期终试补录和后续录用继续走原授权；不自动分工、作出师训或录用结论、不自动结营。
- 改日期和联系人等基础信息不顺带填补旧资料或改变方案。已使用的方案不原地改规则，复制出新方案供下一期使用。已结营、存在已确认使用记录等期次保留已有方案及积分门槛（不修正历史、不主动重算、不按旧姓名或旧日志描述猜测）。处理历史错误仍需原流程核对。
- 本轮不新增数据库迁移；运行版本仍需完成 §7.41 的既有迁移。Mac 原项目数据库、真实账号、项目权限及测试机均不在此次操作范围。

**验收**：215 项单测、类型检查、生产构建通过。独立升级 SQLite 副本保留原 38 表 807 行；42 次本机 API、68 组检查、Chrome 桌面 1440 萌芽与移动视口 390 青墨共 22 个状态通过；另在全空白临时库跑完整 dashboard-flow 及业务审计，共 45 项 PASS。Mac 隔离 PostgreSQL 17.12 空库七版迁移与 43 张业务表，最终代码 72 次授权请求、9 组同一行真实并发通过（结营对入营/调期、重复确认、门槛及模板引用）。本机临时验收不是实体手机、生产或多实例联测。

### 7.43 十四角色验收修复（2026-12-16）

对应角色路线及产品评审中的 01–14。沿用原工作台与既有授权，不新增管理中心，也不启用公司网关。

- **01–02 账号与资料**：管理员重置密码撤销该员工旧密码会话，本人改密仅刷新当前设备。已升级库的其他员工不受影响，公司身份绑定不因改密解除。纯技术管理员不沿用全量人员业务权限；保留账号匹配、导入、班务和按授权单据解锁等明确用途。混合岗位按实际业务项目或关联导师授权。旧库可用密码登录，须先有旧版员工身份表再改员工密码。
- **03–05 录用和带教**：普通办理入职与主动放弃共用本轮终审依据；旧档缺证显示需招聘核对，不补签、不批量改历史。未正式入职不能生成本人成长页的正式带教出勤。已入职但未配导师允许正常出勤，不承诺附言有人收；实际线上分配、签收与转交须有可用、对应项目的实名关联。保留线下历史和旧档核对，不把无法接手的导师计入线上余量，也不对无附言的纯出勤派回复事项。
- **06–09 训练营**：本人档案读取失败与确实未绑定分开。弱网和回执丢失保留填写内容，同一笔心得、请假重试不新增单据或重复通知。职前结营后已关联且有权处理的未办项仍可找回，不用重开。岗前按有效课表开放本人签到，纠错单独说明并冲销出勤积分；已兑换余额不足不能静默扣成负数。结营不再新派任务、签到或兑换，历史纠错限现有记录和原权限；预排不等于正式入职。未统一约定的补签时段、超额兑换冲销、历史错误录用恢复不替业务决定。
- **10–12 月报和分析**：不把未来月份当实际月报，旧异常保留核对，当月注明未结算。有机会为零、无机会和待补不混在一起。按有效本期本轮解释积分与终试资格，显示可核对的规则及预填边界，不用通用分数线评优秀或改变录用判断。在原专题查看职前有效人工观察、90 天及完整月份的可用性，不基于缺资料、模板预填、错误项目归属或小样本生成招聘结论。
- **13–14 工作台**：同一账号回到原名单能恢复项目、筛选、指标和浏览位置，重新读取当前授权数据，审批勾选不复用。首页按实际岗位和权限提示，招聘专员不被导向不可处理的求助；导师回复定位到本人对应记录。
- 不在本轮修改旧档、原开发库、人员授权或开发机。业务方需核实旧录用凭据、补正授权范围、职前评分标准及续班机会归属后，才能把相应功能用于正式判断。

**合并验收**：232 项单测、类型检查、生产构建通过。独立空库的 dashboard-flow 业务回归 45 项通过；导师容量 2 组、账号 3 组、录用与带教交接 5 组、师训完整性 2 组均通过。终试档案测试区分没有方案时待核验与真实可核对的 0 分。数据库结构不变；没有部署、外部通知或企业网关联调。

独立验收按最终代码逐字节核对：18/18 组岗位交互场景、128 次本机请求；14 个角色真实 Chrome 登录并进入工作台，1440/390 视口无整页横溢或脚本错误。覆盖丢回执、断网、晚于结营重试、结营并发、原单承办、出勤 5→5→0→5、打卡与放弃竞态、连续查看三份档案。不代表已测实体手机、生产 PostgreSQL 或实际企业网关。

### 7.44 放弃入职与岗前活动并发（2026-12-16）

在开发机的独立 Linux/PostgreSQL 16.16 副本上，新版和上版均证实：岗前活动先成功时，旧放弃事务可能仍基于过期的空预排判断成功，导致已签到或已经发生的岗前活动与已放弃状态并存。此次只调整放弃入职事务：按稳定顺序锁定既有预排，再锁档案并重新检查实际活动；期间新增未锁预排时整笔退回，招聘刷新核对。活动先完成则不得自动释放；放弃先成功则不允许再写入该预排。原审批、阶段判断、积分政策、账号权限及数据库结构不变。

**隔离验收**：Mac 233 项单测、生产构建、57 组业务回归通过。开发机 PostgreSQL 16.16 在仅改该事务的候选镜像 737e6f078219 上验证：签到、人工记分、听课任务、赛课评分分别与放弃同时发起，两种先后共 8 组均正确；另验新增第二期预排、结营、同时两期预排的 6 个方向。活动先完成时放弃被拒、活动和导师保留；放弃先完成时不再生成出勤、积分或任务。均未写现用库。

### 7.45 前端圆桌首版：管理看板、对应名单、原档案（2026-12-16）

以开发机 737e6f078219 的同源代码为基准。只落地三屏阅读与返回，不新建管理、报告、视频或任务中心。

- 管理首页明确按当前所在项目和入职月份筛选，首聘复盘仍按入职项目，缺首聘不以现任替代。90 天卡打开同一可统计名单；留存、期内离开、观察中、待核对可分别查看，曲线其他观察窗另有准确标题。既不把未成熟批次算零，也不改变已定义的留存条件。各项目表的历史离职记录和招聘渠道表的满观察期离职人数明确分开，导出所用列值、工作表与统计保持原样。
- 档案首屏按现有授权回答阶段、可核实变化和下一步，原四节点与标签页保留。可展开或定位到获准记录；没有确认人、近期事件、使用机会或公开反馈时不编补。本人和无授权者不展示内部摘要，不新增视频地址或数据接口。
- 现有授权菜单顺序不随视角改变；完整路径对应一个高亮。铃铛数字只报未读，待办类型独立；返回原名单通过实际会话和重新取数恢复筛选与位置，找不到原人时停在名单，不跳到同序号的人、不恢复批量勾选。两套现有主题与既有权限、并发和审计规则继续使用。
- 该轮不修改数据库、登录权限、业务规则与开发机。下一步扩面得等同一数字能对账到人、返回无误、真机与真人无提示验证通过；未承诺播放视频、预测或项目续班归因。

**隔离验收**：248 项单测、TypeScript、生产构建，45 组主流程及 12 组角色与交接等回归通过；Chrome 通过双主题桌面/手机视口 4 个闭环、15 个边界及键盘场景、14 类角色与 1 个兼岗实际登录。示例 90 天留存 12/15，四组 12/3/4/1 逐人一致。非实体手机测试，未部署。

### 7.46 产品愿景聚焦（OCR 画像反哺、成长看板与轻量模式）及往期 GPI 回填（2026-12-17）

对照最初产品愿景与当前 43 表运行版本（与开发机 `10.176.241.53` 一致，零 Schema 变更）完成三路聚焦交付，并修复跨模型审校发现的隐私与边界问题：

- **Track 1 · 北森 GPI 测评 OCR 解析与人力「招人参考画像」**（`src/lib/gpi-parser.ts`、`src/lib/hiring-portrait.ts`、`src/app/api/analytics/hiring-portrait/route.ts`、`src/components/analytics/HiringPortraitPanel.tsx`）：
  - 兼容北森「综合简版报告」与「GPI 升级版报告」常见排版及 macOS Vision OCR 格式（支持 `一般推荐`→`谨慎推荐`、`较高/中等/较低` 归一化、`10`/`10.0` 原值保留、`1| 教师基础` 与日期/百分比/短价值观词防误匹配、竖排 10 项风险表提取、`mergeParsedGpiResults` 简版/升级版差异提示）；`teachers/[id]` 编辑弹窗同步补齐 `乐群性`。
  - `/analytics` 新增「招人参考画像」页签（隐藏与该视角无关的批次与日期筛选），按归属项目严格隔离，未获 `view_sensitive_gpi` 权限时不查询敏感测评字段；所有不足 5 人的组合及未关联历史离职细分均严格隐去（仅展示隐藏计数提示），且不再将离职前「获评优秀」计入转正；禁用词零残留。
- **Track 2 · 自动化「教师成长看板与能力评估」与聚焦新师端**（`src/lib/teacher-growth-board.ts`、`src/components/TeacherGrowthBoard.tsx`、`src/app/teachers/[id]/page.tsx`、`src/app/my-growth/page.tsx`）：
  - 基于导入终试打分表、师训数据、导师带教与月度授课记录自动合成四维能力评估、5 步转正里程碑、已展现亮点与当前重点提升，无记录处如实显示「暂未录入，待补充」。
  - 严格隔离新师视角与团队内部视角：新师 `/my-growth` 仅读取公开反馈且始终隐藏 `probationReview.mentorComment` 与内部 `finalExams`，并在 `/api/config` 载入完成前避免可选卡片闪烁；离退阶段（含 `试用期淘汰`）不误亮转正完成状态。
- **Track 3 · 零迁移模块运行开关与边界审计优化**（`src/lib/module-flags.ts`、`src/app/api/config/route.ts`、`src/app/settings/rules/page.tsx`、`src/components/AppShell.tsx`、`src/app/final-exam/page.tsx`）：
  - 复用 `SystemConfig(id="module_flags")` 零迁移提供「全流程完整模式」/「轻量成长看板模式」与 5 项模块开关；仅保存模块开关时不生成冗余权重变更审计日志，保存后立即刷新审计列表；`/final-exam` 的初判指定入口受 `advancedGovernance` 控制。
- **本地 43 表升级与 252 份北森 PDF OCR 回填**：
  - 将本地 `prisma/dev.db` 离线升级至完整 43 表结构（12 期次、179 名新师：16 名演示新师 + 163 名已导入 FY27Q1 往期候选人）。
  - 通过 Apple Vision OCR 提取 `FYQ1往期` 252 份 PDF（126 简版 + 126 升级版；原目录只读未改动），按 `(规范化期次, 姓名)` 精确回填 **122 名唯一往期候选人** 至 `AssessmentRecord`（121 更新 + 1 新建；推荐等级/风险等级/基础分 122/122、风险明细 119/122、胜任力 121/122、抗压性 77/122），全库已录入数值测评覆盖达 `137 / 179` 人。

**本轮整体验收**：271 项单元测试、`tsc --noEmit`、`npm run build`（59/59 路由）、`dashboard-flow.mjs`、`training-integrity-flow.mjs`、`role-handoff-flow.mjs`、`role-account-flow.mjs` 全部通过；UX 静态扫描 0 原生弹窗、0 UI 禁用词、0 `oklch(` 与设置页硬编码浅色类；本机 `http://localhost:3099` 浏览器实测覆盖 `wangxinrui`（`/analytics?view=hiring`、司晗/杨蕊铭档案）、`linxiaoqing`（`/my-growth`）、`peiweisen`（`/final-exam`）与 `admin`（`/settings/rules` 模块开关切换、仅记一条模块审计、恢复默认全流程模式），双主题（`sprout`/`ink`）与桌面 `1440×900` / 移动 `390×844` 均 0 横向溢出、0 控制台错误、0 5xx 响应。

### 7.47 业务实践吸收升级：分项目雷达画像、一页式评估简报与 AI/视频三环节（2026-12-17）

吸收业务师训团队实践成果（四项目雷达对比画像与单人综合评估模板）并遵循《[BIZ_UPGRADE_PLAN.md](./BIZ_UPGRADE_PLAN.md)》通过 `/local-agent-dispatch` 三路并行实现（Track A/B `claude`、Track C `dsh`），零数据库 Schema 变更（43 表不变）：

- **Track A · 分项目雷达对比、到岗前退出归因与选人面试尺子**（`src/lib/hiring-standards.ts`、`src/app/api/analytics/hiring-standards/route.ts`、`src/app/api/analytics/hiring-portrait/route.ts`、`src/components/analytics/ProjectRadarCompareSection.tsx`、`src/components/analytics/HiringPortraitPanel.tsx`）：
  - `/analytics?view=hiring` 重构为三个子页签：「留存与转正规律」「分项目能力对比与流失前因」「选人标准与面试尺子」。
  - 四个项目（双语故事 / 宝贝素养 / 科学素养 / 人文素养）独立 6 维 SVG 双层雷达对比（「理想模型」vs「当前实测」），严格保证不足 5 人或缺少考察证据的维度显示 `actualScore: null`（「暂缺考察记录」），缺失轴不跨区误连线，不把未考察折算为低分。
  - 新增「到岗前与培训期退出原因分布」（爽约/退营/调期/放弃入职归因，同样执行 `< 5` 人隐私隐去与合并）及「筛选与面试参考边界表」；授权角色（系统配置权限及 `director` / `hr_lead` / `training_lead`）可通过 `SlideDrawer` 维护选人标准与 5 道行为面试题（存储于 `SystemConfig(id="hiring_standards")`）。
- **Track B · 一页式内部综合评估简报与打印门禁**（`src/lib/candidate-eval-brief.ts`、`src/components/CandidateEvalBriefModal.tsx`）：
  - 在 `/teachers/[id]` 档案「基本概况」面向团队内部新增 `CandidateEvalBriefCard` 与 `CandidateEvalBriefModal`（明确标注「仅内部可见，新师不可见」）：不合成主观加权总分、不输出手机/住址/亲属/前上级等高敏 PII；输出结论先行头卡、7 项材料完整性、岗位匹配度四态参考、4 类跨源反差提醒（「用得好 ≠ 教得深」「成人沟通 ≠ 低幼课堂」「稳定性优先核实」「培训评价缺失」）及「录用前待核实 → 入职 1–4 周带教重点 → 转正重点核验」三段闭环。
  - 打印走独立 `createPortal` 打印根节点并前置「先审计后打印」门禁（调用 `POST /api/teachers/[id]/eval-extras` `{ action: "print_brief" }` 写 `SensitiveAuditLog(action="export_eval_brief")` 失败则阻止打印）。
- **Track C · AI 面试机评、终试视频三环节书签与录用前清单**（`src/lib/teacher-eval-extras.ts`、`src/app/api/teachers/[id]/eval-extras/route.ts`、`src/components/TeacherEvalExtrasDrawer.tsx`、`src/app/teachers/[id]/page.tsx`、`src/app/api/teachers/[id]/route.ts`、`src/lib/ui-copy.ts`）：
  - 零迁移存储于 `SystemConfig(id="teacher_eval:" + teacherId)`，删除未入职档案时同步清理；提供粘贴 AI 面试文本一键解析、仅允许完整 `http://`/`https://` 的终试视频及「朗诵环节 / 展课环节 / 答辩环节」时间码书签，以及与简报联动的录用前核实清单。
  - 服务端按项目细粒度权限隔离，对 `new_teacher` 或绑定本人的 `teacherProfileId` 强制返回 `403`；前端跨人切换即刻清零旧态、并发勾选串行防覆盖、空占位记录归零不误计入材料完整度。

**整体验收**：独立 `pro` 跨模型 diff 审校后全部修复落地；**287 项单元测试**、`tsc --noEmit`、`npm run build`（60/60 路由）、`dashboard-flow.mjs`、`training-integrity-flow.mjs`、`role-handoff-flow.mjs`、`role-account-flow.mjs` 全绿，UX 静态扫描 0 违规；本机 `http://localhost:3099` 浏览器实测覆盖 `wangxinrui`（三子页签、标准抽屉保存还原、`司晗` AI/视频/清单录入、打印前审计接口 `200` 落盘、`3 / 7` 完整度与无 `0 年毕业`）与 `linxiaoqing`（`/my-growth`、本人档案隐藏及 `/eval-extras` 403 拦截），`sprout` / `ink` 双主题及 `1440×900` / `390×844` 均 0 横向溢出、0 控制台错误、0 5xx 响应。

### 7.48 按业务事实修正流程和页面（2026-12-20）

本地基于 `43dc86e`，对照产品与业务逻辑手册完成首轮修正。未发布，未迁移数据库，未补造往期入职、审批或带教记录。

- 转正初评、主管确认和经理复核都要求处于项目试用期且有有效的实际入职日期。页面取消预填分数和同意意见。缺少真实授课确认时提醒核对机会和课堂观察。尚无公司统一课次数要求，未增加自动否决。原有可配置权重仍待业务验证。
- 人力办理入职、导师待配对及岗前预排复用本轮终审依据。未核对的旧档保留在人力核对范围。快录满分只作用于本页明确勾选、期次进行中且模板一致的对象，先形成草稿。
- 简报排除过期及盲评隐藏记录，对分歧、未通过明确提示复核。导师交接只取当前报名有效的终试，分营期展示未取消的赛课反馈，签收未开始练习时提醒导师。成长页只接收签收和实际授课的确认结果，改派与撤销后按有效记录计算。
- 招人参考画像按配置的观察天数比较，项目雷达稳定性单独采用现有留存台账第 90 天结果，人数不足 5 人留空。两处均排除没有入职依据、观察未满和离职日期无法核对的人。图表用于探索，不能作为对个人的录用结论。
- 验证通过 308 项单元测试、类型检查、生产构建、隔离 SQLite 的 dashboard-flow 46 组及导师名额并发测试。用本机 Chrome 和 Playwright 在 1440×900、390×844 两套主题共检查 44 个状态。未覆盖真实手机、生产环境和本轮 PostgreSQL 并发。静态扫描未发现新增展示违规。浏览器检查使用临时脚本。
- 下一轮优先用一个项目、一期名单验证从职前建议到首次练习、课堂观察和复查的连续性，特别核对接班班情及家长沟通交接。安排和实际发生分开，区分还没安排课、暂缺记录与需要继续支持。未确认的评分比例、必要课程经历及跨部门响应时限继续保留待核对。历史结果以真实入职名单、转正或离职日期和授课凭据为准。

### 7.49 从师训建议到练习反馈（2026-12-20）

- 导师交接区的终试内容与新师页面共用公开规则。师训前四周建议、岗前赛课反馈和未公开终试文字分开标明可见范围。起草练习不复制评语，按提问、指令、讲解、家长沟通、接班五类关键词提供可修改的示例。导师可自由填写，发布前预览，未增加制度或强制评分项。
- 新师在「我的成长」查看下一项练习、等待反馈或最近达成的目标。站内待办按当前绑定身份和任务状态计算，分别指向练习和导师负责的对应档案。相同内容和日期的进行中目标防重，反馈结论须主动选择，撤回有二次确认。模拟练习与真实授课独立，关联带教记录的出处不下发给新师。
- 通过 310 项单测、类型检查、生产构建、临时 SQLite 的 dashboard-flow 46 组及静态自检。临时 Playwright 脚本在桌面和手机视口、两套主题下跑通包含继续练习和最终达成的两轮流程，另回归前一轮页面。使用本机 Chrome 和模拟身份，未发布、未修改本地业务数据库。
- 下一步核实接班时教学进度、对家长的约定、待解决事项及后续回访的衔接。练习示例尚未经过正式业务试点。现有目标保存来源类别，未增加原评语快照。待办在页面加载或操作后更新，不承诺跨端实时推送。

### 7.50 按班交接与回访（2026-12-20）

- [班级交接试用说明](班级交接试用说明.md)覆盖项目主管发起、新师本人回复、当前导师反馈、项目继续跟进或确认完成。项目接手和导师暂停后的待办已联动。导师恢复且项目未调整安排时，任务仍随当前导师。班情与回复新师可见，提醒及名单不传递交接正文。
- 复用 PracticeEvent，每班按首条交接记录编号归并，保留后续处理历史，不改数据库结构。班级回访与同课型的上岗回访、联合听课互不覆盖。交接不推算授课或转正。试用暂由项目按角色或当前导师负责，新师线上回复后项目才能完成回访，未设统一期限。
- 312 项单元测试、类型检查、生产构建、隔离数据库 dashboard-flow 47 组通过。临时 Playwright 脚本使用本机 Chrome，在两套主题、1440×900 和 390×844 下验证 52 个状态，含班级回访与上岗撤销确认，未见横向溢出。静态检查通过。未在真实手机和生产环境验证。
- 后续优先梳理各角色工作台的待办入口，减少同一课型多班时的查找成本。用试点核对原任教师提供班情的方式、线下回复与误发交接单的处理，当前没有原任教师独立签字或代新师确认功能。

### 7.51 角色工作台和待办入口（2026-12-20）

- [工作台待办试用说明](工作台待办试用说明.md)按角色说明入口、办理人和下一步。导师工作台按当前项目和阶段统计人数，消息中心按事项统计。筛选后隐藏不匹配新师的填写区，保留快录草稿。待回复区可找出早于最近五条记录的有效附言。
- 项目清单优先显示本人到期回访。每位新师用交接记录的版本号区分不同班级的单据，链接按单据编号定位，名单与通知均不显示班情正文。主管待办不含经理复核，转正与重评提醒校验实际入职、适用阶段和权限。
- 消息中心按事项进入录用审批、分班、心得与请假、带教协助、转正档案和班级交接。重复点击同一地址的待办也会重新定位。办理后更新当前账号的提醒，跨账号仍需重新打开铃铛。汇总提醒默认进入第一项或对应列表。
- 通过 314 项单元测试、类型检查、生产构建和隔离 SQLite 的 48 组业务流程。临时 Playwright 脚本用本机 Chrome 验证两套主题、1440×900 与 390×844 下共 136 个界面状态，含重复打开审批、同课型多班、导师草稿和回访。静态规范扫描与 git diff --check 通过，业务数据库校验值未变化。未发布，未做真机与正式试点。
- 下一步按真实工作顺序检查项目主管和导师的首屏层级、长名单及移动端填写体验，用小范围试点核实待办排序与回访责任分工。正式使用前仍需核实线下回复及误发交接单的更正方式。

### 7.52 导师填写与项目长名单（2026-12-20）

- [工作台改版前后对照](../output/工作台改版前后对照.html)使用 33 人模拟名单。[试用说明](工作台待办试用说明.md)已同步。电脑并排选人和写反馈，手机点姓名定位填写区。常用语按需展开，内部评分与协助单独标明可见范围。筛选后点「继续填写」会恢复原稿所在的新师，离开页面前仍需先保存。
- 项目跟进清单暂按每页 10 人展示，搜索覆盖筛选范围内全部页，换条件回第一页，从档案返回恢复原页。仅调整展示和交互，未变更业务规则及数据库结构。
- 315 项单元测试、类型检查、生产构建、隔离数据库 48 组业务流程通过。临时 Chrome 脚本验证两套主题和 1440×900、390×844 窗口下的 96 个界面状态，含筛选后续写、切人确认、保存归属、留言回复、档案返回和翻页，未发现页面横向溢出。静态检查和 git diff --check 通过，业务数据库校验值不变。离线对照页的六张截图和导航已验证。
- 未发布。后续重点用真实手机检查软键盘遮挡和保存提示，再用试点反馈核对每页人数、待办顺序及跨角色回访。暂未验证真实设备和多人并行使用体验。

### 7.53 从录用到转正的跨岗核对（2026-12-21）

- [工作台试用说明](工作台待办试用说明.md)补充按岗位交接示例。本轮终审有效才提醒有办理权限的招聘人员。导师主管从「安排带教」进入已到岗未配对名单，预排单列，手机可直接配对。缺少有效到岗日期不计入待首次带教。接班回访与实际授课和转正继续独立。
- 新师从「成长档案」查看转正进度。本人列表、档案、内部评估通知及导师配对记录按本人身份隔离，覆盖兼岗情形。配对备注暂按内部说明处理。只有一条带教评分时不展示该项均分。观察结束次日提醒导师，下一轮评估从空白开始，可展开上轮记录。退回补充保留原稿，审批流程不变。
- 318 项单元测试、类型检查、生产构建、隔离 SQLite 的 51 组流程通过。独立 Chrome 模拟两种主题、1440×900 和 390×844 共 132 次页面检查，含人力入口、手机配对、重复进入、转正重报、本人进度、管理者复核和按班交接。页面静态扫描和 git diff --check 通过，业务库校验值未变。
- 未发布，未核查生产环境历史访问情况，未做真机或现场试点。建议先用一个项目验证招聘与导师主管的实际分工、转正首次发起时点、多人同时认领及线下交接更正。未设置首次转正期限、自动审批或跨端实时推送。

### 7.54 单项目连续 30 个业务日演练（2026-12-21）

- [三位新师的 30 天](30天模拟运营验收.md)记录三条路径、发现的问题与待确认的业务安排。构建后执行 `node tests/operating-month.mjs`。测试在独立 SQLite 和子进程中推进业务日期，数据库写入时间未模拟，未改动系统时间或业务表结构。
- 导师不可接收任务时，普通支持复查与班级回访都转给项目主管。提交时重查导师状态。协助完成时只允许一人成功，每条说明独立保存。打卡回复核对原问题和原回复，重复发送相同内容不再重复提醒。
- 319 项单元测试、类型检查、生产构建、51 组工作台流程、2 组带教名额并发和 5 组岗位交接检查通过。最终版 30 天演练连续两次通过。临时 Chrome 脚本在两种主题及 1440×900、390×844 下检查了 64 个页面状态，含项目接手提交、协助冲突提示与刷新，未见横向溢出。静态规范扫描和 git diff --check 通过，业务库校验值未变。
- 未发布，未做真机、真实负荷或现场试点。下一步结合往期个案核对接手责任、转正发起及月报缺失时的复核权限、线下更正方式，再检验管理者从页面能否看出应优先支持谁。

### 7.55 管理价值与按班协助（2026-12-21）

- [系统能帮我们做什么决定](第八阶段-系统能帮我们做什么决定.md)面向业务负责人。核对 FY27Q1 编号档案 163 份，73 份关联 134 条终试评分，已填实际入职日期 0 份。调研离职名单另行汇总，未匹配或导入。
- 新师今日页提供打卡定位和未完成接班求助进展。导师按原单反馈，项目「需协助」纳入未解决的班级求助，继续按人计数、按班处理，不改变回访权限和日期。同等办理顺序和到期日优先显示协助。保密求助与内部带教协助分开。
- 招人参考画像按授权项目中的档案编号前缀筛选批次，未关联离职记录不进批次统计。全范围默认仍含其他编号。该筛选不应用于其他页面或综合导出，不能用来判定候选人身份或自动去除演示数据。
- 322 项单测、类型检查、生产构建、51 组工作台流程、连续 30 个业务日期及批次权限、5 组岗位交接和 2 组名额并发通过。内置浏览器插件不可用，临时 Playwright 驱动本地 Chrome，双主题、1440×900 和 390×844 共 112 个页面状态通过，未见横向溢出或页面报错。静态扫描和 git diff --check 通过，业务库校验值未变。
- 未部署。下一步先用隔离环境检查上线准备和演示数据分离。业务上仍需核对同批实际入职与在岗名单、接班责任分工和旧表是否能停用。未实测真机、真实节省工时或培养效果。

### 7.56 上线准备与 PostgreSQL 恢复演练（2026-12-21）

- [试点前检查清单](第九阶段-试点前检查清单.md)供业务负责人演示和协调。[上线前审计第十一节](RELEASE_READINESS.md)记录发布范围和复跑方式。允许打包本站图标，独立入口检查公司登录开关和身份模式组合、必填配置及附件目录访问权限。开发登录路径未改。
- 新增 `tests/postgres-restore-drill.mjs`。使用独立构建包、临时 PostgreSQL 18.7 集群和模拟人力账号，验证 7 项迁移、43 张业务表、空库、运行角色、建档、统计、文件访问和停服复制恢复。修复恢复演练副本目录权限后最终版连续两次通过。SQLite 另验 43 表、200 行、3 份附件、9 类账号及 51 组业务流程。323 项单测、类型检查、独立构建通过。开发业务库校验值不变。
- 本机 macOS arm64、Node 22.23.5，未发布。下一步需要公司提供隔离测试环境、明确登录方式及首位管理员、核准试点人员和权限。在实际 Linux 镜像、持久卷和目标数据库上复演。不得从本机开发库直接整体迁移演示账号或历史附件。

### 7.57 第十阶段领导汇报与试点提案（2026-12-21）

- [领导汇报与试点方案](../output/新教师成长管理系统-汇报与试点方案.html)为独立 HTML。12 页，约 6 分 39 秒中文合成讲解。手动翻页时第 4 至 6 页按步骤静音回放。带目录、讲稿、独立讲者窗口、答疑、两页试点单和四页讲稿打印。图形、12 段音频、12 张通过隔离库模拟账号采集的系统画面全部内嵌，无外部资源。没有修改业务代码、录入真实个人资料或发布。
- 核心案例为周六班接班求助，由新师、导师、主管再回到新师。汇报采用第八阶段的批次汇总和第九阶段的本地验证结果。一个项目、四周、1 位主管、2 位导师、3 至 5 位新师及验收目标均为提议。只申请筹备，须另行确认公司环境、人员权限和资料授权。
- Chrome 断网检查 1440×810 与 390×844 各 12 页，核对菜单、全屏、暂停与重播、双窗口翻页、打印页数。另在 1280×720 加速连续播放覆盖 12 段音频和全部 12 个操作步骤，无页面报错。实机投影、现场音响、其他浏览器未验证。投屏只共享主窗口，建议演示前先在现场检查声音、弹窗与屏幕共享范围。

### 7.58 本机试点与往期档案分开（2026-12-22）

- 本机未跟踪的 `.env` 已将默认库从 `file:./dev.db` 改为 `file:./isolated/pilot.db`。原混合库逐字节不变，仅保留作追溯。需要回看原库时只读打开，不能把它作为试点库。正在运行的 3000 预览仍是独立的临时演示环境，未连接历史档案。
- `scripts/isolate-local-history.py` 仅支持本次已核对的快照，检查摘要、参训轮次、结营和关联记录，在新目录建立空白业务库与只读 `archive.db`，不覆盖现有目录。未复制账号、测评附件、审批、模拟人员或离职数据。历史索引包含必要个人信息，禁止发布、提交或外传。两库需在隔离目录中配套保管。历史读取使用 Node 的只读 SQLite 支持，限本机配对库，不是生产迁移脚本。试点没有登录账号，需另行授权首位管理员和业务人员。
- [往期档案核对清单](../output/往期档案核对清单.html)按批次汇总 163 份档案。有 73 份共 134 条评分，90 份无终试评分，48 份缺录用终审凭据，5 份评委意见分歧，去重后 140 份优先核实。没有推断人员去向。招聘岗持档案管理权限可在新师档案库核对 3 组疑似重复，意见写入审计日志，可以更正，不合并记录。核实历史录用、到岗仍需原始材料，未自动回填。新增批次不会按结营状态自动归档。
- 325 项单测、类型检查、构建、51 组工作台流程和 `node tests/record-quality-flow.mjs` 通过。新增隔离测试覆盖无权限拒绝、跨项目、无手机号回传、核对与更正、旧版本冲突、凭据状态和索引异常。试点库结构与当前 Prisma 一致。内置浏览器检查档案和分析页 1440×900、390×844 均无横向溢出。静态扫描无新增展示禁词、原生弹窗或主题违规，原有后台字段和显示替换规则仍命中词表。没有发布。

### 7.59 文稿原件复核与历史展示范围（2026-12-22）

- [复核结果](../output/往期档案复核结果.html)替代上一节清单作为本次展示依据。检查文稿 FYQ1 往期目录及 24 个压缩包，按文件内容去重并排除锁文件后解析 86 个工作簿、321 个页签。按姓名和批次查找原表，另检索申请书、报告、图片和扫描件。文稿中有空文件，扫描识别可能不全。没有对实际人员作出新判断。
- 原 140 份中无一补齐至能确认结果。90 份缺同批次终试评分，48 份缺录用终审凭据。原 5 份分歧中 3 份与待入职重叠，另 2 份缺明确结论。原表 3 份仅有一类明确意见且另有空结果，不能用自动推定代替评委意见。历史导入逻辑仍存在空白按打分推算的行为，本次没有改动其他业务的导入流程，不应重新导入这些历史材料来恢复展示。
- 本机只读索引在 readArchive 返回前排除待核实档案，名单、查找、重复分组与统计使用同一范围。原库和历史索引校验值未变，系统侧核对可见 23、隐藏 140、交集 0。可见档案原记的结果一致，不能代表整体。适用于本机独立历史库，未发布。
- 325 项单测、类型检查、构建、51 组工作台回归和历史隔离专项测试通过。检查跨项目统计及同名同手机号分组不会带回隐藏记录。显示层静态扫描只有既有术语转换命中。复核结果页做了数据与结构检查，未验证实际打印。

### 7.60 从新一期开始，评委结论按原表导入（2026-12-22）

- 本节替代 7.58、7.59 的展示安排。试点服务不再读取历史索引，163 份往期档案全部离线保留。原库、历史索引和空白试点库的校验值不变。页面移除历史入口和计数，人员核对仅匹配试点库内的记录。未新建期次、账号，未导入真实人员。3000 端口仍是独立模拟环境。
- 评委打分的标准表和竖版表使用相同的结论校验。空白、歧义或重名结果列的行不写入，原表没有等级时保留空白。明确结论按原表记录，三项评分的规则检查与评委意见分开。导入预览标明跳过序号，整表缺结果时禁止提交。没有修改人工评分、录用审批及已有业务记录。
- 329 项单测、类型检查、构建、51 组工作台流程及独立档案隔离测试通过。验证了空白与歧义不写入、不改变档案版本、混合行分别处理，以及旧库同名同手机号的档案不参与新一期核对。静态检查未发现新增违规，既有规则文案转换仍命中词表。
- Browser 插件不可用，使用 Playwright 和本地 Chrome 在 1440×900、390×844 检查了人员核对和导入预览。5 条合成数据中 2 条待核对，按钮提示 3 条。整表结果无效时按钮禁用，未见页面横向溢出或控制台告警。未发布。
