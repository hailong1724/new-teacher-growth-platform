"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { RolePermissionsPanel } from "@/components/RolePermissionsPanel";
import { PageWrapper } from "@/components/ui/MotionPrimitives";
import { ROLES } from "@/lib/domain";

export default function SettingsRbacPage() {
  const { user, can } = useAuth();
  const canManageRbac = can("manage_rbac");

  if (user && !canManageRbac) {
    return <SettingsNoAccess />;
  }

  return (
    <PageWrapper className="space-y-6 text-(--page-text)">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-(--page-text) tracking-tight">
            角色可见与操作权限
          </h1>
          <p className="text-sm text-secondary mt-1">
            点选左侧岗位角色，查看并配置该岗位可查看的资料和可使用的功能。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {can("manage_users") && (
            <Link href="/settings/users" className="btn-secondary text-xs font-semibold">
              员工账号管理 <ArrowRight className="size-3.5" />
            </Link>
          )}
          {user && (
            <span className="text-xs px-3 py-1 rounded-full surface-subtle text-secondary font-semibold border border-(--border-subtle)">
              当前身份：{user.name}（{ROLES[user.role]?.label || user.role}）
            </span>
          )}
        </div>
      </div>

      <RolePermissionsPanel />
    </PageWrapper>
  );
}
