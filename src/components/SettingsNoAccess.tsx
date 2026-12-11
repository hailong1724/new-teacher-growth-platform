"use client";

import React from "react";
import Link from "next/link";
import { Shield } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { PageWrapper } from "@/components/ui/MotionPrimitives";
import { getDefaultHomePath } from "@/lib/domain";

export function SettingsNoAccess({
  title = "当前角色无权访问系统管理与配置（请联系系统管理员处理或授权）",
}: {
  title?: string;
}) {
  const { user } = useAuth();
  const homePath = user ? getDefaultHomePath(user.role) : "/";

  return (
    <PageWrapper className="py-12">
      <div className="card-surface p-8 max-w-lg mx-auto text-center space-y-4">
        <Shield className="w-10 h-10 text-slate-400 mx-auto" />
        <div className="text-base font-bold text-slate-900">{title}</div>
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
