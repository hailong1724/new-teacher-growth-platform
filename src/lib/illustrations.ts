import type { GrowthBadgeKey } from "./teacher-journey";

export type ProjectMascotAsset = {
  src: string;
  width: number;
  height: number;
  label: string;
  alt: string;
  framed: boolean;
};

export type BadgeArtworkAsset = {
  src: string;
  number: string;
  subtitle: string;
  width: number;
  height: number;
  alt: string;
};

export const PROJECT_MASCOTS: Record<string, ProjectMascotAsset> = {
  双语故事: {
    src: "/illustrations/projects/bilingual.webp",
    width: 429,
    height: 640,
    label: "双语故事",
    alt: "双语故事项目吉祥物，戴耳机捧双语绘本",
    framed: false,
  },
  科学素养: {
    src: "/illustrations/projects/science.webp",
    width: 410,
    height: 640,
    label: "科学素养",
    alt: "科学素养项目吉祥物，戴护目镜手持放大镜与烧瓶",
    framed: false,
  },
  宝贝素养: {
    src: "/illustrations/projects/baby.webp",
    width: 371,
    height: 640,
    label: "宝贝素养",
    alt: "宝贝素养项目吉祥物，头戴小芽抱星星与积木",
    framed: false,
  },
  人文素养: {
    src: "/illustrations/projects/humanities.webp",
    width: 367,
    height: 640,
    label: "人文素养",
    alt: "人文素养项目吉祥物，戴贝雷帽持毛笔与地球仪",
    framed: false,
  },
};

export const PROJECT_MASCOT_LIST: ReadonlyArray<ProjectMascotAsset> = [
  PROJECT_MASCOTS["双语故事"],
  PROJECT_MASCOTS["科学素养"],
  PROJECT_MASCOTS["宝贝素养"],
  PROJECT_MASCOTS["人文素养"],
];

export function getProjectMascot(project: string | null | undefined): ProjectMascotAsset | null {
  if (!project) return null;
  const trimmed = project.trim();
  return PROJECT_MASCOTS[trimmed] ?? null;
}

export const GROWTH_BADGE_ARTWORK: Record<GrowthBadgeKey, BadgeArtworkAsset> = {
  seed: {
    src: "/illustrations/badges/seed.webp",
    number: "01",
    subtitle: "入职启航 · 继续保持",
    width: 512,
    height: 512,
    alt: "01 青苗启程成长勋章",
  },
  sprout: {
    src: "/illustrations/badges/sprout.webp",
    number: "02",
    subtitle: "职前培训通关入职",
    width: 512,
    height: 512,
    alt: "02 破土完成成长勋章",
  },
  camp: {
    src: "/illustrations/badges/camp.webp",
    number: "03",
    subtitle: "岗前训练营携手同行",
    width: 512,
    height: 512,
    alt: "03 岗前同行成长勋章",
  },
  mentor: {
    src: "/illustrations/badges/mentor.webp",
    number: "04",
    subtitle: "师徒传承确认接棒",
    width: 512,
    height: 512,
    alt: "04 导师结对成长勋章",
  },
  rehearsal: {
    src: "/illustrations/badges/rehearsal.webp",
    number: "05",
    subtitle: "磨课锤炼精益求精",
    width: 512,
    height: 512,
    alt: "05 首次磨课成长勋章",
  },
  goal: {
    src: "/illustrations/badges/goal.webp",
    number: "06",
    subtitle: "阶段目标顺利达成",
    width: 512,
    height: 512,
    alt: "06 目标达成成长勋章",
  },
  firstClass: {
    src: "/illustrations/badges/firstClass.webp",
    number: "07",
    subtitle: "首次独立授课登台",
    width: 512,
    height: 512,
    alt: "07 初登讲台成长勋章",
  },
};
