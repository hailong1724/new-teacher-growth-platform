import { CHURN_STAGES, ONBOARDED_STAGES } from "./domain";

export interface RadarDimensionStandard {
  key: string;
  label: string;
  idealScore: number;
  sourceHint: string;
}

export interface InterviewQuestionRule {
  id: string;
  dimension: string;
  ask: string;
  passCriteria: string;
  watchCriteria: string;
  isRedline?: boolean;
}

export interface ProjectHiringStandard {
  project: string;
  segment: string;
  summaryOneLiner: string;
  hardCriteria: string[];
  coreKeywords: string[];
  radarDimensions: RadarDimensionStandard[];
  interviewQuestions: InterviewQuestionRule[];
}

export interface HiringStandardsConfig {
  projects: ProjectHiringStandard[];
  updatedAt?: string;
}

export interface RadarDimensionPoint {
  key: string;
  label: string;
  idealScore: number;
  actualScore: number | null;
  evidenceCount: number;
  gap: number | null;
  status: "ok" | "missing";
}

export interface ProjectRadarComparison {
  project: string;
  segment: string;
  summaryOneLiner: string;
  evaluatedCount: number;
  insufficientSample: boolean;
  insufficientMessage?: string;
  dimensions: RadarDimensionPoint[];
  topGaps: Array<{
    key: string;
    label: string;
    gap: number;
    actualScore: number;
    idealScore: number;
  }>;
}

export interface PreHireExitItem {
  label: string;
  count: number;
  pct: number;
}

export interface PreHireExitSummary {
  totalExits: number;
  insufficientSample: boolean;
  items: PreHireExitItem[];
  summaryLine: string;
}

export interface EvidenceBoundaryRow {
  dimension: string;
  conclusion: string;
  tone: "neutral" | "warm" | "brand";
  reason: string;
  usage: string;
}

export const MIN_RADAR_SAMPLE = 5;
export const MIN_EXIT_SAMPLE = 5;
export const HIRING_STANDARDS_CONFIG_ID = "hiring_standards";

