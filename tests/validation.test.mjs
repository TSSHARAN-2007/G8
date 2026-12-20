import test from "node:test";
import assert from "node:assert/strict";
import { validateAnswer, numericValue, displayAnswer, readProgress } from "../supabase/functions/check-answer/validation.mjs";

test("MCQ and MSQ validate options without AI", () => {
  assert.equal(validateAnswer("MCQ", 0, 0, 0, 4), true);
  assert.equal(validateAnswer("MCQ", 1, 0, 0, 4), false);
  assert.throws(() => validateAnswer("MCQ", null, 0, 0, 4));
  assert.equal(validateAnswer("MSQ", [2,0], [0,2], 0, 4), true);
  assert.equal(validateAnswer("MSQ", [0], [0,2], 0, 4), false);
  assert.throws(() => validateAnswer("MSQ", [0,0], [0], 0, 4));
});
test("numeric answers use tolerance and reject empty or malformed input", () => {
  assert.equal(validateAnswer("NAT", "1.25", 1.2, 0.06), true);
  assert.equal(validateAnswer("NAT", "2", 1.2, 0.06), false);
  assert.ok(Number.isNaN(numericValue("")));
  assert.throws(() => validateAnswer("NAT", "12abc", 12));
});
test("text accepts normalized alternatives and requests semantic review otherwise", () => {
  assert.equal(validateAnswer("TEXT", "  Binary   Search. ", ["binary search", "bisection"]), true);
  assert.equal(validateAnswer("TEXT", "divide the interval in half", "binary search"), null);
  assert.throws(() => validateAnswer("TEXT", "  ", "binary search"));
});
test("saved answers support legacy rows and review states", () => {
  assert.deepEqual(readProgress({selected_answer: 2, is_correct: false}), {answer: 2, status: "incorrect", feedback: ""});
  assert.equal(readProgress({selected_answer: {g8_version: 1, answer: "x", status: "review", feedback: "Check"}}).status, "review");
  assert.equal(displayAnswer("MSQ", {answer: [0,2]}), "A, C");
});
