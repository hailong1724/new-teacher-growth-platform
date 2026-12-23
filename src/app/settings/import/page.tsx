"use client";

import React from "react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { ImportWorkbookPanel } from "@/components/ImportWorkbookPanel";
import { PageWrapper } from "@/components/ui/MotionPrimitives";
import { StatusBadge } from "@/components/ui/Primitives";
import { PageHeaderBar } from "@/components/ui/StandardListPage";
import { allowedImportKinds } from "@/lib/rbac";
import { displayRoleLabel } from "@/lib/ui-copy";

export default function SettingsImportPage() {
  const { user, can } = useAuth();
  const allowedKinds = allowedImportKinds(can);
  if (!allowedKinds.length) return <SettingsNoAccess />;

  return (
    <PageWrapper className="space-y-3 text-(--page-text)">
      <PageHeaderBar
        title="批量导入"
        infoTip="先选资料类型与归属期次，再上传标准模板、抽签助手或评委打分表，预览确认后即可导入。"
        meta={
          user ? (
            <StatusBadge tone="neutral" label={`${user.name} · ${displayRoleLabel(user.role)}`} />
          ) : undefined
        }
      />

      <ImportWorkbookPanel key={[user?.id, ...allowedKinds].join(",")} allowedKinds={allowedKinds} />
    </PageWrapper>
  );
}
