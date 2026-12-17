"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "../AuthContext";

const labels = { "/": "返回工作台名单", "/teachers": "返回档案列表", "/admissions": "返回录用审批列表" };
type Source = keyof typeof labels;
const executiveList = '[data-visit-list="executive"]';
type Visit = {
  source: Source;
  filters: Record<string, string>;
  position?: { index: number; top: number; inner: [number, number][]; executive: boolean };
};
const Current = createContext<Visit | null>(null);
export const useVisit = () => useContext(Current);

// Navigation API identifies a *specific* history entry (not merely a route).
// Older browsers can still restore on native Back using the opaque history key.
type Entry = { key: string; index: number; url: string };
function navigation() {
  return (window as Window & { navigation?: { currentEntry?: Entry; entries(): Entry[] } }).navigation;
}
function entryKey() {
  return navigation()?.currentEntry?.key ?? window.history.state?.ktListKey;
}
function visitLinks() {
  return Array.from(document.querySelectorAll<HTMLAnchorElement>('main a[href^="/teachers/"], main a[href="/teachers"], main a[href^="/admissions"]'));
}
function ancestors(link: Element) {
  const parents: HTMLElement[] = [];
  for (let p = link.parentElement; p && p.tagName !== "MAIN"; p = p.parentElement) parents.push(p);
  return parents;
}

type Memory = Map<string, Visit>;
const Previous = createContext<Memory | null>(null);

function previousList(memory: Memory) {
  const nav = navigation(), current = nav?.currentEntry;
  if (!current || !nav || current.index < 1) return null;
  const previous = nav.entries()[current.index - 1];
  if (!previous?.url) return null;
  const visit = memory.get(previous.key);
  if (!visit?.position) return null;
  const url = new URL(previous.url);
  return url.origin === location.origin && url.pathname === visit.source ? visit : null;
}

// Only the signed-in shell keeps this memory. Never put names, rows, approval
// selections, forms or return URLs into local/session storage or history.
export function ListVisits({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const scope = JSON.stringify([user?.id, user?.role, user?.roles, user?.permissions, user?.project, user?.projects,
    user?.roleProjects, user?.teacherProfileId, user?.mentorProfileId]);
  return <VisitStore key={scope}>{children}</VisitStore>;
}

function VisitStore({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [memory] = useState<Memory>(() => new Map());
  if (Object.hasOwn(labels, pathname)) {
    return <ListEntry key={pathname} source={pathname as Source} memory={memory}>{children}</ListEntry>;
  }
  return <Previous.Provider value={memory}>{children}</Previous.Provider>;
}

function ListEntry({ children, source, memory }: { children: React.ReactNode; source: Source; memory: Memory }) {
  const { refresh } = useAuth();
  const [saved] = useState(() => memory.get(entryKey()));
  const [visit] = useState<Visit>(() => saved?.source === source ? saved : { source, filters: {} });
  const [checked, setChecked] = useState(visit !== saved);
  useEffect(() => {
    if (checked) return;
    // A different tab might have logged into another account. Check BEFORE
    // mounting the old filters or issuing the archive's filtered query.
    let live = true;
    refresh().then(() => { if (live) setChecked(true); });
    return () => { live = false; };
  }, [checked, refresh]);

  useEffect(() => {
    if (!checked) return;
    const save = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link || link.target || link.origin !== location.origin) return;
      if (!/^\/teachers\/[^/]+$/.test(link.pathname) &&
          !(source === "/" && ["/teachers", "/admissions"].includes(link.pathname))) return;
      const index = visitLinks().indexOf(link);
      if (index < 0) return;
      let key = entryKey();
      if (!key) {
        key = Array.from(crypto.getRandomValues(new Uint32Array(4))).join(".");
        history.replaceState({ ...history.state, ktListKey: key }, "");
      }
      visit.position = {
        index, top: window.scrollY, inner: ancestors(link).map(p => [p.scrollTop, p.scrollLeft]),
        executive: source === "/" && !!link.closest(executiveList),
      };
      memory.delete(key);
      memory.set(key, visit);
      if (memory.size > 12) memory.delete(memory.keys().next().value!);
    };
    document.addEventListener("click", save, true);
    return () => document.removeEventListener("click", save, true);
  }, [checked, memory, visit]);

  return checked ? <Current.Provider value={visit}>{children}</Current.Provider> :
    <p role="status" className="py-12 text-center text-sm text-secondary">正在核对权限并刷新名单…</p>;
}

// Reopen only the surrounding disclosure and focus the same list position.
// Rows are freshly fetched by the page; a removed row cannot restore old data.
export function useListPosition(ready: boolean) {
  const visit = useVisit();
  useEffect(() => {
    const pos = visit?.position;
    if (!ready || !pos) return;
    const frame = requestAnimationFrame(() => {
      const links = visitLinks();
      const nav = navigation(), current = nav?.currentEntry;
      // A refresh can reorder or remove a candidate. Compare the actual forward
      // entry in this tab without retaining the person's identifier ourselves.
      const next = nav && current ? nav.entries()[current.index + 1]?.url : undefined;
      const atRow = links[pos.index];
      const roster = pos.executive ? document.querySelector<HTMLElement>(executiveList) : null;
      const target = next ? new URL(next) : null;
      // A teacher can also appear elsewhere on the workbench. Never jump to
      // a different section, or to whoever now occupies the old row number.
      const link = pos.executive
        ? links.find(a => roster?.contains(a) && a.origin === target?.origin && a.pathname === target.pathname)
        : next && atRow?.href !== next ? links.find(a => a.href === next) : atRow;
      if (link) {
        const parents = ancestors(link);
        parents.forEach(p => { if (p instanceof HTMLDetailsElement) p.open = true; });
        parents.forEach((p, i) => {
          const [top, left] = pos.inner[i] ?? [0, 0];
          if (top) p.scrollTop = top;
          if (left) p.scrollLeft = left;
        });
        link.focus({ preventScroll: true });
      }
      if (!link && roster) {
        roster.focus({ preventScroll: true });
        roster.scrollIntoView({ block: "start", behavior: "instant" });
      } else {
        window.scrollTo({ top: pos.top, behavior: "instant" });
        if (link && link !== atRow) link.scrollIntoView({ block: "center", behavior: "instant" });
      }
      delete visit.position;
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, visit]);
}

export function DossierReturn() {
  const memory = useContext(Previous);
  const path = usePathname();
  const [visit, setVisit] = useState<Visit | null>(null);
  // Next may update browser history after this render. Wait for the
  // navigation to commit even when the dossier is ready immediately.
  React.useLayoutEffect(() => {
    setVisit(memory && previousList(memory));
  }, [memory, path]);
  const router = useRouter();
  const className = "inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-secondary hover:text-brand";
  // Do not interpret returnTo, referrer or history.length as authority to leave this application.
  return visit ? <button type="button" className={className} onClick={() => {
    if (memory && previousList(memory) === visit) router.back();
    else router.push("/teachers");
  }}>
    <ArrowLeft className="size-3.5" /> {visit.position?.executive ? "返回看板名单" : labels[visit.source]}
  </button> : <Link className={className} href="/teachers">
    <ArrowLeft className="size-3.5" /> 返回档案列表
  </Link>;
}