export const DEFAULT_HIRING_STANDARDS: HiringStandardsConfig = {
  projects: [
    {
      project: "双语故事",
      segment: "中高段 · 3-6年级 · 英语",
      summaryOneLiner: "全英输出自然 + 镇得住大童课堂",
      hardCriteria: [
        "本科起 · 英语或教育相关 · 持有对应教资/专八参考 · 已毕业状态优先",
      ],
      coreKeywords: ["全英输出自然", "大童课堂掌控", "逻辑清晰", "家长沟通", "稳定意愿"],
      radarDimensions: [
        { key: "pronunciation", label: "发音标准", idealScore: 4.6, sourceHint: "终试教学形式表现与发音相关评语" },
        { key: "classroom_control", label: "课堂掌控", idealScore: 4.3, sourceHint: "终试教学状态与教学形式表现" },
        { key: "clarity", label: "逻辑清晰", idealScore: 4.2, sourceHint: "终试教学内容与表达逻辑" },
        { key: "parent_comm", label: "家长沟通", idealScore: 4.2, sourceHint: "终试评语中的家校沟通证据" },
        { key: "upper_grade_fit", label: "大童适配", idealScore: 4.3, sourceHint: "终试评语中的大童课堂证据" },
        { key: "stability", label: "教师稳定性", idealScore: 4.3, sourceHint: "到岗后稳定留任与主动流失情况" },
      ],
      interviewQuestions: [
        {
          id: "bilingual-q1",
          dimension: "全英输出",
          ask: "请用 90 秒全英做一段 3-6 年级故事课的开场，并说明你会怎样确认孩子听懂了。",
          passCriteria: "全英表达自然连贯，有画面感，能自然加入动作或提问确认理解。",
          watchCriteria: "句子较长且语速偏快，缺少确认理解的互动动作。",
        },
        {
          id: "bilingual-q2",
          dimension: "发音标准",
          isRedline: true,
          ask: "现场朗读这段 40 词的英文故事片段，并说说遇到不确定读音的词你会怎么处理。",
          passCriteria: "发音清晰自然、重音准确，遇到不确定的词会先查证再教。",
          watchCriteria: "明显口音影响理解、读错常用词却未察觉，或对不确定读音不在意。强调：核心红线 · 重点核实。",
        },
        {
          id: "bilingual-q3",
          dimension: "大童适配",
          ask: "如果 5 年级孩子觉得故事太幼稚、不愿意开口，你会怎么调整这一节课？",
          passCriteria: "能给出贴近大童兴趣的改编方式，并设计有挑战的开放表达任务。",
          watchCriteria: "只靠奖励或反复领读维持，未考虑大童的参与感与表达空间。",
        },
        {
          id: "bilingual-q4",
          dimension: "教师稳定性",
          ask: "聊聊你未来一年的安排，如果同时有考公、考研或换城市的打算，会怎样提前沟通？",
          passCriteria: "规划清晰，能坦诚说明时间安排与长期投入意愿。",
          watchCriteria: "近期多项考试或搬迁计划集中，且与到岗时间有明显冲突。",
        },
        {
          id: "bilingual-q5",
          dimension: "家长沟通",
          ask: "家长课后问「孩子今天怎么只学了三句话」，你会怎样回应并让他看到进步？",
          passCriteria: "能用具体课堂片段讲清学习目标，并给出可在家延续的小任务。",
          watchCriteria: "只强调课程安排或笼统说孩子很棒，缺少可感知的进步证据。",
        },
      ],
    },
    {
      project: "宝贝素养",
      segment: "低幼段 · 大班-2年级 · 英语",
      summaryOneLiner: "发音干净清晰 + 活泼外放 + 亲和护娃",
      hardCriteria: ["本科起 · 教育或英语相关 · 有低幼接触或陪伴经历更佳"],
      coreKeywords: ["发音干净", "低幼亲和", "活泼感染", "课堂掌控", "成长可塑"],
      radarDimensions: [
        { key: "pronunciation", label: "发音干净", idealScore: 4.4, sourceHint: "终试教学形式表现与发音相关评语" },
        { key: "child_affinity", label: "低幼亲和", idealScore: 4.6, sourceHint: "终试评语中的低幼互动证据" },
        { key: "classroom_control", label: "课堂掌控", idealScore: 4.3, sourceHint: "终试教学状态与教学形式表现" },
        { key: "energy", label: "活泼感染", idealScore: 4.4, sourceHint: "终试教学形式与课堂感染力表现" },
        { key: "growth_malleability", label: "成长可塑", idealScore: 4.4, sourceHint: "终试评语中的学习与调整表现" },
        { key: "stability", label: "教师稳定性", idealScore: 4.0, sourceHint: "到岗后稳定留任与主动流失情况" },
      ],
      interviewQuestions: [
        {
          id: "kid-q1",
          dimension: "发音干净",
          isRedline: true,
          ask: "请带动作读一遍这段低幼英文儿歌，并放慢演示一个容易读糊的音。",
          passCriteria: "吐字干净清晰、节奏轻快，能自然拆分示范发音。",
          watchCriteria: "连读含混或明显发音偏差，且示范时无法放慢讲清。强调：核心红线 · 重点核实。",
        },
        {
          id: "kid-q2",
          dimension: "低幼亲和",
          ask: "第一次上课，一个 5 岁孩子哭着找妈妈，你会怎么安抚并让他愿意回到课堂？",
          passCriteria: "先蹲下接纳情绪，用固定安抚动作和小任务逐步带回课堂。",
          watchCriteria: "急于维持流程或当众批评，忽略孩子的安全感。",
        },
        {
          id: "kid-q3",
          dimension: "活泼感染",
          ask: "给你 30 秒，用一个小动物主题带大家做一个不用道具的趣味互动。",
          passCriteria: "表情、声音和动作有明显变化，能快速调动孩子模仿与回应。",
          watchCriteria: "语气平直、动作拘谨，互动停留在单向示范。",
        },
        {
          id: "kid-q4",
          dimension: "课堂掌控",
          ask: "低幼班 6 个孩子同时兴奋站起来，你会用什么口令和节奏把注意力收回来？",
          passCriteria: "有清晰可复用的收拢信号，先接住情绪再给出具体小任务。",
          watchCriteria: "只会提高音量喊安静，或缺少可执行的收拢步骤。",
        },
        {
          id: "kid-q5",
          dimension: "突发应变",
          ask: "上课时教具突然出故障，还有孩子不小心打翻水杯，你会怎样稳住课堂并照顾到孩子情绪？",
          passCriteria: "先确认孩子安全与情绪，用简短游戏或口令稳住秩序，再自然衔接回课堂。",
          watchCriteria: "只急着处理物品或维持流程，忽略受惊孩子的感受。",
        },
      ],
    },
    {
      project: "科学素养",
      segment: "低幼段 · 大班-2年级 · 数科",
      summaryOneLiner: "懂小孩认知 + 善用问题链启发 + 收放得住",
      hardCriteria: ["本科起 · 理工或教育相关 · 数科教资 · 有动手探究带领经验优先"],
      coreKeywords: ["探究引导", "有效提问", "实验规范", "知识严谨", "低幼亲和"],
      radarDimensions: [
        { key: "inquiry", label: "探究引导", idealScore: 4.5, sourceHint: "终试评语中的探究与引导证据" },
        { key: "questioning", label: "有效提问", idealScore: 4.3, sourceHint: "终试评语中的提问设计证据" },
        { key: "experiment", label: "实验规范", idealScore: 4.3, sourceHint: "终试评语中的实验与操作规范证据" },
        { key: "rigor", label: "知识严谨", idealScore: 4.4, sourceHint: "终试教学内容的知识准确度" },
        { key: "child_affinity", label: "低幼亲和", idealScore: 4.2, sourceHint: "终试评语中的低幼互动证据" },
        { key: "growth_malleability", label: "成长可塑", idealScore: 4.2, sourceHint: "终试评语中的学习与调整表现" },
      ],
      interviewQuestions: [
        {
          id: "science-q1",
          dimension: "探究引导",
          ask: "请用生活里的现象开场，带 6 岁孩子认识「浮与沉」，说说前 3 个引导问题。",
          passCriteria: "从孩子熟悉的小物件切入，先让孩子猜再动手验证。",
          watchCriteria: "直接讲结论或背定义，缺少让孩子先观察和猜测的环节。",
        },
        {
          id: "science-q2",
          dimension: "有效提问",
          ask: "如果孩子回答「因为它重」，你会怎样用阶梯式提问带他继续想？",
          passCriteria: "能追问比较对象和大小变量，问题由易到难、指向清晰。",
          watchCriteria: "只重复「为什么」或直接否定，问题跳跃让孩子无从回答。",
        },
        {
          id: "science-q3",
          dimension: "实验规范",
          ask: "4 个孩子一组玩水槽实验，场面开始混乱，你会怎样分工和收拢秩序？",
          passCriteria: "先明确角色与安全边界，用可视化规则和清晰口令收放。",
          watchCriteria: "没有安全提示或分组分工，靠临时喊话维持秩序。",
        },
        {
          id: "science-q4",
          dimension: "知识严谨",
          ask: "请用 6 岁孩子听得懂的话解释「为什么会有影子」，并避免过度简化造成误解。",
          passCriteria: "用光被挡住形成影子的关系说明，语言形象且不失准确。",
          watchCriteria: "出现明显科学错误，或只给比喻却不回应孩子的追问。",
        },
        {
          id: "science-q5",
          dimension: "探究引导",
          ask: "孩子问了一个你当下答不上来的科学问题，你会怎么接住并继续这节课？",
          passCriteria: "肯定好奇、把问题记下来，并现场和孩子一起设计验证办法。",
          watchCriteria: "含糊编答案带过，或直接打断孩子的好奇心。",
        },
      ],
    },
    {
      project: "人文素养",
      segment: "低幼段 · 大班-2年级 · 语文",
      summaryOneLiner: "会讲故事有画面 + 感染力强 + 家校说得清能力目标",
      hardCriteria: ["本科起 · 中文/汉语言/学前或小学教育相关 · 有文本共读经历"],
      coreKeywords: ["故事表达", "文本功底", "学习可塑", "家校沟通", "课堂感染"],
      radarDimensions: [
        { key: "storytelling", label: "故事表达", idealScore: 4.5, sourceHint: "终试教学形式与故事演绎表现" },
        { key: "text_depth", label: "文本功底", idealScore: 4.3, sourceHint: "终试教学内容与文本理解深度" },
        { key: "growth_malleability", label: "学习可塑", idealScore: 4.5, sourceHint: "终试评语中的学习与调整表现" },
        { key: "parent_comm", label: "家校沟通", idealScore: 4.1, sourceHint: "终试评语中的家校沟通证据" },
        { key: "energy", label: "课堂感染", idealScore: 4.3, sourceHint: "终试教学形式的课堂感染力" },
        { key: "clarity", label: "逻辑清晰", idealScore: 4.1, sourceHint: "终试教学内容与表达逻辑" },
      ],
      interviewQuestions: [
        {
          id: "humanities-q1",
          dimension: "故事表达",
          ask: "请用一分钟讲一个适合大班孩子的短故事，不用道具，让故事里的人物活起来。",
          passCriteria: "有起承转合和画面感，声音与表情能区分角色。",
          watchCriteria: "照念情节、语气单调，缺少画面和角色变化。",
        },
        {
          id: "humanities-q2",
          dimension: "课堂感染",
          ask: "请用开心、着急、神秘三种情绪各读一遍同一句话，并说说读法为什么不同。",
          passCriteria: "三种情绪区分明显，能说明声音、停顿与表情如何配合。",
          watchCriteria: "情绪差别很弱，无法说出调整朗读的抓手。",
        },
        {
          id: "humanities-q3",
          dimension: "课堂掌控",
          ask: "讲故事时有两三个孩子开始走神打闹，你会怎么自然地把他们拉回故事？",
          passCriteria: "不打断故事节奏，用角色提问、小任务或动作邀请自然带回。",
          watchCriteria: "直接点名批评或停下课讲道理，破坏故事氛围。",
        },
        {
          id: "humanities-q4",
          dimension: "文本功底",
          ask: "以「小荷才露尖尖角」为例，请用孩子能听懂的话讲出画面与感受。",
          passCriteria: "能抓住意象和画面细节，用生活化的语言唤起孩子的想象。",
          watchCriteria: "只逐字翻译或解释过度抽象，孩子难以形成画面。",
        },
        {
          id: "humanities-q5",
          dimension: "家校沟通",
          ask: "家长问「来这儿就是听故事，能学到什么」，你会怎样具体回应？",
          passCriteria: "能讲清倾听、表达、想象与表达自信等能力目标，并给出课堂例子。",
          watchCriteria: "只笼统说培养兴趣，或把能力目标说得过于空泛。",
        },
      ],
    },
  ],
};

