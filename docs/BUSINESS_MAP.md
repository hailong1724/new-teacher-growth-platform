# 新教师成长平台 · 业务地图

[审计与优先级](PRODUCT_AUDIT.md) · [验收案例](ACCEPTANCE.md) · [访谈共识](PRODUCT_DECISIONS.md)

2026-12-15。以当前工作区为准。这里记录业务对象、职责及依赖，完成情况以审计清单的编号为准。职责表中的建议分工仍需业务确认。

## 1. 从同一个人的经历看全流程

```mermaid
flowchart TD
    A[招聘建档] --> B[待入营]
    B --> C[职前培训]
    C -->|本期本轮符合条件| D[终试与培训师判断]
    D -->|建议转岗| E[目标项目确认]
    E -->|退回| D
    E -->|接收| F[总监审批]
    D -->|通过| F
    D -->|再培训| G[二培待分班]
    G -->|新轮次| C
    D -->|不通过| H[职前归档]
    F --> I[人力核验]
    I -->|补资料| I
    I --> J[校长终审]
    J --> K[待入职]
    K -->|本人明确放弃，招聘登记| X[保留录用历史，释放未用预排]
    K -->|实际入职且在营| L[岗前培训]
    K -->|实际入职且不在营| M[项目试用期]
    L -->|结营| M
    K --> N[配对与交接]
    N --> O[目标、练习和能力观察]
    M --> O
    O --> P[实际上课和带班]
    P --> Q[回访与支持复查]
    Q --> O
    M --> R[导师初评与主管审批]
    R -->|需要复核| S[项目经理或管理层复核]
    S -->|退回或延期| M
    R -->|通过| T[独立阶段]
    S -->|通过| T
    S -->|终止试用| U[离职归档]
    L --> U
    M --> U
    T --> U
```

图示常见路径。虚线是待设计分支。配对、岗前预排和入职办理可以交错。图中从带教到复查的顺序用于组织工作，不能直接当成转正的强制前置条件。更正、撤销和其他分支见第 4 节。

## 2. 角色每天要完成的工作

按默认单角色列举。实际权限还要结合个人兼任、权限配置、项目归属、导师绑定和本人身份判断。入口可见与能否办理分开核对。参见[导航](../src/components/AppShell.tsx)、[角色](../src/lib/domain.ts)、[默认授权及限制](../src/lib/rbac.ts)、[档案范围](../src/lib/auth.ts)。

| 角色 | 第一件事 | 能处理什么，交给谁 | 需要守住的边界 |
|---|---|---|---|
| 招聘专员 `hr_specialist` | 检查缺资料、待入职人员 | 建档、补资料、办理实际入职，交师训或项目 | 人力核验提交、正式离职登记由有权人员办理 |
| 招聘主管 `hr_lead` | 核对材料与录用进度 | 退补、核验后交校长，处理离职和授权求助 | 退补保留在人力列表，需明确补件责任人 |
| 师训专员 `training_specialist` | 看名单、报到与当天活动 | 建期、分班、计分、抽签、岗前营运营 | 不自行批准终试资格例外 |
| 培训主管 `training_lead` | 处理异常资格与营期配置 | 模板、例外、名单核查，交培训师 | 已结营历史与当前期次分开核对 |
| 培训师 `trainer` | 核对本项目本轮学员 | 评分、给出建议，交目标项目或总监 | 按管辖项目，旧轮意见不能替代本轮 |
| 校长 `principal` | 看人力核验后的名单 | 终审后交招聘团队办理入职 | 录用确认与实际入职分别计数 |
| 导师主管 `mentor_supervisor` | 看未配对、需改派和交接进度 | 分配导师，核查接续，按授权处理求助 | 配对成功后还需新导师确认交接 |
| 导师 `mentor` | 看本人学员的目标、验证日和课堂反馈 | 观察、答复、建议试教、转正初评，交项目 | 不代项目确认实际授课，不接收保密原文 |
| 新师 `new_teacher` | 查看今天的重点与可获得的帮助 | 练习、打卡、看反馈、选择是否求助 | 个人自检与内部观察隔离，未答保留未知 |
| 项目主管 `project_supervisor` | 处理排课、接班、复查和转正待办 | 确认事实、安排支持、核实月报，必要时交经理 | 只处理所辖项目和授权接收事项 |
| 项目经理 `project_manager` | 查看跨岗位问题和复核依据 | 协调机会、接收转岗、核实特殊转正事项 | 项目范围不因进入统计页扩大 |
| 教管经理 `teaching_center_mgr` | 定位跨团队中断和复核事项 | 协调师训与导师、处理复核和授权求助 | 分开处理保密事项、业务观察和审批依据 |
| 总监 `director` | 确定需要介入的项目、待批事项 | 录用审批、培养与留存复盘、例外协调 | 先看观察期和数据完整程度再判断 |
| 管理员 `sys_admin` | 核对账号、权限、配置与导入结果 | 维护基础配置和操作记录，异常交业务负责人 | 技术管理权不自动代表业务审批或求助处理权 |

