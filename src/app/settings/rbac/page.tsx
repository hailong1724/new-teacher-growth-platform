"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { RolePermissionsPanel } from "@/components/RolePermissionsPanel";
import { PageWrapper } from "@/components/ui/MotionPrimitives";
import { StatusBadge } from "@/components/ui/Primitives";
import { PageHeaderBar } from "@/components/ui/StandardListPage";
import { ROLES } from "@/lib/domain";

export default function SettingsRbacPage() {
  const { user, can } = useAuth();
  const canManageRbac = can("manage_rbac");

  if (user && !canManageRbac) {
    return <SettingsNoAccess />;
  }

  return (
    <PageWrapper className="space-y-3 text-(--page-text)">
      <PageHeaderBar
        title="岗位权限"
        meta={
          user ? (
            <StatusBadge tone="neutral" label={`${user.name} · ${ROLES[user.role]?.label || user.role}`} />
          ) : undefined
        }
        actions={
          can("manage_users") ? (
            <Link href="/settings/users" className="btn-secondary text-xs font-semibold">
              员工账号 <ArrowRight className="size-3.5" />
            </Link>
          ) : undefined
        }
      />

      <RolePermissionsPanel />
    </PageWrapper>
  );
}