export const EVIDENCE_BOUNDARIES: EvidenceBoundaryRow[] = [
  {
    dimension: "性格适应测评（北森）",
    conclusion: "仅作入职后带教参考，不作初筛卡点",
    tone: "neutral",
    reason: "帮助导师提前了解沟通节奏与适应特点，避免先入为主给候选人贴标签。",
    usage: "入职后交给带教导师参考，用来调整带教方式和沟通频率。",
  },
  {
    dimension: "学科功底测试",
    conclusion: "用于诊断待补知识板块",
    tone: "brand",
    reason: "功底测试更适合作为入营后的学习起点诊断，而不是单独决定去留的门槛。",
    usage: "入营后据此安排针对性练习与磨课重点，持续观察补齐情况。",
  },
  {
    dimension: "学历与专业",
    conclusion: "基础参考门槛，重视专业与意愿匹配",
    tone: "neutral",
    reason: "学历与专业是基础参考条件，普通院校同样会涌现稳定优秀的老师。",
    usage: "结合专业匹配度、表达表现与长期投入意愿综合判断。",
  },
  {
    dimension: "发音与互动表现",
    conclusion: "面试与终试重点看真实课堂动作",
    tone: "warm",
    reason: "发音自然度与互动质量需要现场示范和具体课堂动作来验证，形容词自评参考有限。",
    usage: "用试讲、朗读和情景互动观察真实表现，并核查核心红线相关表现。",
  },
  {
    dimension: "年龄与个人背景",
    conclusion: "不纳入简历筛选条件",
    tone: "neutral",
    reason: "年龄与个人背景不作为简历筛选门槛，避免无关因素干扰对教学潜力的判断。",
    usage: "只在入职后带教安排中关注与教学相关的实际支持需求。",
  },
];

