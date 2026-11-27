import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bmrMifflin,
  suggestedKcal,
  suggestedMacros,
  kcalSanityOk,
  zigzagFactor,
  effectiveKcalGoal,
  daysBetween,
  ZIGZAG_FACTORS,
} from "../src/lib/nutrition.ts";

test("Mifflin-St Jeor BMR matches the published formula", () => {
  // 10*80 + 6.25*180 - 5*30 + 5 = 1780
  assert.equal(bmrMifflin({ sex: "male", weightKg: 80, heightCm: 180, age: 30 }), 1780);
  // 10*60 + 6.25*165 - 5*30 - 161 = 1320.25
  assert.equal(bmrMifflin({ sex: "female", weightKg: 60, heightCm: 165, age: 30 }), 1320.25);
});

test("suggestedKcal applies the goal adjustment and rounds to 10", () => {
  const base = { sex: "male", weightKg: 80, heightCm: 180, age: 30, activityLevel: "moderate" };
  const maintain = suggestedKcal({ ...base, goalType: "maintain" });
  assert.equal(maintain % 10, 0);
  assert.equal(suggestedKcal({ ...base, goalType: "lose" }), Math.round((1780 * 1.55 - 450) / 10) * 10);
  assert.ok(suggestedKcal({ ...base, goalType: "gain" }) > maintain);
});

test("suggestedMacros respects the protein floor and adds up close to the target", () => {
  const m = suggestedMacros(2200, 90);
  assert.ok(m.protein >= Math.round((1.8 * 90) / 5) * 5);
  const kcal = m.protein * 4 + m.carbs * 4 + m.fat * 9;
  assert.ok(Math.abs(kcal - 2200) < 30, `got ${kcal}`);
});

test("kcalSanityOk accepts ±20% and rejects kJ-like values", () => {
  assert.equal(kcalSanityOk(250, 10, 30, 10), true); // derived 250
  assert.equal(kcalSanityOk(1046, 10, 30, 10), false); // kJ
  assert.equal(kcalSanityOk(0, 0, 0, 0), true);
  assert.equal(kcalSanityOk(50, 0, 0, 0), false);
});

test("zigzag factors keep the weekly total at 7× base", () => {
  for (const plan of ["plan1", "plan2"] as const) {
    const sum = ZIGZAG_FACTORS[plan].reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 7) < 1e-9, `${plan} sums to ${sum}`);
  }
});

test("zigzagFactor cycles weekly and ignores days before start", () => {
  assert.equal(zigzagFactor("plan1", "2026-01-01", "2025-12-31"), null);
  assert.equal(zigzagFactor("plan1", "2026-01-01", "2026-01-01"), 1.15);
  assert.equal(zigzagFactor("plan1", "2026-01-01", "2026-01-08"), 1.15);
  assert.equal(zigzagFactor(null, "2026-01-01", "2026-01-03"), null);
  assert.equal(effectiveKcalGoal(2000, null, null, "2026-01-01"), 2000);
  assert.equal(effectiveKcalGoal(2000, "plan2", "2026-01-01", "2026-01-01"), 1700);
});

test("daysBetween is DST-safe", () => {
  assert.equal(daysBetween("2026-03-28", "2026-03-30"), 2);
  assert.equal(daysBetween("2026-10-24", "2026-10-26"), 2);
});
