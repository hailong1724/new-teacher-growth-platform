export const graduateStatuses = ["应届", "往届", "在校未毕业"];
export const majorTypes = ["语言专业", "教育师范", "理工科", "人文社科", "艺术其他"];
export const schoolTypes = ["指定语言类","指定师范类","211","双一流","普通本科","985","海外高校","普通一本","普通二本","专科"];

// 原档案的年份是必填整型，0 仅表示未提供，不参与届别推断。
export function graduationYear(value:unknown):number {
  const year=String(value ?? "").trim();
  return /^(19|20)\d{2}$/.test(year) ? Number(year) : 0;
}
export function knownCategory(value:unknown) {
  if (typeof value !== "string") return null;
  const text=value.trim();
  return ["","未填","未知","待补录","待补充","未录入","待核实"].includes(text) ? null : text;
}

export function captureBackground(profile:{majorCategory:string;schoolTag:string;graduationYear:number},
  data:{graduateStatus?:unknown;verifiedBackground?:unknown}) {
  const status=data.graduateStatus;
  if (status!=null && status!=="" && (typeof status!=="string" || !graduateStatuses.includes(status))) return null;
  // 核对时逐字段比对页面看到的版本，避免把他人刚修改的资料误记为已确认。
  const confirmed=data.verifiedBackground;
  const fields={hireMajor:null,hireSchool:null,hireGraduationYear:null,
    graduateStatus:typeof status==="string" && status ? status : null};
  if (!confirmed) return fields;
  if (typeof confirmed!=="object" || !("majorCategory" in confirmed) ||
      !("schoolTag" in confirmed) || !("graduationYear" in confirmed) ||
      confirmed.majorCategory!==profile.majorCategory || confirmed.schoolTag!==profile.schoolTag ||
      confirmed.graduationYear!==profile.graduationYear) return null;
  return {...fields,hireMajor:knownCategory(profile.majorCategory),hireSchool:knownCategory(profile.schoolTag),
    hireGraduationYear:graduationYear(profile.graduationYear) || null};
}
