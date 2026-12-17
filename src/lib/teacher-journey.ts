export const teacherJourneySteps = [
  { key: "seed", title: "播种", subtitle: "入营准备", icon: 0 },
  { key: "sprout", title: "破土", subtitle: "职前培训", icon: 1 },
  { key: "bud", title: "含苞", subtitle: "录用与岗前", icon: 2 },
  { key: "practice", title: "扎根", subtitle: "项目试用", icon: 2 },
  { key: "bloom", title: "绽放", subtitle: "独立阶段", icon: 3 },
] as const;

/** This is the recorded organizational stage, not proof of (or a restriction on) teaching activity. */
export function getTeacherJourneyStep(stage: string): number | null {
  if (stage === "待入营" || stage === "二培待分班") return 0;
  if (stage === "职前培训中") return 1;
  if (["待总监审批", "待人力核验", "待校长终审", "待入职", "岗前培训中"].includes(stage)) return 2;
  if (stage === "项目试用期") return 3;
  if (stage === "独立阶段") return 4;
  // No current training step for a finished, withdrawn, or unrecognized stage.
  return null;
}
