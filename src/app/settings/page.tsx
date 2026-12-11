"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";

export default function SettingsIndexPage() {
  const router = useRouter();
  const { user, loading, can } = useAuth();

  const canRbac = can("manage_rbac");
  const canUsers = can("manage_users");
  const canConfig = can("manage_config");
  const canImport = can("import_data");
  const canAudit = can("view_audit_logs");
  const hasAnyAccess = canRbac || canUsers || canConfig || canImport || canAudit;

  useEffect(() => {
    if (loading || !user || !hasAnyAccess) return;
    if (canRbac) {
      router.replace("/settings/rbac");
    } else if (canUsers) {
      router.replace("/settings/users");
    } else if (canConfig) {
      router.replace("/settings/rules");
    } else if (canImport) {
      router.replace("/settings/import");
    } else if (canAudit) {
      router.replace("/settings/audit");
    }
  }, [loading, user, hasAnyAccess, canRbac, canUsers, canConfig, canImport, canAudit, router]);

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-slate-500">
        正在进入系统管理...
      </div>
    );
  }

  if (user && !hasAnyAccess) {
    return <SettingsNoAccess />;
  }

  return (
    <div className="py-12 text-center text-sm text-slate-500">
      正在进入系统管理...
    </div>
  );
}
