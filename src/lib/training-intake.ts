export const subjects = ["双语故事","宝贝素养全能","科学素养全能","人文素养全能","双语一对一","科学一对一","人文一对一","全能班主班","全能班配班"];
export const columns = ["姓名","项目","性别","毕业院校","最高学历","优质学历","持证情况"];
export const plans = [
  {id:"general-4d-100-v1", name:"常规版（4天，100分）", days:4, pointsThreshold:50, scores:[25,25,25,25]},
  {id:"fast-3d-50-v1", name:"速通版（3天，50分）", days:3, pointsThreshold:50, scores:[15,15,20]},
];

export function endFor(start:string, id:string) {
  const plan = plans.find(p => p.id === id);
  if (!plan || !start) return start;
  const date = new Date(start+"T00:00:00Z");
  date.setUTCDate(date.getUTCDate()+plan.days-1);
  return date.toISOString().slice(0,10);
}

export function validateList(matrix: unknown, selected: string[]) {
  if (!Array.isArray(matrix) || !matrix.length || matrix.length > 501) throw Error("请导入表头和 1–500 行学员资料。");
  const seen = new Set<string>();
  const rows = matrix.map((row:unknown,i) => {
    if (!Array.isArray(row) || row.length !== columns.length) throw Error("第 "+(i+1)+" 行应有七列。");
    const values = Array.from(row, v => typeof v === "string" ? v.trim() : "");
    if (!i) {
      if (values.some((v,j) => v !== columns[j])) throw Error("表头不符，请使用通识模板。");
      return values;
    }
    const bad = values.findIndex(v => !v || v.length > 120);
    const prefix = "第 "+(i+1)+" 行：";
    if (bad >= 0) throw Error(prefix+columns[bad]+"为空或过长。");
    const [name, project,,,,quality] = values;
    if (!selected.includes(project) && !selected.includes(project+"全能")) throw Error(prefix+"项目未在培养科目中勾选。");
    if (!["是","否"].includes(quality)) throw Error(prefix+"优质学历请填是或否。");
    const key = name+"|"+project.replace(/素养全能$/, "素养");
    if (seen.has(key)) throw Error(prefix+"姓名和项目重复，请核对。");
    seen.add(key);
    return values;
  });
  if (rows.length < 2) throw Error("名单为空。");
  return rows;
}
