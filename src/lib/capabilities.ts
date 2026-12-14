// 既有五个观察项保存原值，一级维度只用于组织证据，不参与计分。
export const capabilities = [
  {name:"教学专业",items:["教学专业","课堂组织","教学效果"],guide:"观察目标是否清楚，能否通过学生的现场表现核实理解。"},
  {name:"学员与家长服务",items:["家长沟通","课后服务"],guide:"观察能否举出学习实例、回应具体疑问并跟进约定事项。"},
  {name:"业务经营",items:["体验课跟进","续班沟通"],guide:"观察能否结合学习证据说明课程适配性。实际成交、续班数据另看月报。"},
  {name:"班级经营",items:["班级经营"],guide:"观察缺勤跟进、学情交接以及班级问题是否得到处理。"},
  {name:"成长与改进",items:["反馈与改进"],guide:"对照上次反馈，记录本次调整的动作和学员反应。"},
  {name:"职业履职与协作",items:["教研协作","协同交接"],guide:"观察教研准备、分工和交接，记录谁接手、问题是否跟进。"},
];
export const observationItems=capabilities.flatMap(g=>g.items);
const original=["模拟磨课","片段教学","共同授课","独立整课","班级跟进"];
const scenes:Record<string,string[]>={
  家长沟通:["家长反馈","课后跟进","接班交接"],
  课后服务:["课后跟进","家长反馈","班级跟进"],
  体验课跟进:["体验课反馈"],
  续班沟通:["续班回访"],
  教研协作:["集体教研","协同备课"],
  协同交接:["接班交接","协同备课","共同授课"],
};
export const observationScenes=[...new Set([...original,...Object.values(scenes).flat()])];
export function settingsFor(item:string) {
  if(!observationItems.includes(item)) return [];
  if(item==="反馈与改进") return observationScenes;
  if(item==="班级经营") return [...original,"接班交接","课后跟进"];
  return Object.hasOwn(scenes,item)?scenes[item]:original;
}
export function guidance(name:string,role:string,course:string) {
  const assistant=role==="配班",trial=course==="体验课",single=course==="一对一";
  const base=capabilities.find(g=>g.name===name)?.guide??"";
  if(name==="业务经营"){
    if(assistant) return "仅在实际承担转化或续班沟通时观察。协助准备资料不算独立负责成交。";
    if(trial) return "关注体验后反馈是否具体、课程建议是否合适。只有实际负责跟进时才记录。";
    return "有应续学员且负责续班时，观察如何向家长说明进步和下一阶段目标。";
  }
  if(name==="班级经营"){
    if(single)return "关注个别学员的学习计划、出勤与跟进，不按班级规模评价。";
    if(assistant)return "看点名、异常反馈和与主班交接是否准确，按实际分工观察。";
    if(trial)return "看体验学员的学情交接与异常反馈，不要求长期带班记录。";
  }
  if(name==="教学专业" && assistant)return "观察配合示范、分组辅导和学员反馈，未安排独立整课时无需评价该项。";
  if(name==="学员与家长服务" && assistant)return "按分工观察学情反馈与问题转交，不要求承担主班全部家长沟通。";
  if(name==="职业履职与协作" && single)return "关注个性化备课与学情交接，核对后续安排是否落实。";
  return base;
}