function clampScore(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return Number(fallback.toFixed(1));
  const clamped = Math.max(1, Math.min(5, n));
  return Number(clamped.toFixed(1));
}

function cleanString(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed || fallback;
}

function cleanStringList(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return [...fallback];
  const list = value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item) => item.length > 0);
  return list.length > 0 ? list : [...fallback];
}

function cloneDefaultProjects(): ProjectHiringStandard[] {
  return DEFAULT_HIRING_STANDARDS.projects.map((project) => ({
    ...project,
    hardCriteria: [...project.hardCriteria],
    coreKeywords: [...project.coreKeywords],
    radarDimensions: project.radarDimensions.map((dim) => ({ ...dim })),
    interviewQuestions: project.interviewQuestions.map((q) => ({ ...q })),
  }));
}

function normalizeProject(raw: unknown, fallback: ProjectHiringStandard): ProjectHiringStandard {
  const obj: Record<string, unknown> =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawDims = Array.isArray(obj.radarDimensions) ? obj.radarDimensions : [];
  const radarDimensions: RadarDimensionStandard[] =
    rawDims.length > 0
      ? rawDims.map((item, index) => {
          const dim = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
          const defaultDim =
            fallback.radarDimensions.find((d) => d.key === String(dim.key || "")) ||
            fallback.radarDimensions[index] ||
            fallback.radarDimensions[0];
          const key = cleanString(dim.key, defaultDim?.key || `dim_${index + 1}`);
          const defForScore =
            fallback.radarDimensions.find((d) => d.key === key) || defaultDim;
          return {
            key,
            label: cleanString(dim.label, defForScore?.label || key),
            idealScore: clampScore(dim.idealScore, defForScore?.idealScore ?? 4),
            sourceHint: cleanString(dim.sourceHint, defForScore?.sourceHint || ""),
          };
        })
      : fallback.radarDimensions.map((dim) => ({ ...dim }));

  const rawQuestions = Array.isArray(obj.interviewQuestions) ? obj.interviewQuestions : [];
  const interviewQuestions: InterviewQuestionRule[] =
    rawQuestions.length > 0
      ? rawQuestions.map((item, index) => {
          const q = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
          const defaultQ = fallback.interviewQuestions[index];
          return {
            id: cleanString(q.id, defaultQ?.id || `${fallback.project}-q${index + 1}`),
            dimension: cleanString(q.dimension, defaultQ?.dimension || "综合表现"),
            ask: cleanString(q.ask, defaultQ?.ask || ""),
            passCriteria: cleanString(q.passCriteria, defaultQ?.passCriteria || ""),
            watchCriteria: cleanString(q.watchCriteria, defaultQ?.watchCriteria || ""),
            ...(q.isRedline === true || defaultQ?.isRedline ? { isRedline: true } : {}),
          };
        })
      : fallback.interviewQuestions.map((q) => ({ ...q }));

  return {
    project: fallback.project,
    segment: cleanString(obj.segment, fallback.segment),
    summaryOneLiner: cleanString(obj.summaryOneLiner, fallback.summaryOneLiner),
    hardCriteria: cleanStringList(obj.hardCriteria, fallback.hardCriteria),
    coreKeywords: cleanStringList(obj.coreKeywords, fallback.coreKeywords),
    radarDimensions,
    interviewQuestions,
  };
}

