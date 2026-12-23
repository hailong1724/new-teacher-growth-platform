// Menu links have plain paths. Compare full segments in the already-authorized
// menu only; a sibling such as /mentors is never a child of /mentor.
export function activeNavHref(pathname: string, items: readonly { href: string }[]) {
  let current = "";
  for (const { href } of items) {
    if (href.length > current.length && (pathname === href || (href !== "/" && pathname.startsWith(href + "/")))) {
      current = href;
    }
  }
  return current;
}

// A task category can contain people, approvals, assignments or replies.
// A notification about the same work is not an additional task.
export function notificationIndicator(unread: number, categories: number) {
  return {
    number: unread > 0 ? unread > 99 ? "99+" : String(unread) : "",
    dot: unread === 0 && categories > 0,
    label: `未读消息 ${unread} 条，待办 ${categories} 类`,
  };
}

const EXECUTIVE_DASHBOARD_ROLES = new Set([
  "principal",
  "director",
  "teaching_center_mgr",
  "project_manager",
  "project_supervisor",
]);

/**
 * 首页导航称呼与实际落地内容对齐：
 * - 高层与项目管理者（校长/总监/教管经理/项目经理/项目主管）看到的是全局「新师数据看板」；
 * - 一线主管与专员看到的是各自的「今日工作台」。
 */
export function homeNavLabel(roles: readonly string[]): string {
  return roles.some((role) => EXECUTIVE_DASHBOARD_ROLES.has(role))
    ? "新师数据看板"
    : "今日工作台";
}

/**
 * 按当前角色的工作权重拆分并排序侧栏导航：
 * - primary：严格按照各角色在 rolePrimaryNav 中的先后顺序提取可见项；
 * - secondary：其余有权限的关联协查项，保持原有业务流顺排。
 */
export function splitNavByRolePriority<T extends { href: string }>(
  visibleItems: readonly T[],
  roles: readonly string[],
  rolePrimaryNav: Record<string, readonly string[]>
): { primary: T[]; secondary: T[] } {
  const byHref = new Map<string, T>();
  for (const item of visibleItems) {
    byHref.set(item.href, item);
  }

  const orderedPrimaryHrefs: string[] = [];
  const primarySet = new Set<string>();
  for (const role of roles) {
    for (const href of rolePrimaryNav[role] ?? []) {
      if (!primarySet.has(href)) {
        primarySet.add(href);
        orderedPrimaryHrefs.push(href);
      }
    }
  }

  const primary: T[] = [];
  for (const href of orderedPrimaryHrefs) {
    const item = byHref.get(href);
    if (item) primary.push(item);
  }

  if (primary.length === 0) {
    return { primary: [...visibleItems], secondary: [] };
  }

  const secondary = visibleItems.filter((item) => !primarySet.has(item.href));
  return { primary, secondary };
}
