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
