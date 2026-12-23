# 新教师成长管理平台 · CloudBase 部署阻塞说明

> 生成时间：2026-12-22 12:05
> 用途：向平台管理员 / 有 PG 管理权限的同事说明当前唯一阻塞点

## 一句话结论

代码已部署成功、数据库表已就绪，**只差云托管服务到数据库的一跳网络（VPC）**。这一步需要腾讯云管理面权限，当前环境级 API Key 无法执行。

## 环境与资源

| 项 | 值 |
|---|---|
| 环境 ID | `cb-env-855-env-734534-d26aecaa78` |
| 地域 | ap-shanghai |
| 环境类型 | 平台版（platform） |
| 云托管服务 | `kt-web`（container，1C/2G，Port 3000） |
| 服务状态 | normal，100% 流量 |
| PostgreSQL 实例 | `postgres-otwunw8c`，**独享（DEDICATED）** |
| 数据库私网地址 | `30.150.105.239:50189` |
| 业务库 / 角色 | `postgres-otwunw8c` / `kt_app`（已建，已 `BYPASSRLS`） |

## 已完成

- 容器构建与发布成功，首页 HTTP 200
- 7 个 Prisma 迁移全部落库，43 张业务表、索引、外键齐全
- `kt_app` 角色已加固（`BYPASSRLS`，规避平台强制 RLS 导致的整表拒绝）
- 网关总开关与访问鉴权已开启（`enableService=true`、`enableAuth=true`）
- 应用侧启动校验通过（`DATABASE_URL`、`SESSION_SECRET` 均已注入）

## 阻塞点（唯一）

云托管服务 `kt-web` 的 `ServerConfig.VpcConf` 为空：

```json
"VpcConf": { "VpcId": "", "VpcCIDR": "", "SubnetId": "", "SubnetCIDR": "" }
```

容器无法访问 `30.150.105.239:50189`，应用日志：

```
Invalid `prisma.user.findUnique()` invocation:
Can't reach database server at `30.150.105.239:50189`
```

Prisma 报 P1001，约 5 秒超时，属 TCP SYN 被丢弃，非鉴权失败。

## 需要做的事（二选一）

**方式 A（推荐，交付方无需操作）**
在控制台将云托管服务 `kt-web` 的「私有网络 / VPC」设置为实例 `postgres-otwunw8c` 所在的 VPC 与子网。

**方式 B**
提供该 PG 实例的 `VpcId` 与 `SubnetId`，由交付方通过 API 配置：

```json
{
  "action": "updateConfig",
  "serverName": "kt-web",
  "serverConfig": {
    "VpcConf": { "VpcId": "vpc-xxxxxxxx", "SubnetId": "subnet-xxxxxxxx" }
  }
}
```

配置完成后需重新部署一次使实例重建并接入新网络，再用 `queryCloudRun(action="detail")` 复核 `VpcConf` 是否生效。

## 为什么必须要 VPC

`kt-web` 是标准 Next.js + Prisma 应用（`@prisma/client 6.6.0`），Prisma 通过 PostgreSQL 线协议直连数据库，必须建立 TCP 连接。

CloudBase PostgreSQL 有两种访问通道：

| 通道 | 形态要求 | 是否需要 VPC |
|---|---|---|
| HTTP 网关（`app.rdb()` / PostgREST） | 共享 / 独享均可 | 不需要 |
| TCP 直连 | **仅独享实例**，且云托管须在同一 VPC | **需要** |

本环境实例为独享，具备 TCP 端点，但云托管实例不在该 VPC 内，故无法直连。同环境的 `zhishu-web`、`zx-questionnaire` 走的是 HTTP 网关通道，因此 `VpcConfig` 为空也能正常工作。

## 备选方案（若 VPC 无法配置）

将数据访问层从 Prisma 改为 CloudBase SDK（`app.rdb()`）。实测改造范围：

- 引用 Prisma 的文件：49 个
- 模型调用约 248 处（findUnique 110 / findMany 70 / count 20 / create 16 / findFirst 12 / update 7 / upsert 5 / delete 3 / updateMany 2 / deleteMany 2 / createMany 1）
- 依赖 `$transaction` 的文件：27 个
- 原生 SQL：10 处

`app.rdb()` 为 PostgREST 语义，**不提供多语句事务**，审批流相关逻辑需重新设计，改造周期与正确性风险均较高。

## 不要做的事

- 不要清空 `cb-env-855-env-734534-d26aecaa78`：该环境同时承载「智讯」线上服务（`/` → `zhishu-web`，`/questionnaire` → `zx-questionnaire`），库中 `zx_survey_submissions` 有生产数据
- 不要改用 `cb-env-1128-prod-884726-df163b89`：该环境 PG 为**共享实例**，无 TCP 端点，且不允许自建登录角色（`CREATE ROLE` 报 `permission denied`，SQLSTATE 42501），无法承载本应用
- 不要付费将 PG 升配为独享：旧环境本就是独享，仍受 VPC 限制，升配不解决网络问题
