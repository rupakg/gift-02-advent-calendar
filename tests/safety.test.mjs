// Guard: user text must never reach innerHTML. Only static SVG builders (art.js, graphics.js) may.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("every innerHTML assignment in app.js uses a static SVG builder", () => {
  const src = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const uses = src.split("\n").filter((l) => /\.innerHTML\s*=/.test(l) && !l.trim().startsWith("//"));
  assert.ok(uses.length > 0);
  for (const l of uses) assert.match(l, /=\s*(garlandSVG|sparkleSVG|starSVG|lockSVG)\(/, l.trim());
});

test("no insertAdjacentHTML, document.write or eval in the app", () => {
  for (const f of ["app.js", "calendar.js", "art.js"]) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /insertAdjacentHTML|document\.write|\beval\(|new Function\(/, f);
  }
});
