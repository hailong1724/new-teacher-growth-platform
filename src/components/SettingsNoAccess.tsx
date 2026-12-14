"use client";

import React from "react";
import Link from "next/link";
import { Shield } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { PageWrapper } from "@/components/ui/MotionPrimitives";
import { getDefaultHomePath } from "@/lib/domain";

export function SettingsNoAccess({
  title = "当前账号暂未开通系统管理权限，如需调整请联系系统管理员。",
}: {
  title?: string;
}) {
  const { user } = useAuth();
  const homePath = user ? getDefaultHomePath(user.role) : "/";

  return (
    <PageWrapper className="py-12">
      <div className="card-surface p-8 max-w-lg mx-auto text-center space-y-4">
        <Shield className="w-10 h-10 text-muted mx-auto" />
        <div className="text-base font-bold text-(--page-text)">{title}</div>
        <Link
          href={homePath}
          className="btn-primary-glow inline-flex items-center px-5 py-2 rounded-xl text-xs font-semibold"
        >
          返回我的工作台
        </Link>
      </div>
    </PageWrapper>
  );
}
