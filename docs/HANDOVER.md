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
