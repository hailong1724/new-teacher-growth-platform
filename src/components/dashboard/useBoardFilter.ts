import { useState } from "react";

// 工作台仅在客户端登录完成后挂载。把非敏感筛选保存在当前历史条目，返回时重新校验可选范围。
export function useBoardFilter<T extends string>(key: string, choices: readonly T[], fallback: T) {
  const [selection, setSelection] = useState<T>(() => {
    const saved = typeof window === "undefined" ? null : window.history.state?.dashboard?.[key];
    return choices.includes(saved) ? saved : fallback;
  });
  function select(value: T) {
    setSelection(value);
    const { history } = window;
    history.replaceState({ ...history.state, dashboard: { ...history.state?.dashboard, [key]: value } }, "");
  }
  return [choices.includes(selection) ? selection : fallback, select] as const;
}
