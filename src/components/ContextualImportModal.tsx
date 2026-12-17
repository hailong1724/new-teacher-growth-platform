"use client";

import React from "react";
import { X } from "lucide-react";
import { ModalPortal } from "@/components/ui/MotionPrimitives";
import { ImportWorkbookPanel } from "@/components/ImportWorkbookPanel";
import type { ImportKind } from "@/lib/rbac";

export interface ContextualImportModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  allowedKinds: ImportKind[];
  defaultKind?: ImportKind;
  onImported?: () => void;
}

export function ContextualImportModal({
  open,
  onClose,
  title,
  subtitle,
  allowedKinds,
  defaultKind,
  onImported,
}: ContextualImportModalProps) {
  if (!allowedKinds.length) return null;

  return (
    <ModalPortal open={open} onClose={onClose} maxWidth="max-w-4xl">
      <div className="max-h-[85vh] space-y-4 overflow-y-auto pr-0.5 text-(--page-text)">
        <div className="flex items-start justify-between gap-3 border-b border-(--border-subtle) pb-3">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold tracking-tight">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-secondary">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭导入窗口"
            className="btn-secondary !p-2"
          >
            <X className="size-4" />
          </button>
        </div>

        <ImportWorkbookPanel
          compact
          allowedKinds={allowedKinds}
          defaultKind={defaultKind}
          onImported={onImported}
        />
      </div>
    </ModalPortal>
  );
}