特别检查兼任账号。默认跨项目范围角色与项目角色兼任时，档案范围可能扩大。应以实际账号核对可读字段、可执行动作、通知接收人和导出结果四项。

## 3. 部门交接与责任建议

执行人负责动作，最终负责人检查完成证据。当前有多个处理角色时，表中提出的唯一负责岗位是试点建议。不能据此扩大默认授权。

| 交接 | 执行人 → 建议最终负责人 | 接收方看什么 | 完成证据与中断处理 |
|---|---|---|---|
| R01–03 建档到分班 | 招聘专员 → 招聘主管 | 师训核对编号、项目、批次 | 可唯一定位；资料冲突退回核实，不据姓名合并 |
| R04–06 资格到结论 | 师训专员 → 培训主管 | 培训师看本轮资格、评委意见 | 达标、免门槛或积分特批只解决终试资格；通过前另查本期本轮完整评分，旧轮不抵用 |
| R07–08 转岗与录用 | 培训师 → 各步审批人 | 目标项目确认接收，随后总监、人力、校长依次处理 | 各步有结论和时间；退回原项目时再次可办，补材料仍由人力跟进 |
| R08–10 录用后的到岗与退出 | 招聘专员与招聘主管均可在权限内登记放弃 | 岗前营、导师主管、项目看实际到岗与资源状态；退出说明只给有登记权限的招聘人员 | 预排不计入职。本人明确放弃且无使用证据时释放未用预排，保留录用历史 |
| R11–12 入职到带教 | 导师主管 → 导师主管 | 现任导师看脱敏摘要和未完成目标 | 收到交接后建立首个练习；改派后旧人不能继续写 |
| R13–15 上课到复查 | 导师、排课协调人 → 项目主管 | 项目看建议与排课，导师看具体帮助和约定日期 | 等待机会与等待能力验证分开；导师反馈后项目复查 |
| R16–18 求助与回访 | 授权接单人 → 建议指定当班负责人 | 仅授权团队见必要信息，新师仅见给自己的回复 | 记录接单、首回、实际帮助和本人反馈；无人接单时接替，仍困难可重开 |
| R19–21 转正与复核 | 导师、主管 → 本次有权终审者 | 经理或教管看核查月、客诉及补充依据 | 保留退回原因或延期目标，重新评估后记录结论 |
| R22–24 离岗与研究 | 招聘主管、分析人员 → 总监 | 核对入职归属、离岗日期、观察期及未知人数 | 更正与撤销后账号、分母、待办一致，研究结论只用于改进方案 |

## 4. 独立状态与例外路径

