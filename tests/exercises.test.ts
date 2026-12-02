import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeExercises, mergeGroups, normName } from "../src/lib/exercises.ts";

test("sanitizeExercises clamps and drops junk", () => {
  const out = sanitizeExercises([
    { name: "  بنش برس  ", muscle: "chest", sets: [{ reps: 10, kg: 60 }, { reps: "", kg: null }, { reps: -3, kg: 5000 }] },
    { name: "", muscle: "chest", sets: [] },
    { name: "تمرين غريب", muscle: "nope", sets: [{ reps: "8", kg: "22.5" }] },
    "garbage",
  ]);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], { name: "بنش برس", muscle: "chest", sets: [{ reps: 10, kg: 60 }] });
  assert.deepEqual(out[1], { name: "تمرين غريب", muscle: "other", sets: [{ reps: 8, kg: 22.5 }] });
});

test("mergeGroups unions picked muscles with exercise muscles", () => {
  const ex = sanitizeExercises([{ name: "تراي بالحبل", muscle: "triceps", sets: [] }]);
  assert.deepEqual(mergeGroups(["chest", "bogus", "chest"], ex), ["chest", "triceps"]);
  assert.deepEqual(mergeGroups(undefined, []), []);
  assert.deepEqual(mergeGroups(["arms"], []), ["arms"]); // legacy values stay valid
});

test("normName folds hamza / ta marbuta", () => {
  assert.equal(normName("أرجل  إضافية"), normName("ارجل اضافيه"));
});