export function normalizeHiringStandards(input: unknown): HiringStandardsConfig {
  const obj: Record<string, unknown> =
    input && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const rawProjects = Array.isArray(obj.projects)
    ? obj.projects
    : Array.isArray(input)
      ? input
      : [];
  const projects = DEFAULT_HIRING_STANDARDS.projects.map((fallback) => {
    const matched = rawProjects.find((item) => {
      if (!item || typeof item !== "object") return false;
      const project = (item as Record<string, unknown>).project;
      return typeof project === "string" && project.trim() === fallback.project;
    });
    return normalizeProject(matched, fallback);
  });
  const rawUpdatedAt = obj.updatedAt;
  const updatedAt =
    typeof rawUpdatedAt === "string" && rawUpdatedAt.trim()
      ? rawUpdatedAt.trim()
      : undefined;
  return { projects, ...(updatedAt ? { updatedAt } : {}) };
}

export function parseHiringStandards(raw?: string | null): HiringStandardsConfig {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object") {
        return normalizeHiringStandards(parsed);
      }
    } catch {
      // ignore malformed config and fall back to defaults
    }
  }
  return normalizeHiringStandards(null);
}

const LEVEL_SCORE: Record<string, number> = {
  优秀: 4.6,
  合格: 3.2,
  不合格: 1.4,
};

type FinalExamInput = {
  teachingContent: string;
  teachingForm: string;
  teachingState: string;
  result: string;
  strengths: string;
  improvements: string;
};

type RadarTeacherInput = {
  stage: string;
  isUngraduated: boolean;
  hasCivilServicePlan?: boolean | null;
  onboardDate?: string | null;
  finalExams: FinalExamInput[];
};

function levelScore(value: string | null | undefined): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed in LEVEL_SCORE ? LEVEL_SCORE[trimmed] : null;
}

function round1(value: number): number {
  return Number(value.toFixed(1));
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((acc, value) => acc + value, 0) / values.length;
}

const ONBOARDED_SET = new Set<string>(ONBOARDED_STAGES);
const CHURN_SET = new Set<string>(CHURN_STAGES);
const STABILITY_POOL_STAGES = new Set<string>([
  ...ONBOARDED_STAGES,
  "待入职",
  "待总监审批",
  "待人力核验",
  "待校长终审",
  "二培待分班",
  "职前淘汰",
  "已放弃入职",
]);
const STABILITY_EXIT_STAGES = new Set<string>([
  ...CHURN_STAGES,
  "职前淘汰",
  "已放弃入职",
]);

function hasExamText(exam: FinalExamInput): boolean {
  return Boolean(
    (exam.strengths || "").trim() ||
      (exam.improvements || "").trim() ||
      (exam.result || "").trim()
  );
}

function isEvaluatedTeacher(teacher: RadarTeacherInput): boolean {
  if (ONBOARDED_SET.has(teacher.stage)) return true;
  return (teacher.finalExams || []).some(
    (exam) =>
      levelScore(exam.teachingContent) != null ||
      levelScore(exam.teachingForm) != null ||
      levelScore(exam.teachingState) != null ||
      hasExamText(exam)
  );
}

