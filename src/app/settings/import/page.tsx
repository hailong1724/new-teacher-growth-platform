"use client";

import React from "react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { ImportWorkbookPanel } from "@/components/ImportWorkbookPanel";
import { PageWrapper } from "@/components/ui/MotionPrimitives";
import { StatusBadge } from "@/components/ui/Primitives";
import { allowedImportKinds } from "@/lib/rbac";
import { displayRoleLabel } from "@/lib/ui-copy";

export default function SettingsImportPage() {
  const { user, can } = useAuth();
  const allowedKinds = allowedImportKinds(can);
  if (!allowedKinds.length) return <SettingsNoAccess />;

  return (
    <PageWrapper className="space-y-6 text-(--page-text)">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-(--page-text) tracking-tight">
            批量导入资料
          </h1>
          <p className="text-sm text-secondary mt-1">
            先选资料类型与归属期次，再上传标准模板、抽签助手或评委打分表，预览确认后即可导入。
          </p>
        </div>
        {user && <StatusBadge tone="neutral" label={`${user.name}（${displayRoleLabel(user.role)}）`} />}
      </div>

      <ImportWorkbookPanel key={[user?.id, ...allowedKinds].join(",")} allowedKinds={allowedKinds} />
    </PageWrapper>
  );
}
