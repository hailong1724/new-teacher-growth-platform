"use client";

import { useEffect, useState } from "react";

export type PrimaryContact = {
  cohortId: string;
  round: number;
  trainerName: string | null;
  reason: string;
  opsOwnerName?: string | null;
};

export function reflectionDay(label: string) {
  return label.replace(/^day(\d+)$/i, "第$1天");
}

export function primaryLabel(row: Pick<PrimaryContact, "trainerName" | "reason">) {
  if (row.trainerName) return row.trainerName;
  return row.reason && row.reason !== "待指定" && row.reason !== "待安排"
    ? "待安排 · " + row.reason : "待安排";
}

export async function readTrainers<T>(query: string): Promise<T> {
  const response = await fetch("/api/preservice/trainers?" + query, {
    cache: "no-store", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("trainer query failed");
  const data = await response.json();
  const view = new URLSearchParams(query).get("view");
  const valid = view === "roster"
    ? typeof data?.canAssign === "boolean" && Array.isArray(data.rows)
    : view === "mine"
      ? Array.isArray(data?.submissions) && Number.isSafeInteger(data.total) &&
        Number.isSafeInteger(data.assignedCount) && data.pageSize > 0
      : data?.contact === null || (typeof data?.contact?.cohortId === "string" && Number.isInteger(data.contact.round));
  if (!valid || data.error) throw new Error("trainer data unavailable");
  return data;
}

// Bind each result to the requesting account, scope and page, including on the render before effects run.
export function useTrainerRead<T>(scope: string, query: string | null) {
  const [revision, setRevision] = useState(0);
  const key = JSON.stringify([scope, query, revision]);
  const [result, setResult] = useState<{ key: string; data?: T }>();
  useEffect(() => {
    if (!query) { setResult(undefined); return; }
    let active = true;
    readTrainers<T>(query).then(
      data => { if (active) setResult({ key, data }); },
      () => { if (active) setResult({ key }); },
    );
    return () => { active = false; };
  }, [key, query]);
  const current = result?.key === key ? result : undefined;
  return {
    data: current?.data,
    failed: !!current && !current.data,
    reload: () => setRevision(value => value + 1),
  };
}