function collectTeacherMeans(
  teachers: RadarTeacherInput[],
  fields: Array<keyof Pick<FinalExamInput, "teachingContent" | "teachingForm" | "teachingState">>
): { values: number[]; teachersWithData: RadarTeacherInput[] } {
  const values: number[] = [];
  const teachersWithData: RadarTeacherInput[] = [];
  for (const teacher of teachers) {
    const scores: number[] = [];
    for (const exam of teacher.finalExams || []) {
      for (const field of fields) {
        const score = levelScore(exam[field]);
        if (score != null) scores.push(score);
      }
    }
    const avg = mean(scores);
    if (avg != null) {
      values.push(avg);
      teachersWithData.push(teacher);
    }
  }
  return { values, teachersWithData };
}

const SPECIALTY_KEYWORDS: Record<string, string[]> = {
  parent_comm: ["家长沟通", "家校沟通", "家校", "家长反馈", "家长群", "续班", "续费", "学情沟通"],
  upper_grade_fit: ["大童", "高年级", "大孩子", "中高段", "3-6年级", "大龄", "大童课堂"],
  child_affinity: ["低幼", "低龄", "小朋友", "亲和", "幼小", "大班", "安全感", "安抚", "护娃"],
  growth_malleability: ["可塑", "学习力", "成长", "复盘", "吸收", "改进", "虚心", "带教", "调整快"],
  inquiry: ["探究", "引导", "启发", "动手", "探索", "问题链", "追问"],
  questioning: ["提问", "追问", "问题设计", "开放式", "启发式", "指令"],
  experiment: ["实验", "操作规范", "器材", "教具", "安全规范", "步骤规范"],
};

function containsAny(text: string, keywords: string[]): boolean {
  if (!text) return false;
  return keywords.some((keyword) => text.includes(keyword));
}

function hasNonEmptyComments(teacher: RadarTeacherInput): boolean {
  return (teacher.finalExams || []).some(
    (exam) => (exam.strengths || "").trim().length > 0 || (exam.improvements || "").trim().length > 0
  );
}

function buildSpecialtyDimension(
  teachers: RadarTeacherInput[],
  keywords: string[]
): { actualScore: number | null; evidenceCount: number } {
  const reviewers = teachers.filter(hasNonEmptyComments);
  if (reviewers.length < MIN_RADAR_SAMPLE) {
    return { actualScore: null, evidenceCount: 0 };
  }
  let positiveMentions = 0;
  let negativeMentions = 0;
  let mentionTeachers = 0;
  for (const teacher of reviewers) {
    let mentioned = false;
    for (const exam of teacher.finalExams || []) {
      const strengths = (exam.strengths || "").trim();
      const improvements = (exam.improvements || "").trim();
      const pos = containsAny(strengths, keywords);
      const neg = containsAny(improvements, keywords);
      if (pos || neg) mentioned = true;
      if (pos) positiveMentions += 1;
      if (neg) negativeMentions += 1;
    }
    if (mentioned) mentionTeachers += 1;
  }
  if (mentionTeachers === 0 || mentionTeachers < 3) {
    return { actualScore: null, evidenceCount: 0 };
  }
  const totalMentions = positiveMentions + negativeMentions;
  if (totalMentions === 0) {
    return { actualScore: null, evidenceCount: 0 };
  }
  const positiveRatio = positiveMentions / totalMentions;
  const actualScore = round1(2 + positiveRatio * 2.6);
  return { actualScore, evidenceCount: mentionTeachers };
}

function buildStabilityDimension(teachers: RadarTeacherInput[]): {
  actualScore: number | null;
  evidenceCount: number;
} {
  const pool = teachers.filter((teacher) => STABILITY_POOL_STAGES.has(teacher.stage));
  if (pool.length < MIN_RADAR_SAMPLE) {
    return { actualScore: null, evidenceCount: pool.length };
  }
  const stableCount = pool.filter((teacher) => !STABILITY_EXIT_STAGES.has(teacher.stage)).length;
  const stableRatio = stableCount / pool.length;
  return { actualScore: round1(1 + stableRatio * 4), evidenceCount: pool.length };
}

function isPronunciationNegativeComment(teacher: RadarTeacherInput): boolean {
  let hasNegative = false;
  let hasPositive = false;
  for (const exam of teacher.finalExams || []) {
    const improvements = (exam.improvements || "").trim();
    const strengths = (exam.strengths || "").trim();
    if (/发音|口音|语音|语调/.test(improvements)) hasNegative = true;
    if (/(发音|口音|语音|语调).{0,6}(标准|清晰|自然|好听|干净)|(标准|清晰|自然|好听|干净).{0,6}(发音|语音)/.test(strengths)) {
      hasPositive = true;
    }
  }
  return hasNegative && !hasPositive;
}

