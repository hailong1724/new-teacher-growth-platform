import { TICKET_HANDLER_ROLES, type RoleKey } from "./domain";
import { isPermissionLocked, type PermissionKey } from "./rbac";
import type { RoleScope } from "./role-projects";

type DeskUser = { roles: RoleKey[]; permissions: PermissionKey[]; roleProjects?: RoleScope };

// Tailor the current workbench, not the account's API permissions. In
// particular, a second job's permissions must not imply a trainer assignment.
export function deskAccess(user: DeskUser, role: RoleKey) {
  const can = (p: PermissionKey) => user.roles.includes(role) && user.permissions.includes(p) &&
    isPermissionLocked(role, p) !== "off" &&
    (!user.roleProjects || Boolean(user.roleProjects.byRole[role]?.includes(p)));
  const support = can("handle_support_tickets") &&
    (user.roles.length === 1 || !!user.roleProjects || TICKET_HANDLER_ROLES.includes(role));
  const hr = role === "hr_lead" || role === "hr_specialist";
  const manage = hr && can("manage_teachers");
  const submit = hr && can("submit_admission_hr");
  const hrGuide = [
    manage ? "先核对待补资料，再点开档案办理入职或登记放弃入职。" : "在档案中查看录用进度。",
    submit ? "资料齐全后可提交校长终审。" : "",
    support ? "新师求助可在下方工作台回复。" : "",
  ].join("");
  return { can, support, manage, submit, hrGuide };
}

const queues = ["trainer", "transfer", "director", "hr", "principal", "retrain", "history"] as const;
export type QueueTab = typeof queues[number];
export function isQueue(value?: string | null): value is QueueTab {
  return queues.some(q => q === value);
}
