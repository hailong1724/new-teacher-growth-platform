"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

// 手动切换页签不改变地址。再次打开相同待办时，路由参数不会触发更新。
const reopen = "work-item-reopened";

export function reopenWorkItem(href: string) {
  const target = new URL(href, window.location.href);
  if (target.pathname === window.location.pathname && target.search === window.location.search) {
    window.dispatchEvent(new Event(reopen));
  }
}

export function useWorkItemNavigation() {
  const params = useSearchParams();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const again = () => setRevision(v => v + 1);
    window.addEventListener(reopen, again);
    return () => window.removeEventListener(reopen, again);
  }, []);
  return { params, visitKey: revision + ":" + params.toString() };
}