export function computeProjectRadarComparison(params: {
  project: string;
  standard: ProjectHiringStandard;
  teachers: RadarTeacherInput[];
}): ProjectRadarComparison {
  const { project, standard } = params;
  const teachers = Array.isArray(params.teachers) ? params.teachers : [];
  const evaluatedCount = teachers.filter(isEvaluatedTeacher).length;
  const insufficientSample = evaluatedCount < MIN_RADAR_SAMPLE;

  const contentStats = collectTeacherMeans(teachers, ["teachingContent"]);
  const formStats = collectTeacherMeans(teachers, ["teachingForm"]);
  const controlStats = collectTeacherMeans(teachers, ["teachingState", "teachingForm"]);

  const contentMean = contentStats.values.length >= MIN_RADAR_SAMPLE ? mean(contentStats.values) : null;
  const formMean = formStats.values.length >= MIN_RADAR_SAMPLE ? mean(formStats.values) : null;
  const controlMean =
    controlStats.values.length >= MIN_RADAR_SAMPLE ? mean(controlStats.values) : null;

  let pronunciationScore: number | null = null;
  if (formMean != null) {
    const negativeCount = formStats.teachersWithData.filter(isPronunciationNegativeComment).length;
    const penalty = negativeCount > 0 ? Math.min(0.3, 0.1 * negativeCount) : 0;
    pronunciationScore = round1(Math.max(1, Math.min(5, formMean - penalty)));
  }

  const dimEvidence: Record<string, { actualScore: number | null; evidenceCount: number }> = {
    pronunciation: {
      actualScore: pronunciationScore,
      evidenceCount:
        formStats.values.length >= MIN_RADAR_SAMPLE ? formStats.values.length : 0,
    },
    classroom_control: {
      actualScore:
        controlMean != null ? round1(Math.max(1, Math.min(5, controlMean))) : null,
      evidenceCount:
        controlStats.values.length >= MIN_RADAR_SAMPLE ? controlStats.values.length : 0,
    },
    clarity: {
      actualScore: contentMean != null ? round1(Math.max(1, Math.min(5, contentMean))) : null,
      evidenceCount:
        contentStats.values.length >= MIN_RADAR_SAMPLE ? contentStats.values.length : 0,
    },
    rigor: {
      actualScore: contentMean != null ? round1(Math.max(1, Math.min(5, contentMean))) : null,
      evidenceCount:
        contentStats.values.length >= MIN_RADAR_SAMPLE ? contentStats.values.length : 0,
    },
    text_depth: {
      actualScore: contentMean != null ? round1(Math.max(1, Math.min(5, contentMean))) : null,
      evidenceCount:
        contentStats.values.length >= MIN_RADAR_SAMPLE ? contentStats.values.length : 0,
    },
    energy: {
      actualScore: formMean != null ? round1(Math.max(1, Math.min(5, formMean))) : null,
      evidenceCount: formStats.values.length >= MIN_RADAR_SAMPLE ? formStats.values.length : 0,
    },
    storytelling: {
      actualScore: formMean != null ? round1(Math.max(1, Math.min(5, formMean))) : null,
      evidenceCount: formStats.values.length >= MIN_RADAR_SAMPLE ? formStats.values.length : 0,
    },
    stability: buildStabilityDimension(teachers),
  };

  for (const [key, keywords] of Object.entries(SPECIALTY_KEYWORDS)) {
    dimEvidence[key] = buildSpecialtyDimension(teachers, keywords);
  }

  const dimensions: RadarDimensionPoint[] = standard.radarDimensions.map((dim) => {
    const stats = dimEvidence[dim.key] || { actualScore: null, evidenceCount: 0 };
    const actualScore = insufficientSample ? null : stats.actualScore;
    const gap =
      actualScore == null ? null : round1(actualScore - clampScore(dim.idealScore, 4));
    return {
      key: dim.key,
      label: dim.label,
      idealScore: clampScore(dim.idealScore, 4),
      actualScore,
      evidenceCount: actualScore == null ? 0 : stats.evidenceCount,
      gap,
      status: actualScore == null ? "missing" : "ok",
    };
  });

  const topGaps = insufficientSample
    ? []
    : dimensions
        .filter(
          (dim): dim is RadarDimensionPoint & { actualScore: number; gap: number } =>
            dim.actualScore != null && dim.gap != null && dim.actualScore < dim.idealScore
        )
        .map((dim) => ({
          key: dim.key,
          label: dim.label,
          gap: dim.gap,
          actualScore: dim.actualScore,
          idealScore: dim.idealScore,
        }))
        .sort((a, b) => a.gap - b.gap || a.label.localeCompare(b.label, "zh-CN"))
        .slice(0, 3);

  return {
    project,
    segment: standard.segment,
    summaryOneLiner: standard.summaryOneLiner,
    evaluatedCount,
    insufficientSample,
    ...(insufficientSample
      ? {
          insufficientMessage:
            "当前该项目已评估人数不足 5 人，暂不绘制现状对比，先按左侧理想标准执行",
        }
      : {}),
    dimensions,
    topGaps,
  };
}

