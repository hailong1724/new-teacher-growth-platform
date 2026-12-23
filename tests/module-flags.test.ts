import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_MODULE_FLAGS,
  LIGHTWEIGHT_MODULE_FLAGS,
  applyModuleMode,
  normalizeModuleFlags,
  parseModuleFlags,
} from "../src/lib/module-flags";

const BOOLEAN_FLAG_KEYS = [
  "onboardingCamp",
  "supportDesk",
  "adaptationCheck",
  "advancedGovernance",
  "focusedNewTeacherMode",
  "probationReview",
] as const;

test("默认开关保持完整模式，旧数据不切换行为", () => {
  assert.deepEqual(DEFAULT_MODULE_FLAGS, {
    mode: "full",
    onboardingCamp: true,
    supportDesk: true,
    adaptationCheck: true,
    advancedGovernance: true,
    focusedNewTeacherMode: false,
    probationReview: false,
  });
  assert.deepEqual(LIGHTWEIGHT_MODULE_FLAGS, {
    mode: "lightweight",
    onboardingCamp: false,
    supportDesk: false,
    adaptationCheck: false,
    advancedGovernance: false,
    focusedNewTeacherMode: true,
    probationReview: false,
  });
});

test("applyModuleMode 返回对应模式的推荐开关，且不修改共享常量", () => {
  const full = applyModuleMode("full");
  assert.deepEqual(full, DEFAULT_MODULE_FLAGS);
  assert.notEqual(full, DEFAULT_MODULE_FLAGS);

  const lightweight = applyModuleMode("lightweight");
  assert.deepEqual(lightweight, LIGHTWEIGHT_MODULE_FLAGS);
  assert.notEqual(lightweight, LIGHTWEIGHT_MODULE_FLAGS);

  lightweight.supportDesk = true;
  full.focusedNewTeacherMode = true;
  assert.equal(DEFAULT_MODULE_FLAGS.supportDesk, true);
  assert.equal(DEFAULT_MODULE_FLAGS.focusedNewTeacherMode, false);
  assert.equal(LIGHTWEIGHT_MODULE_FLAGS.supportDesk, false);
  assert.equal(LIGHTWEIGHT_MODULE_FLAGS.focusedNewTeacherMode, true);
});

test("parseModuleFlags 在缺失、空串或损坏内容时回退完整模式", () => {
  for (const raw of [undefined, null, "", "   ", "{not-json", "null", "[]", "42"]) {
    assert.deepEqual(parseModuleFlags(raw), DEFAULT_MODULE_FLAGS, String(raw));
  }
});

test("parseModuleFlags 识别轻量模式并按推荐值补齐缺失开关", () => {
  assert.deepEqual(
    parseModuleFlags(JSON.stringify({ mode: "lightweight" })),
    LIGHTWEIGHT_MODULE_FLAGS
  );
  assert.deepEqual(
    parseModuleFlags(JSON.stringify({ mode: "lightweight", supportDesk: true })),
    { ...LIGHTWEIGHT_MODULE_FLAGS, supportDesk: true }
  );
  assert.deepEqual(
    parseModuleFlags(JSON.stringify({ mode: "full", onboardingCamp: false })),
    { ...DEFAULT_MODULE_FLAGS, onboardingCamp: false }
  );
});

test("normalizeModuleFlags 只接受已知模式与明确的布尔值", () => {
  for (const input of [undefined, null, 42, "lightweight", [], [1, 2]]) {
    assert.deepEqual(normalizeModuleFlags(input), DEFAULT_MODULE_FLAGS, String(input));
  }

  assert.deepEqual(normalizeModuleFlags({ mode: "lightweight" }), LIGHTWEIGHT_MODULE_FLAGS);
  assert.deepEqual(
    normalizeModuleFlags({ mode: "unknown", supportDesk: false }),
    { ...DEFAULT_MODULE_FLAGS, supportDesk: false }
  );
  assert.deepEqual(
    normalizeModuleFlags({ mode: "lightweight", onboardingCamp: "false" }),
    LIGHTWEIGHT_MODULE_FLAGS
  );
  assert.deepEqual(
    normalizeModuleFlags({
      mode: "full",
      onboardingCamp: false,
      supportDesk: false,
      adaptationCheck: false,
      advancedGovernance: false,
      focusedNewTeacherMode: true,
      probationReview: true,
      extra: "ignored",
    }),
    {
      mode: "full",
      onboardingCamp: false,
      supportDesk: false,
      adaptationCheck: false,
      advancedGovernance: false,
      focusedNewTeacherMode: true,
      probationReview: true,
    }
  );
});

test("阶段评估与转正默认关闭，可显式开启并随模式保留", () => {
  assert.equal(DEFAULT_MODULE_FLAGS.probationReview, false);
  assert.equal(LIGHTWEIGHT_MODULE_FLAGS.probationReview, false);
  assert.equal(parseModuleFlags(JSON.stringify({ mode: "full" })).probationReview, false);
  assert.equal(
    parseModuleFlags(JSON.stringify({ mode: "full", probationReview: true })).probationReview,
    true
  );
  assert.equal(
    parseModuleFlags(JSON.stringify({ mode: "lightweight", probationReview: true })).probationReview,
    true
  );
  assert.equal(
    normalizeModuleFlags({ mode: "lightweight", probationReview: "true" }).probationReview,
    false
  );
});

test("normalizeModuleFlags 输出始终包含全部布尔开关", () => {
  const normalized = normalizeModuleFlags({ mode: "lightweight" });
  for (const key of BOOLEAN_FLAG_KEYS) {
    assert.equal(typeof normalized[key], "boolean", key);
  }
});
