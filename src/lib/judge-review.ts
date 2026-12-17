import type { FinalExamRecord } from "@prisma/client";
import { permitsProject } from "./role-projects";
import type { SessionUser } from "./auth";
import { currentExamScope, inExamScope, isAdmissionScore } from "./final-exam-score";

// 姓名只用于展示和提醒核对，绝不作为授权、撤回或结束盲评的依据。
export function judgeView<T extends { judgeId: string | null }>(row: T, viewer: string) {
  const { judgeId, ...display } = row;
  return { ...display, isMine: !!judgeId && judgeId === viewer, judgeUnverified: !judgeId };
}

export function reviewFor(
  user: Pick<SessionUser, "id" | "roles" | "permissions" | "teacherProfileId" | "roleProjects"> & Partial<Pick<SessionUser, "projects">>,
  t: Parameters<typeof currentExamScope>[0] & {
    id: string; project?: string; finalDecisionStatus: string; finalExams: FinalExamRecord[];
  },
) {
  const ownTeacher = t.id === user.teacherProfileId && user.roles.includes("new_teacher");
  const scope = currentExamScope(t);
  const ownValid = t.finalExams.some(ex => ex.judgeId === user.id && isAdmissionScore(scope, ex));
  const exempt = permitsProject(user, "approve_probation", t.project ?? "") ||
    permitsProject(user, "decide_final_exam", t.project ?? "") ||
    user.roles.some(r => ["director", "principal", "teaching_center_mgr"].includes(r));
  const blindReviewLocked = !exempt && user.permissions.includes("judge_final_exam") &&
    t.finalDecisionStatus === "待定" && !ownValid;
  const finalExams = ownTeacher ? [] : t.finalExams.map(ex => {
    const flags = { isCurrent: inExamScope(scope, ex), countsForAdmission: isAdmissionScore(scope, ex) };
    if (blindReviewLocked) return {
      ...flags, id: ex.id, round: ex.round, drawGroup: ex.drawGroup, drawOrder: ex.drawOrder,
      judgeName: "已评分评委（盲评保密）", examRole: ex.examRole,
      teachingContent: "盲评中", teachingForm: "盲评中", teachingState: "盲评中",
      grade: "-", result: "提交本人评分后可见", transferProject: null,
      overrideReason: "", strengths: "", improvements: "", masked: true, isMine: false, judgeUnverified: false,
    };
    return { ...judgeView(ex, user.id), ...flags };
  });
  return { finalExams, blindReviewLocked, hasCurrentScore: finalExams.some(e => e.countsForAdmission) };
}

// 禁止把空字符串、布尔值或数组隐式转成零。允许手动填写的 0 和有限十进制数字。
export function contestMark(raw: unknown): number | null {
  if (typeof raw !== "number" && (typeof raw !== "string" || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw.trim()))) {
    return null;
  }
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
}
