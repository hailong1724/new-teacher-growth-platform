"use client";

import Link from "next/link";
import { ArrowUpRight, ClipboardList, FileSearch, FileSpreadsheet, Sliders, Users } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { PageWrapper } from "@/components/ui/MotionPrimitives";
import { BentoCard } from "@/components/ui/Primitives";
import { PageHeaderBar } from "@/components/ui/StandardListPage";
import { displayRoleLabel } from "@/lib/ui-copy";

export default function SettingsIndexPage() {
  const { user, loading, can } = useAuth();
  if (loading || !user) {
    return (
      <PageWrapper className="py-12 text-center text-sm text-secondary">
        {loading ? "正在为你加载设置…" : "请先登录，再查看可用的设置。"}
      </PageWrapper>
    );
  }

  const available = [
    ...(can("manage_users") || can("manage_rbac")
      ? [
          {
            href: "/settings/users",
            icon: Users,
            title: "员工账号与权限",
            description: "账号、项目与岗位权限",
          },
        ]
      : []),
    ...(can("manage_config")
      ? [
          {
            href: "/settings/rules",
            icon: Sliders,
            title: "业务规则与提醒",
            description: "评分占比、带教提醒与选项",
          },
        ]
      : []),
    ...(can("manage_rubric_templates")
      ? [
          {
            href: "/settings/rubrics",
            icon: ClipboardList,
            title: "评分模板与分档",
            description: "模板版本、分档线与默认绑定",
          },
        ]
      : []),
    ...(can("view_audit_logs")
      ? [
          {
            href: "/settings/audit",
            icon: FileSearch,
            title: "隐私查看记录",
            description: "查看与导出记录"
          },
        ]
      : []),
    ...(can("import_data")
      ? [
          {
            href: "/settings/import",
            icon: FileSpreadsheet,
            title: "历史数据批量导入",
            description: "系统维护专用导入",
          },
        ]
      : []),
  ];

  if (!available.length) return <SettingsNoAccess />;

  return (
    <PageWrapper className="space-y-3 text-(--page-text)">
      <PageHeaderBar
        title="设置中心"
        count={available.length}
        infoTip={`当前身份：${user.name}（${displayRoleLabel(user.role)}），仅展示你有权访问的配置项。`}
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {available.map(({ href, title, description, icon: Icon }) => (
          <Link key={href} href={href} className="group rounded-2xl">
            <BentoCard interactive className="h-full">
              <div className="mb-4 flex items-center justify-between">
                <span className="surface-brand-soft rounded-xl p-2.5">
                  <Icon aria-hidden className="size-5" />
                </span>
                <ArrowUpRight aria-hidden className="size-4 text-muted group-hover:text-(--brand-text)" />
              </div>
              <h2 className="font-bold">{title}</h2>
              <p className="mt-1 text-sm leading-relaxed text-secondary">{description}</p>
            </BentoCard>
          </Link>
        ))}
      </div>
    </PageWrapper>
  );
}