| 对象 | 状态如何变化 | 必须核对的例外与恢复 |
|---|---|---|
| 档案和报名 | 待入营 → 职前培训中；二培待分班 → 新轮报名 | 重复入营不清分，调期与二培分开；撤回分班、未到、退营、恢复后核对账号和历史 |
| 录用 | 培训师 → 总监 → 人力 → 校长 → 待入职 | 目标项目未接收回到原培训师，核验备注与补件不推进；超过再培训上限不可继续二培 |
| 待入职退出 | 待入职 → 已放弃入职 | 不记作离职或撤回录用；档案和终审保留。未用导师名额、预排与专属候选人账号解除，员工兼岗账号不动。误登记与重返待定 |
| 岗前营 | 预排 → 实际入职 → 在营 → 结营 | 多营同时存在时最后一个结束才进入试用期；重开不倒退、不激活已取消的预排 |
| 导师关系 | 未分配 → 已分配待确认 → 已交接 → 改派待重新确认 | 同一人重复操作不制造新交接，换回原导师也需按新分配确认 |
| 成长目标 | 待练习 → 待验证 → 已达成或继续练习 | 改期保留下一次验证日，错误目标可撤回，旧版本不能覆盖新记录 |
| 授课事实 | 建议试教、真实授课、独立授课、持续带班、稳定履职各自记录 | 按项目、岗位、课型分别判断；临时代课不等同于接班。错误事实可撤销，重新计算待办 |
| 日常协助 | 安排支持 → 导师反馈 → 项目复查 | 已改善、仍需支持、暂无观察机会分列。后两项需明确下一次动作 |
| 私密求助 | 待跟进 → 跟进中 → 已解决 → 可重开 | 可直接回复并结案，也可先跟进。本轮须有本人可见的回复才可结案；重开保留旧对话，另需新回复。结案不代表本人认可或已改善 |
| 转正单 | 待主管审批 → 退回重评、待复核、延期观察或锁定 | 复核可退回。确认延期进入下一轮，截止日仍观察，北京时间次日 00:00 起可重提。提前例外未开放；终止试用已归档时先处理离职撤销 |
| 离职 | 在岗 → 已离职 → 更正或撤销恢复 | 日期介于入职日与今天；本人主键不随姓名和日期变化，旧表未关联记录单列 |

## 5. 数据来源、用途与责任

下表覆盖 [Prisma 模型](../prisma/schema.prisma)。同一信息由负责业务写入，其他页面从来源读取。人员身份、报名轮次、项目归属和统计窗口不能互相替代。

| 来源模型 | 写入场景 | 谁使用，按什么关联 |
|---|---|---|
| `User`、`SystemConfig` | 账号、角色权限、规则和资源配置 | 登录、菜单和服务端校验；新师账号关联本人的档案 |
| `TeacherProfile`、`AssessmentRecord` | 建档、附件和测评 | 以档案 ID 关联；候选人编号用于导入核对，附件受单独授权限制 |
| `PreServiceTemplate`、`Cohort` | 职前模板与期次 | 资格计算按当期配置，不能用最新创建期次猜测历史归属 |
| `PreServiceEnrollment`、`PreServiceScore`、`PreServiceSubmission`、`LeaveRequest` | 分班、计分、反思、请假 | 资格优先取人、批次、轮次对应报名；仅无报名历史的首轮旧档兼容汇总 |
| `FinalExamRecord`、`AdmissionApproval` | 评分与录用意见 | 审批可关联报名。评分按人和轮次区分；同轮调期再按报名状态和时间隔开，旧成绩仍无独立批次列，补录前必须核对 |
| `OnboardingCamp`、`OnboardingEnrollment`、`OnboardingPointLog`、`OnboardingRedemption`、`ObservationTask`、`ContestScore` | 岗前报名、积分兑换、听课反思、赛课 | 岗前营独立于职前批次和入职月，按营期核账 |
| `MentorProfile`、`MentorAssignmentLog`、`HandoffReceipt` | 配对、改派、确认交接 | 确认对应本次分配；旧导师交接回执不可复用 |
| `MentorshipLog`、`AbilityObservation`、`GrowthGoal`、`GrowthEvent` | 快录、打卡、能力观察、练习及反馈 | 从一条记录衍生个人轨迹和项目任务，内部单次评分与本人反馈分开 |
| `PracticeEvent` | 各课型实际上岗、支持、复查、撤销 | 按当时项目、职责、课型与版本关联；事件时间和录入顺序分别保留 |
| `AdaptationResponse`、`TeacherSupportTicket` | 自愿问答、求助、本人复问 | 跳过、自留与授权求助分开；匿名对处理方隐藏身份，库内仍关联本人供查看与复问。内部备注不发给本人；允许分享原求助也不附带支持团队答复 |
| `TeachingMetrics`、`ProbationReview` | 业务月报、转正意见及核查历史 | 按人和月核对，漏报与零值分开，复核沿用本轮初审月份 |
| `CareerEvent`、`ChurnRecord` | 入职快照、变动、离职及更正 | 保留入职时项目和岗位；无可靠身份的旧离职不直接并入个人长期记录 |
| `SavedAnalyticsMetric`、`ResearchPlan` | 保存指标、个人研究条件 | 公共指标与个人方案分权，重新查询仍按当前授权过滤 |
| `Notification`、`WebhookDeliveryLog`、`ConfigAuditLog`、`SensitiveAuditLog` | 通知、外部投递结果、配置及敏感操作记录 | 投递成功只证明送达渠道，不能用作已处理证明 |

