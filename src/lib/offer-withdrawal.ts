export const OFFER_WITHDRAWN = "已放弃入职";
export const PREHIRE_BOOKING_CANCELLED = "已取消预排";
export const OFFER_WITHDRAWAL_AUDIT = "decline_offer";

type Writer = { role?: string; roles?: readonly string[]; permissions?: readonly string[] };
export function canRecordOfferWithdrawal(user: Writer | null | undefined) {
  const roles = user?.roles?.length ? user.roles : [user?.role];
  return roles.some(role => role === "hr_lead" || role === "hr_specialist") &&
    !!user?.permissions?.includes("manage_teachers");
}

export function hasPendingOffer(teacher: {
  stage: string; onboardDate?: string | null; admissionGate: string;
}) {
  // 缺日期的旧版岗前阶段不能当作尚未入职。只认明确待入职的档案。
  return teacher.stage === "待入职" && teacher.onboardDate === null && teacher.admissionGate === "approved";
}

type OfferTeacher = {
  stage: string; onboardDate: string | null; admissionGate: string;
  trainingRound: number; pendingTransferProject: string | null;
};
type Gate = { round: number; gate: string; decision: string };

export function pendingOnboarding(t: Pick<OfferTeacher, "stage" | "onboardDate">) {
  return t.stage === "待入职" || (t.stage === "岗前培训中" && !t.onboardDate);
}

// 审批按时间、编号升序，或直接传事务中查到的本轮最后一条校长审批。
// 旧版排营改阶段仍可补办入职，但排营、通过标记或上轮审批不能代替本轮终审。
export function offerReviewReason(t: OfferTeacher, history: Gate[]) {
  const last = [...history].reverse().find(g => g.gate === "principal" && g.round === t.trainingRound);
  if (!pendingOnboarding(t) || t.onboardDate != null) return "入职阶段与实际入职日期不一致，请招聘主管核对原始到岗记录。";
  if (t.pendingTransferProject) return "仍有转岗待处理，请招聘主管先核对最终录用项目。";
  if (last?.decision !== "通过") return "没有找到本轮有效的校长终审通过记录。请招聘主管核对原审批或旧制度录用凭据，交人力确认。";
  if (t.admissionGate !== "approved") return "录用状态与校长终审记录不一致，请招聘主管核对审批原件。";
  return "";
}

export function withdrawalReason(reason: unknown) {
  if (typeof reason !== "string") return null;
  const text = reason.trim();
  return text.length <= 300 && /[^\s\p{Default_Ignorable_Code_Point}\p{C}\p{M}]/u.test(text) ? text : null;
}

export function unusedPrehireBooking(b: {
  status: string; hasPassCard: boolean; attendanceJson: string; camp: { status: string };
}) {
  if (b.status !== "在营" || b.camp.status !== "进行中" || b.hasPassCard) return false;
  try {
    const attendance: unknown = JSON.parse(b.attendanceJson);
    return !!attendance && typeof attendance === "object" && !Array.isArray(attendance) &&
      Object.values(attendance).every(v => v === "待签到");
  } catch {
    return false;
  }
}

export function isDedicatedCandidateAccount(user: {
  role: string; rolesJson: string; mentorProfileId?: string | null;
}) {
  if (user.role !== "new_teacher" || user.mentorProfileId) return false;
  try {
    const roles = JSON.parse(user.rolesJson);
    return Array.isArray(roles) && (roles.length === 0 || roles.length === 1 && roles[0] === "new_teacher");
  } catch {
    return false;
  }
}
