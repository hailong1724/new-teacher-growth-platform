import { knownCategory } from "@/lib/hire-background";

function schoolTone(category: string) {
  if (category.includes("985")) return "project-chip-5";
  if (category.includes("211")) return "project-chip-0";
  if (category.includes("双一流")) return "project-chip-1";
  if (/海外|国外|境外/.test(category)) return "project-chip-3";
  if (category.includes("师范")) return "project-chip-2";
  if (category.includes("语言")) return "project-chip-4";
  return "surface-subtle text-secondary";
}

export function SchoolTag({ category }: { category: string }) {
  const tag = knownCategory(category);
  return tag ? <span className={"inline-flex rounded-full border px-1.5 py-0.5 text-[10px] " + schoolTone(tag)}>{tag}</span> : null;
}
