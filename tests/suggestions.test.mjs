import test from "node:test";
import assert from "node:assert/strict";
import { SUGGESTIONS, pickTarget } from "../suggestions.js";
import { LIMITS, charCount, encode, decode } from "../calendar.js";

test("there are exactly ten unique suggestions that fit the door cap", () => {
  assert.equal(SUGGESTIONS.length, 10);
  assert.equal(new Set(SUGGESTIONS).size, 10);
  for (const s of SUGGESTIONS) {
    assert.ok(s.trim().length > 0);
    assert.ok(charCount(s) <= LIMITS.maxDoorChars, s);
    assert.doesNotMatch(s, /[\u0000-\u001f\u007f<>]/, s);
  }
});

test("a full calendar of suggestions still fits in a link", () => {
  const doors = Array.from({ length: 24 }, (_, i) => SUGGESTIONS[i % 10]);
  const h = encode({ title: "T", from: "F", start: "2026-12-01", doors });
  assert.ok(h.length <= LIMITS.maxHashChars);
  const r = decode("#" + h);
  assert.equal(r.ok, true);
  assert.deepEqual(r.cal.doors, doors);
});

test("pickTarget: next empty door skips filled and whitespace-only doors", () => {
  assert.equal(pickTarget(["a", "  ", ""], 3), 1);
  assert.equal(pickTarget(["a", "b"], 3), 2);
  assert.equal(pickTarget(["a", "b", "c"], 3), -1);
  assert.equal(pickTarget([], 0), -1);
});

test("pickTarget: explicit door is honoured and bounds-checked", () => {
  assert.equal(pickTarget(["a", "b", "c"], 3, "1"), 1);
  assert.equal(pickTarget([], 3, 2), 2);
  assert.equal(pickTarget([], 3, "3"), -1);
  assert.equal(pickTarget([], 3, "-1"), -1);
  assert.equal(pickTarget([], 3, "x"), -1);
});
