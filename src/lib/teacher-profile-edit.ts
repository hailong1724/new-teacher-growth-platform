// Compare normalized editor values with the same snapshot, not the raw API response.
// A display fallback (for example "待补录") must never be sent as a new fact.
export function changedProfileFields<T extends Record<string, string | number>>(
  initial: T, draft: T
) {
  return Object.fromEntries(Object.entries(draft).filter(([key, value]) => initial[key] !== value));
}

export function profileVersionMatches(updatedAt: Date, version: unknown) {
  return typeof version === "string" && version === updatedAt.toISOString();
}

