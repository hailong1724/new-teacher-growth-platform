import { useState } from "react";
import { useVisit } from "./ListVisit";

// Keep only the validated choice in the current visit. The server still
// supplies every option and every row again when returning from a dossier.
export function useBoardFilter<T extends string>(key: string, choices: readonly T[], fallback: T) {
  const visit = useVisit();
  const [selection, setSelection] = useState<T>(() => {
    const saved = visit?.filters[key] as T;
    return choices.includes(saved) ? saved : fallback;
  });
  function select(value: T) {
    setSelection(value);
    if (visit) visit.filters[key] = value;
  }
  return [choices.includes(selection) ? selection : fallback, select] as const;
}