type PreHireExitTeacherInput = {
  id: string;
  stage: string;
  project: string;
  enrollments?: Array<{ status: string; overrideReason?: string }>;
  preService?: { day1Note?: string; day2Note?: string } | null;
};

const RESOLVED_POST_PRE_STAGES = new Set<string>([...ONBOARDED_STAGES, ...CHURN_STAGES]);

function classifyExitLabel(teacher: PreHireExitTeacherInput): string | null {
  const enrollments = Array.isArray(teacher.enrollments) ? teacher.enrollments : [];
  const statuses = enrollments.map((item) => String(item.status || ""));
  let base: string | null = null;
  if (teacher.stage === "已放弃入职") base = "录用后放弃入职";
  else if (teacher.stage === "职前淘汰") base = "终试或职前未通过";
  else if (!RESOLVED_POST_PRE_STAGES.has(teacher.stage)) {
    if (statuses.some((status) => status.includes("爽约"))) base = "开营前爽约未到";
    else if (statuses.some((status) => status.includes("退营"))) base = "参训后自主退营";
    else if (statuses.some((status) => status.includes("请假调期"))) base = "请假调期/延期";
  }
  return base;
}

function refineExitReason(
  base: string,
  teacher: PreHireExitTeacherInput,
  withdrawalDetailsByTeacherId?: Record<string, string>
): string {
  const details: string[] = [];
  for (const enrollment of teacher.enrollments || []) {
    if (enrollment.overrideReason && enrollment.overrideReason.trim()) {
      details.push(enrollment.overrideReason.trim());
    }
  }
  const withdrawalDetail = withdrawalDetailsByTeacherId?.[teacher.id];
  if (withdrawalDetail && withdrawalDetail.trim()) details.push(withdrawalDetail.trim());
  const text = details.join(" ");
  if (!text) return base;
  if (/个人规划|职业规划|考公|考研|学业|升学|进修|家庭规划/.test(text)) {
    return "个人规划调整";
  }
  if (/异地|跨城|搬迁|通勤|回家|外地/.test(text)) {
    return "异地或通勤原因";
  }
  if (/薪资|薪酬|待遇|工资/.test(text)) {
    return "薪资预期差异";
  }
  if (/坐班|办公地点|校区地点|固定坐班/.test(text)) {
    return "坐班与地点要求";
  }
  return base;
}

export function buildPreHireExitBreakdown(params: {
  teachers: PreHireExitTeacherInput[];
  withdrawalDetailsByTeacherId?: Record<string, string>;
}): PreHireExitSummary {
  const teachers = Array.isArray(params.teachers) ? params.teachers : [];
  const counts = new Map<string, number>();
  let totalExits = 0;

  for (const teacher of teachers) {
    const base = classifyExitLabel(teacher);
    if (!base) continue;
    totalExits += 1;
    const label = refineExitReason(base, teacher, params.withdrawalDetailsByTeacherId);
    counts.set(label, (counts.get(label) || 0) + 1);
  }

  if (totalExits < MIN_EXIT_SAMPLE) {
    return {
      totalExits,
      insufficientSample: true,
      items: [],
      summaryLine: "当前待入营/职前流失记录少于 5 条，暂不展开分布",
    };
  }

  const large: Array<[string, number]> = [];
  let smallSum = 0;
  for (const [label, count] of counts.entries()) {
    if (count < MIN_EXIT_SAMPLE) smallSum += count;
    else large.push([label, count]);
  }
  large.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"));

  const items: PreHireExitItem[] = large.map(([label, count]) => ({
    label,
    count,
    pct: round1((count / totalExits) * 100),
  }));
  if (smallSum >= MIN_EXIT_SAMPLE) {
    items.push({
      label: "其他原因（不足 5 人的细分项已合并）",
      count: smallSum,
      pct: round1((smallSum / totalExits) * 100),
    });
  }

  const top = items[0];
  const summaryLine =
    top && !top.label.startsWith("其他")
      ? `共观察 ${totalExits} 条到岗前与培训期退出记录，主要集中在「${top.label}」（${top.pct}%）`
      : `共观察 ${totalExits} 条到岗前与培训期退出记录，各项分布较分散`;

  return {
    totalExits,
    insufficientSample: false,
    items,
    summaryLine,
  };
}
