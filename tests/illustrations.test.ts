import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  GROWTH_BADGE_ARTWORK,
  PROJECT_MASCOTS,
  PROJECT_MASCOT_LIST,
  getProjectMascot,
} from "../src/lib/illustrations";
import { GROWTH_BADGE_DEFINITIONS } from "../src/lib/teacher-journey";

const PUBLIC_ROOT = join(process.cwd(), "public");

test("4 大项目吉祥物素材映射完整且文件存在", () => {
  const expectedProjects = ["双语故事", "科学素养", "宝贝素养", "人文素养"];
  assert.deepEqual(Object.keys(PROJECT_MASCOTS), expectedProjects);
  assert.equal(PROJECT_MASCOT_LIST.length, 4);

  for (const project of expectedProjects) {
    const asset = getProjectMascot(project);
    assert.ok(asset, `missing mascot for ${project}`);
    assert.ok(asset.src.startsWith("/illustrations/projects/"));
    const diskPath = join(PUBLIC_ROOT, asset.src.slice(1));
    assert.ok(existsSync(diskPath), `missing file ${diskPath}`);
    assert.ok(statSync(diskPath).size > 1024, `empty mascot file ${diskPath}`);
  }
  assert.equal(getProjectMascot("全部项目"), null);
  assert.equal(getProjectMascot(""), null);
});

test("7 枚成长勋章素材与定义一一对应且文件存在", () => {
  const expectedKeys = GROWTH_BADGE_DEFINITIONS.map((d) => d.key);
  assert.deepEqual(Object.keys(GROWTH_BADGE_ARTWORK).sort(), [...expectedKeys].sort());

  for (const key of expectedKeys) {
    const asset = GROWTH_BADGE_ARTWORK[key];
    assert.ok(asset, `missing artwork for badge ${key}`);
    assert.ok(asset.src.startsWith("/illustrations/badges/"));
    const diskPath = join(PUBLIC_ROOT, asset.src.slice(1));
    assert.ok(existsSync(diskPath), `missing file ${diskPath}`);
    assert.ok(statSync(diskPath).size > 1024, `empty badge file ${diskPath}`);
  }
});
