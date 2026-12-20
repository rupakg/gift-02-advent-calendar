// The unlock rule is "the receiver's local calendar day". These tests run the same checks in child
// processes with different TZ settings (day boundary, DST changes, far-east and far-west zones).
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const calUrl = new URL("../calendar.js", import.meta.url).href;
function inZone(tz, code, arg = null) {
  const src = `import * as c from ${JSON.stringify(calUrl)}; const out = (${code})(c, ${JSON.stringify(arg)}); console.log(JSON.stringify(out));`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", src], { env: { ...process.env, TZ: tz }, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

const ZONES = ["UTC", "America/New_York", "Europe/London", "Asia/Kolkata", "Australia/Lord_Howe", "Pacific/Auckland", "Pacific/Kiritimati", "Pacific/Pago_Pago"];

test("day boundary: 23:59:59 is still yesterday's door, 00:00:00 opens the next (every zone)", () => {
  for (const tz of ZONES) {
    const r = inZone(tz, (c) => {
      const s = "2026-12-01"; // door index 23 = Dec 24
      const late = new Date(2026, 11, 23, 23, 59, 59), mid = new Date(2026, 11, 24, 0, 0, 0), end = new Date(2026, 11, 24, 23, 59, 59);
      return [c.doorStatus(s, 23, c.localDay(late)), c.doorStatus(s, 23, c.localDay(mid)), c.doorStatus(s, 23, c.localDay(end)), c.doorStatus(s, 23, c.localDay(new Date(2026, 11, 25, 0, 0, 0)))];
    });
    assert.deepEqual(r, ["locked", "today", "today", "open"], tz);
  }
});

test("same instant, different receivers: Kiritimati (UTC+14) is on Dec 25 while Pago Pago (UTC-11) is still on Dec 23", () => {
  const code = (c) => { const now = new Date("2026-12-24T10:30:00Z"); return [c.dayToIso(c.localDay(now)), c.doorStatus("2026-12-01", 23, c.localDay(now))]; };
  assert.deepEqual(inZone("Pacific/Kiritimati", code), ["2026-12-25", "open"]);
  assert.deepEqual(inZone("Pacific/Pago_Pago", code), ["2026-12-23", "locked"]);
  assert.deepEqual(inZone("UTC", code), ["2026-12-24", "today"]);
});

test("DST changes do not move a door: every day in a spring-forward and a fall-back week unlocks on its own date", () => {
  for (const [tz, start] of [["America/New_York", "2026-03-06"], ["America/New_York", "2026-10-30"], ["Europe/London", "2026-03-27"], ["Europe/London", "2026-10-23"], ["Australia/Lord_Howe", "2026-04-01"]]) {
    const r = inZone(tz, (c, start) => {
      const out = [];
      for (let i = 0; i < 10; i++) {
        const iso = c.doorIso(start, i);
        const [y, m, d] = iso.split("-").map(Number);
        // 00:00 local, 12:00 local and 23:59 local of that date must all see door i as "today"
        for (const [h, mi] of [[0, 0], [12, 0], [23, 59]]) out.push(c.doorStatus(start, i, c.localDay(new Date(y, m - 1, d, h, mi, 0))));
        // and the previous local day sees it locked
        out.push(c.doorStatus(start, i, c.localDay(new Date(y, m - 1, d - 1, 23, 59, 0))));
      }
      return out;
    }, start);
    for (let i = 0; i < r.length; i += 4) assert.deepEqual(r.slice(i, i + 4), ["today", "today", "today", "locked"], `${tz} ${start} door ${i / 4}`);
  }
});

test("leap day: a Feb 27 2028 calendar opens Feb 29 on Feb 29 local time, and Mar 1 2027 follows Feb 28 2027", () => {
  for (const tz of ["UTC", "America/New_York", "Pacific/Auckland"]) {
    const r = inZone(tz, (c) => [
      c.doorStatus("2028-02-27", 2, c.localDay(new Date(2028, 1, 28, 23, 59, 0))),
      c.doorStatus("2028-02-27", 2, c.localDay(new Date(2028, 1, 29, 0, 0, 0))),
      c.doorStatus("2027-02-27", 2, c.localDay(new Date(2027, 1, 28, 23, 59, 0))), // door 2 is Mar 1 2027
      c.doorStatus("2027-02-27", 2, c.localDay(new Date(2027, 2, 1, 0, 0, 0))),
    ]);
    assert.deepEqual(r, ["locked", "today", "locked", "today"], tz);
  }
});

test("before the start and after the end, in a far-east zone", () => {
  const r = inZone("Pacific/Kiritimati", (c) => [c.phase("2026-12-01", 24, c.localDay(new Date(2026, 10, 30, 23, 59, 0))), c.phase("2026-12-01", 24, c.localDay(new Date(2026, 11, 25, 0, 0, 0)))]);
  assert.deepEqual(r, ["before", "after"]);
});
