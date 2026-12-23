import type { Prisma, TeacherProfile } from "@prisma/client";
import type { SessionUser } from "@/lib/auth";
import { businessDate } from "@/lib/retention";
import { prisma } from "@/lib/prisma";
import { pendingActivation } from "@/lib/activation";
import { careerEntry } from "@/lib/career";
import {
  OFFER_WITHDRAWN, OFFER_WITHDRAWAL_AUDIT, PREHIRE_BOOKING_CANCELLED,
  pendingOnboarding, hasPendingOffer, isDedicatedCandidateAccount, unusedPrehireBooking, offerReviewReason,
} from "@/lib/offer-withdrawal";

export class OfferWithdrawalConflict extends Error {}

export async function currentOfferReason(tx: Prisma.TransactionClient, teacher: TeacherProfile) {
  const last = await tx.admissionApproval.findFirst({
    where: { teacherId: teacher.id, round: teacher.trainingRound, gate: "principal" },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { decision: true, gate: true, round: true },
  });
  return offerReviewReason(teacher, last ? [last] : []);
}

// 预排与办理入职共用本轮最后一条终审。批量名单不向客户端返回审批明细。
type RosterPerson = Pick<TeacherProfile, "id" | "stage" | "onboardDate" | "admissionGate" | "trainingRound" | "pendingTransferProject">;
export async function verifiedRoster<T extends RosterPerson>(tx: Prisma.TransactionClient, people: T[]) {
  const pending = people.filter(pendingOnboarding);
  if (!pending.length) return people;
  const history = await tx.admissionApproval.findMany({
    where: { teacherId: { in: pending.map(t => t.id) }, gate: "principal" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { teacherId: true, gate: true, round: true, decision: true },
  });
  const byTeacher = new Map<string, typeof history>();
  for (const gate of history) {
    const rows = byTeacher.get(gate.teacherId) ?? [];
    rows.push(gate);
    byTeacher.set(gate.teacherId, rows);
  }
  return people.filter(t => !pendingOnboarding(t) || !offerReviewReason(t, byTeacher.get(t.id) ?? []));
}

export async function recordOfferWithdrawal(teacher: TeacherProfile, user: SessionUser, reason: string) {
  if (teacher.stage === OFFER_WITHDRAWN) throw new OfferWithdrawalConflict("这份档案已登记放弃入职，请勿重复办理。");
  if (!hasPendingOffer(teacher) || teacher.pendingTransferProject) {
    throw new OfferWithdrawalConflict("仅可登记已通过终审、尚未实际入职的候选人；请先核对档案与录用结果。");
  }

  const teacherId = teacher.id;
  return prisma.$transaction(async tx => {
    // 与结营保持「预排 → 档案」顺序。签到、记分等也会锁预排；等它们提交后才读参与记录。
    const pending = await tx.onboardingEnrollment.findMany({
      where: { teacherId, status: { not: PREHIRE_BOOKING_CANCELLED } },
      select: { id: true, status: true }, orderBy: { id: "asc" },
    });
    const lockedIds = new Set<string>();
    for (const { id, status } of pending) {
      const locked = await tx.onboardingEnrollment.updateMany({ where: { id, teacherId, status }, data: { status } });
      if (!locked.count) throw new OfferWithdrawalConflict("岗前预排已更新，请刷新核对。");
      lockedIds.add(id);
    }

    // 新增预排也会锁档案。若它在上面取名单后先提交，则整笔回滚，不释放未锁定的预排。
    const claimed = await tx.teacherProfile.updateMany({
      where: { id: teacherId, stage: "待入职", onboardDate: null, admissionGate: "approved", updatedAt: teacher.updatedAt },
      data: { stage: OFFER_WITHDRAWN },
    });
    if (!claimed.count) throw new OfferWithdrawalConflict("档案已变化，请刷新并核对是否已办理入职。");

    const review = await currentOfferReason(tx, teacher);
    if (review) throw new OfferWithdrawalConflict(review);
    const { bookings, reason: conflict } = await withdrawalEvidence(tx, teacherId);
    if (conflict) throw new OfferWithdrawalConflict(conflict);
    if (bookings.length !== lockedIds.size || bookings.some(b => !lockedIds.has(b.id))) {
      throw new OfferWithdrawalConflict("岗前预排已更新，请刷新核对。");
    }

    const released = await tx.onboardingEnrollment.updateMany({
      where: { teacherId, id: { in: bookings.map(b => b.id) }, status: "在营" },
      data: { status: PREHIRE_BOOKING_CANCELLED },
    });
    if (released.count !== bookings.length) throw new OfferWithdrawalConflict("岗前预排已更新，请刷新核对。");

    const hadMentor = !!(teacher.mentorId || teacher.mentorName);
    if (hadMentor) await tx.mentorAssignmentLog.create({
      data: { teacherId, fromMentor: teacher.mentorName, toMentorId: null, toMentorName: "",
        assignedBy: user.name, reason: "放弃入职后释放预配导师" },
    });
    const linked = await tx.user.findUnique({ where: { teacherProfileId: teacherId } });
    const dedicated = !!linked && isDedicatedCandidateAccount(linked);
    if (linked && dedicated) await tx.user.update({
      where: { id: linked.id },
      data: { isActive: false, ...(linked.password.startsWith("activation:") && { password: pendingActivation }) },
    });

    // 原录用审批和成绩不改。这条说明不进入人员列表、经营汇总或全局审计预览。
    const audit = await tx.sensitiveAuditLog.create({
      data: { operatorId: user.id, operatorName: user.name, operatorRole: user.role, action: OFFER_WITHDRAWAL_AUDIT,
        targetId: teacherId, targetType: "teacher", targetName: teacher.name, detail: reason },
    });
    const updated = await tx.teacherProfile.update({
      where: { id: teacherId },
      data: { mentorId: null, mentorName: "",
        careerEvents: { create: careerEntry(teacher, user.id, audit.id, "放弃入职", businessDate(audit.createdAt)) } },
    });
    return {
      teacher: updated, releasedBookings: released.count, releasedMentor: hadMentor,
      account: linked ? (dedicated ? "disabled" : "unchanged") : "none",
    };
  });
}

// 详情预览和事务内复核共用，只披露冲突种类。
export async function withdrawalEvidence(tx: Prisma.TransactionClient, teacherId: string) {
  const [bookings, hire, departure, reviews, logs, practice, points, redemptions, observations, scores] =
    await Promise.all([
      tx.onboardingEnrollment.findMany({ where: { teacherId, status: { not: PREHIRE_BOOKING_CANCELLED } },
        include: { camp: { select: { status: true } } } }),
      tx.careerEvent.findFirst({ where: { teacherId, kind: { in: ["入职", "更正入职"] } }, select: { id: true } }),
      tx.churnRecord.count({ where: { teacherId } }),
      tx.probationReview.count({ where: { teacherId } }),
      tx.mentorshipLog.count({ where: { teacherId } }),
      tx.practiceEvent.count({ where: { teacherId } }),
      tx.onboardingPointLog.count({ where: { teacherId } }),
      tx.onboardingRedemption.count({ where: { teacherId } }),
      tx.observationTask.count({ where: { teacherId } }),
      tx.contestScore.count({ where: { teacherId } }),
    ]);
  const conflicts = [
    (hire || departure || reviews) && "入职、离职或转正记录",
    logs && "带教或自打卡记录", practice && "授课记录",
    (points || redemptions) && "岗前积分或兑换记录",
    (observations || scores) && "听课或赛课记录",
    !bookings.every(unusedPrehireBooking) && "岗前参与记录或状态待查的预排",
  ].filter(Boolean);
  const reason = conflicts.length ? `发现${conflicts.join("、")}。请招聘主管与师训、项目核对实际到岗和参与记录，暂不能自动释放安排。` : "";
  return { bookings, reason };
}
