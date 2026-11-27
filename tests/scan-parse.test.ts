import { test } from "node:test";
import assert from "node:assert/strict";
import { extractJson, fixNutrientsKcal, sanitizeSearchTerm } from "../src/lib/scan-parse.ts";

const parse = (s: string) => JSON.parse(extractJson(s)!);

test("extractJson strips fences and think tags", () => {
  assert.deepEqual(parse('<think>hmm</think>```json\n{"a": 1}\n```'), { a: 1 });
  assert.deepEqual(parse('Sure! {"a": {"b": 2}} hope it helps'), { a: { b: 2 } });
  assert.equal(extractJson("no json here"), null);
});

test("extractJson repairs kJ/kcal fractions, comma decimals and trailing commas", () => {
  assert.deepEqual(parse('{"kcal": 1056/250, "fat": 4,5, "x": [1,2,],}'), {
    kcal: 250,
    fat: 4.5,
    x: [1, 2],
  });
});

test("fixNutrientsKcal converts kJ read as kcal", () => {
  const n = { kcal: 1046, protein_g: 10, carbs_g: 30, fat_g: 10 }; // derived 250
  fixNutrientsKcal(n);
  assert.equal(n.kcal, 250);
});

test("fixNutrientsKcal derives missing or zero kcal from macros", () => {
  const missing = { kcal: null, protein_g: 10, carbs_g: 30, fat_g: 10 };
  fixNutrientsKcal(missing);
  assert.equal(missing.kcal, 250);

  const zero = { kcal: 0, protein_g: 10, carbs_g: 30, fat_g: 10 };
  fixNutrientsKcal(zero);
  assert.equal(zero.kcal, 250);
});

test("fixNutrientsKcal leaves plausible values alone", () => {
  const n = { kcal: 260, protein_g: 10, carbs_g: 30, fat_g: 10 };
  fixNutrientsKcal(n);
  assert.equal(n.kcal, 260);
  fixNutrientsKcal(null);
});

test("sanitizeSearchTerm removes PostgREST/LIKE control characters", () => {
  assert.equal(sanitizeSearchTerm("rice),id.eq.1"), "rice id.eq.1");
  assert.equal(sanitizeSearchTerm("100% (zero)"), "100 zero");
  assert.equal(sanitizeSearchTerm("  لبن، عربي  "), "لبن، عربي");
  assert.equal(sanitizeSearchTerm("x".repeat(100)).length, 60);
});