### 关键指标及误读防护

- **留存**。入职日为第 1 天，第 N 天结束后纳入。提前离开的人员也等满同一观察期。分母为可核实的成熟人员，分子为其中未在前 N 天离开的人员。未满、异常、缺日期另列；空分母显示暂无。见[留存计算](../src/lib/retention.ts)。
- **首次独立和持续带班**。按实际事件日期衡量。分别报告已建议、已获得机会、实际发生、未观察和已离开的人数。仅一次独立体验课不能推断全岗位胜任。见[授课事实](../src/lib/practice.ts)。
- **转正依据**。先检查初审前一自然月的两类客诉，再检查后续新增客诉。分开显示无适用月份、缺报、部分缺项、已填零和有客诉。见[核查逻辑](../src/lib/quality.ts)。
- **帮助效果**。当前看板的已处理和已解决按状态计数。建议另报首回、措施已执行、本人反馈有帮助三项，未回答单列，不用结案代替效果。见[分析逻辑](../src/app/api/analytics/route.ts#L407)。
- **历史研究**。职前批次回答招培问题，入职月回答入职后表现，当前项目回答今天谁负责。归属变更、缺快照、没有观察机会都应单列。见[研究设计](TEACHER_COHORT_AUDIT.md)。

## 6. 代码入口索引

编号对应[需求与审计清单](PRODUCT_AUDIT.md)。这里列出静态映射，单次页面打开不能证明其所有操作通过。

| 页面 | 主要任务 | 需求 |
|---|---|---|
| [`/admissions`](../src/app/admissions/page.tsx) | 分角色录用队列及接收 | R06 R07 R08 |
| [`/analytics`](../src/app/analytics/page.tsx) | 经营分析、月报对照、研究 | R19 R23 R24 |
| [`/final-exam`](../src/app/final-exam/page.tsx) | 抽签、评委评分、转岗 | R02 R06 R07 |
| [`/login`](../src/app/login/page.tsx) | 登录、激活 | R25 |
| [`/mentor`](../src/app/mentor/page.tsx) | 带教记录、交接、验证、转正 | R12 R13 R20 |
| [`/mentors`](../src/app/mentors/page.tsx) | 导师资源与配对 | R11 |
| [`/my-growth`](../src/app/my-growth/page.tsx) | 个人成长、备课、回访、求助 | R12 R15 R16 R17 R18 |
| [`/onboarding-camp`](../src/app/onboarding-camp/page.tsx) | 岗前营期、积分、听课和赛课 | R10 |
| [`/`](../src/app/page.tsx) | 工作台、待办、私密回复 | R14 R17 R21 R26 |
| [`/preservice`](../src/app/preservice/page.tsx) | 职前分班、训练、请假和资格 | R03 R04 R05 |
| [`/settings/audit`](../src/app/settings/audit/page.tsx) | 操作记录与筛选 | R26 |
| [`/settings/import`](../src/app/settings/import/page.tsx) | 候选人、抽签、评委、月报、离职导入 | R01 R02 R19 R22 |
| [`/settings`](../src/app/settings/page.tsx) | 分权设置入口 | R25 R26 |
| [`/settings/rbac`](../src/app/settings/rbac/page.tsx) | 角色授权与恢复 | R25 |
| [`/settings/rules`](../src/app/settings/rules/page.tsx) | 规则、教学资源、消息渠道 | R15 R26 |
| [`/settings/users`](../src/app/settings/users/page.tsx) | 账号、激活与停用 | R25 |
| [`/teachers/[id]`](../src/app/teachers/[id]/page.tsx) | 个人档案、资料、上课、转正与离职 | R09 R14 R19 R20 R21 R22 |
| [`/teachers`](../src/app/teachers/page.tsx) | 建档、筛选和入职清单 | R01 R08 R09 |

| 服务入口 | 已导出方法 | 需求 |
|---|---|---|
| [`/api/adaptation`](../src/app/api/adaptation/route.ts) | GET、POST | R16 R18 |
| [`/api/admissions`](../src/app/api/admissions/route.ts) | GET、POST | R06 R07 R08 |
| [`/api/analytics/metrics`](../src/app/api/analytics/metrics/route.ts) | GET、POST、PATCH、DELETE | R24 |
| [`/api/analytics/research`](../src/app/api/analytics/research/route.ts) | GET、POST | R24 |
| [`/api/analytics`](../src/app/api/analytics/route.ts) | GET | R17 R19 R23 |
| [`/api/audit`](../src/app/api/audit/route.ts) | GET、POST | R26 |
| [`/api/auth/activate`](../src/app/api/auth/activate/route.ts) | POST | R25 |
| [`/api/auth/login`](../src/app/api/auth/login/route.ts) | POST | R25 |
| [`/api/auth/logout`](../src/app/api/auth/logout/route.ts) | POST | R25 |
| [`/api/auth/me`](../src/app/api/auth/me/route.ts) | GET | R25 |
| [`/api/auth/password`](../src/app/api/auth/password/route.ts) | POST | R25 |
| [`/api/cohorts`](../src/app/api/cohorts/route.ts) | GET、POST、PATCH、DELETE | R03 |
| [`/api/config`](../src/app/api/config/route.ts) | GET、PATCH | R15 R25 R26 |
| [`/api/files/parse-gpi`](../src/app/api/files/parse-gpi/route.ts) | POST | R01 |
| [`/api/files`](../src/app/api/files/route.ts) | GET | R01 |
| [`/api/files/upload`](../src/app/api/files/upload/route.ts) | POST | R01 |
| [`/api/final-exam`](../src/app/api/final-exam/route.ts) | POST、DELETE、PUT、PATCH | R06 R07 |
| [`/api/growth-assistant`](../src/app/api/growth-assistant/route.ts) | POST | R13 R24 |
| [`/api/import`](../src/app/api/import/route.ts) | POST | R01 R02 R19 R22 |
| [`/api/mentors/assign`](../src/app/api/mentors/assign/route.ts) | POST | R11 R12 |
| [`/api/mentors`](../src/app/api/mentors/route.ts) | GET、POST、PATCH、DELETE | R11 |
| [`/api/mentorship`](../src/app/api/mentorship/route.ts) | POST、PATCH、DELETE | R13 R14 |
| [`/api/notifications`](../src/app/api/notifications/route.ts) | GET、PATCH、POST | R11 R14 R17 R20 R26 |
| [`/api/onboarding-camp`](../src/app/api/onboarding-camp/route.ts) | GET、POST、PATCH、DELETE | R10 |
| [`/api/preservice`](../src/app/api/preservice/route.ts) | GET、PATCH、PUT、POST | R03 R04 R05 |
| [`/api/preservice/templates`](../src/app/api/preservice/templates/route.ts) | GET、POST、PATCH、DELETE | R03 R05 |
| [`/api/probation`](../src/app/api/probation/route.ts) | POST | R19 R20 R21 R22 |
| [`/api/rbac`](../src/app/api/rbac/route.ts) | GET、PATCH | R25 |
| [`/api/support-tickets`](../src/app/api/support-tickets/route.ts) | GET、POST、PATCH | R17 R18 |
| [`/api/teachers/[id]/growth`](../src/app/api/teachers/[id]/growth/route.ts) | GET、POST | R12 R13 R14 |
| [`/api/teachers/[id]`](../src/app/api/teachers/[id]/route.ts) | GET、PATCH、DELETE | R01 R09 R19 R22 |
| [`/api/teachers`](../src/app/api/teachers/route.ts) | GET、POST | R01 R09 R14 |
| [`/api/users`](../src/app/api/users/route.ts) | GET、POST、PATCH、DELETE | R25 |
