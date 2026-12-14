"use client";

import Link from "next/link";
import { ArrowUpRight, FileSearch, FileSpreadsheet, Shield, Sliders, Users } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { PageWrapper } from "@/components/ui/MotionPrimitives";
import { allowedImportKinds } from "@/lib/rbac";
import { BentoCard } from "@/components/ui/Primitives";

const sections = [
  { permission: "manage_users", href: "/settings/users", icon: Users,
    title: "员工与新师账号", description: "管理账号和负责项目，为新师生成激活邀请。" },
  { permission: "manage_config", href: "/settings/rules", icon: Sliders,
    title: "业务规则与提醒", description: "设置转正评估、带教提醒和项目选项。" },
  { permission: "import_data", href: "/settings/import", icon: FileSpreadsheet,
    title: "批量导入资料", description: "下载 Excel 模板，预览并导入填好的表格。" },
  { permission: "manage_rbac", href: "/settings/rbac", icon: Shield,
    title: "角色可见权限", description: "选择各岗位能查看的资料和可执行的操作。" },
  { permission: "view_audit_logs", href: "/settings/audit", icon: FileSearch,
    title: "隐私查看记录", description: "查询谁查看了测评资料或导出了报表。" },
] as const;

export default function SettingsIndexPage() {
  const { user, loading, can } = useAuth();
  if (loading || !user) {
    return (
      <PageWrapper className="py-12 text-center text-sm text-secondary">
        {loading ? "正在为你加载设置…" : "请先登录，再查看可用的设置。"}
      </PageWrapper>
    );
  }

  const available = sections.filter(({ permission }) =>
    permission === "import_data" ? allowedImportKinds(can).length > 0 : can(permission)
  );
  if (!available.length) return <SettingsNoAccess />;

  return (
    <PageWrapper className="space-y-6 text-(--page-text)">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight">设置中心</h1>
        <p className="mt-1 text-sm text-secondary">根据你的岗位权限，可以管理以下内容。</p>
      </header>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {available.map(({ href, title, description, icon: Icon }) => (
          <Link key={href} href={href} className="group rounded-2xl">
            <BentoCard interactive className="h-full">
              <div className="mb-4 flex items-center justify-between">
                <span className="surface-brand-soft rounded-xl p-2.5"><Icon aria-hidden className="size-5" /></span>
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
