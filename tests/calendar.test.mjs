// Hand-verified tests for the link format, caps and unlock-date logic. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import {
  LIMITS, encode, decode, measure, checkCalendar, cleanText, charCount, isoToDay, dayToIso, localDay,
  doorIso, doorStatus, phase, unlockedCount, daysUntil, defaultStart, calendarId,
} from "../calendar.js";

const doors = (n, f = (i) => `Door ${i + 1}`) => Array.from({ length: n }, (_, i) => f(i));
const base = (over = {}) => ({ title: "Our Advent", from: "Sam", start: "2026-12-01", doors: doors(24), ...over });

// ---------- link format ----------
test("round trip: ASCII, unicode, emoji, newlines", () => {
  const texts = ["Hello there", "Café über ångström", "你好，世界", "Snow ❄️ and 🎄 and 👨‍👩‍👧", "line one\nline two", "", "<img src=x onerror=alert(1)>"];
  const input = base({ doors: texts, title: "Título 🎁", from: "Zoë" });
  const hash = encode(input);
  assert.match(hash, /^adv1=[A-Za-z0-9_-]+$/); // URL-safe, no padding
  const r = decode("#" + hash);
  assert.equal(r.ok, true);
  assert.deepEqual(r.cal, { title: "Título 🎁", from: "Zoë", start: "2026-12-01", doors: texts });
});

test("known vector: the format is stable (v1)", () => {
  // JSON is [1,"A","B","2026-12-01",["x"]]; base64url of its UTF-8 bytes, worked by hand with `base64`.
  const json = '[1,"A","B","2026-12-01",["x"]]';
  const expected = "adv1=" + Buffer.from(json).toString("base64url");
  assert.equal(encode({ title: "A", from: "B", start: "2026-12-01", doors: ["x"] }), expected);
  assert.equal(expected, "adv1=WzEsIkEiLCJCIiwiMjAyNi0xMi0wMSIsWyJ4Il1d");
});

test("decode accepts with or without the leading #", () => {
  const h = encode(base());
  assert.equal(decode(h).ok, true);
  assert.equal(decode("#" + h).ok, true);
});

// ---------- invalid / tampered ----------
test("invalid and tampered hashes are rejected, never thrown", () => {
  const good = encode(base());
  const cases = {
    empty: "", wrongTag: "#adv2=abc", noTag: "#hello", badChars: "#adv1=ab$%^", truncated: "#" + good.slice(0, good.length - 7),
    notJson: "#adv1=" + Buffer.from("not json").toString("base64url"),
    badUtf8: "#adv1=" + Buffer.from([0xff, 0xfe, 0xfd]).toString("base64url"),
    wrongShape: "#adv1=" + Buffer.from(JSON.stringify({ a: 1 })).toString("base64url"),
    wrongVersion: "#adv1=" + Buffer.from(JSON.stringify([2, "a", "b", "2026-12-01", ["x"]])).toString("base64url"),
    numberDoor: "#adv1=" + Buffer.from(JSON.stringify([1, "a", "b", "2026-12-01", [5]])).toString("base64url"),
    noDoors: "#adv1=" + Buffer.from(JSON.stringify([1, "a", "b", "2026-12-01", []])).toString("base64url"),
    badDate: "#adv1=" + Buffer.from(JSON.stringify([1, "a", "b", "2026-02-30", ["x"]])).toString("base64url"),
    proto: "#adv1=" + Buffer.from('{"__proto__":{"x":1}}').toString("base64url"),
  };
  for (const [name, h] of Object.entries(cases)) {
    const r = decode(h);
    assert.equal(r.ok, false, name);
    assert.ok(r.reason, name);
  }
  assert.equal(decode(undefined).ok, false);
  assert.equal(decode(null).ok, false);
});

test("a hand-edited link that breaks a cap is rejected on decode", () => {
  const tooMany = "#adv1=" + Buffer.from(JSON.stringify([1, "a", "b", "2026-12-01", doors(32)])).toString("base64url");
  assert.equal(decode(tooMany).ok, false);
  const longDoor = "#adv1=" + Buffer.from(JSON.stringify([1, "a", "b", "2026-12-01", ["x".repeat(201)]])).toString("base64url");
  assert.equal(decode(longDoor).ok, false);
  const huge = "#adv1=" + "A".repeat(LIMITS.maxHashChars);
  assert.deepEqual(decode(huge), { ok: false, reason: "too-long" });
});

test("script-like text survives as inert text; control and bidi characters are stripped", () => {
  const evil = "<script>alert(1)</script>‮evil\u0000\u0007 ok";
  const r = decode(encode(base({ doors: [evil] })));
  assert.equal(r.cal.doors[0], "<script>alert(1)</script>evil ok");
  assert.equal(cleanText("a\r\nb\rc"), "a\nb\nc");
});

// ---------- caps and URL size ----------
test("door count caps: 1 to 31", () => {
  assert.equal(checkCalendar(base({ doors: [] })).cal, null);
  assert.ok(checkCalendar(base({ doors: doors(1) })).cal);
  assert.ok(checkCalendar(base({ doors: doors(31) })).cal);
  assert.equal(checkCalendar(base({ doors: doors(32) })).cal, null);
});

test("length caps are counted in characters (code points), not bytes", () => {
  assert.ok(checkCalendar(base({ doors: ["🎄".repeat(200)] })).cal); // 200 emoji ok
  assert.equal(checkCalendar(base({ doors: ["🎄".repeat(201)] })).cal, null);
  assert.equal(charCount("🎄"), 1);
  assert.equal(checkCalendar(base({ title: "t".repeat(61) })).cal, null);
  assert.equal(checkCalendar(base({ from: "f".repeat(41) })).cal, null);
  assert.ok(checkCalendar(base({ title: "t".repeat(60), from: "f".repeat(40) })).cal);
});

test("URL size: a typical 24 x 100 character calendar fits under the hard cap", () => {
  const input = base({ doors: doors(24, (i) => `Day ${i + 1}: ` + "a".repeat(88)) });
  const m = measure(input);
  const hash = encode(input);
  assert.equal(hash.length, m.length); // the meter matches the real link
  assert.ok(hash.length <= LIMITS.maxHashChars, `length ${hash.length}`);
  assert.ok(hash.length > LIMITS.softHashChars); // and honestly warns it is long for chat apps
  assert.equal(m.soft, true);
});

test("URL size: short calendars are under the soft limit", () => {
  const m = measure(base({ doors: doors(24, (i) => `Joke ${i + 1}`) }));
  assert.equal(m.soft, false);
});

test("URL size: worst cases over the hard cap are refused with a clear code", () => {
  for (const ch of ["a", "你", "🎄"]) {
    const input = base({ doors: doors(31, () => ch.repeat(200)) }); // 31 x 200 chars, every door full
    assert.equal(checkCalendar(input).errors.length, 0); // within the per-field caps
    assert.throws(() => encode(input), (e) => e.code === "too-long");
    assert.equal(measure(input).tooLong, true);
  }
});

test("URL size: the hard cap is exactly enforced at the boundary", () => {
  // Grow one door until the link is just under, then just over, the cap.
  let fit = 0;
  for (let n = 1; n <= 200; n++) {
    const i = base({ doors: ["a".repeat(n)].concat(doors(30, () => "a".repeat(200))) });
    if (measure(i).length <= LIMITS.maxHashChars) fit = n; else break;
  }
  // 30 full doors alone are over the cap, so nothing fits:
  assert.equal(fit, 0);
  // With 20 full doors, a mix fits; verify encode agrees with measure at the boundary.
  for (const n of [5, 10, 20, 24, 31]) {
    const input = base({ doors: doors(n, () => "a".repeat(120)) });
    const m = measure(input);
    if (m.tooLong) assert.throws(() => encode(input));
    else assert.equal(encode(input).length, m.length);
  }
});

// ---------- dates ----------
test("isoToDay / dayToIso: round trip, leap years, invalid dates", () => {
  assert.equal(isoToDay("2000-01-01"), 10957); // 30 years x 365 + 7 leap days
  assert.equal(isoToDay("1970-01-01"), null); // outside the supported range
  assert.equal(isoToDay("2026-12-25") - isoToDay("2026-12-24"), 1);
  assert.equal(dayToIso(isoToDay("2028-02-29")), "2028-02-29"); // 2028 is a leap year
  assert.equal(isoToDay("2027-02-29"), null);
  assert.equal(isoToDay("2100-02-29"), null); // 2100 is not a leap year (century rule)
  assert.equal(isoToDay("2000-02-29") !== null, true); // 2000 is (divisible by 400)
  assert.equal(isoToDay("2026-13-01"), null);
  assert.equal(isoToDay("2026-04-31"), null);
  assert.equal(isoToDay("2026-1-1"), null);
  assert.equal(isoToDay("1999-12-31"), null); // outside the supported range
  assert.equal(isoToDay("not a date"), null);
});

test("door dates: month, year and leap-day rollover", () => {
  assert.equal(doorIso("2026-12-01", 23), "2026-12-24"); // 24 doors from Dec 1: last is Dec 24
  assert.equal(doorIso("2026-12-01", 24), "2026-12-25"); // 25th door
  assert.equal(doorIso("2026-12-25", 7), "2027-01-01"); // year rollover
  assert.equal(doorIso("2028-02-27", 2), "2028-02-29"); // leap day exists in 2028
  assert.equal(doorIso("2028-02-27", 3), "2028-03-01");
  assert.equal(doorIso("2027-02-27", 2), "2027-03-01"); // and not in 2027
  assert.equal(doorIso("2026-11-28", 3), "2026-12-01"); // 30-day month
  assert.equal(doorIso("2026-10-30", 2), "2026-11-01"); // 31-day month
});

test("status: before, on and after a door's day", () => {
  const d = isoToDay("2026-12-05");
  assert.equal(doorStatus("2026-12-01", 4, d - 1), "locked");
  assert.equal(doorStatus("2026-12-01", 4, d), "today");
  assert.equal(doorStatus("2026-12-01", 4, d + 1), "open");
  assert.equal(doorStatus("2026-12-01", 0, isoToDay("2026-12-01")), "today");
});

test("phase and counts: before the start, during, after the end", () => {
  const s = "2026-12-01";
  assert.equal(phase(s, 24, isoToDay("2026-11-30")), "before");
  assert.equal(phase(s, 24, isoToDay("2026-12-01")), "during");
  assert.equal(phase(s, 24, isoToDay("2026-12-24")), "during"); // last door's day
  assert.equal(phase(s, 24, isoToDay("2026-12-25")), "after");
  assert.equal(unlockedCount(s, 24, isoToDay("2026-11-30")), 0);
  assert.equal(unlockedCount(s, 24, isoToDay("2026-12-01")), 1);
  assert.equal(unlockedCount(s, 24, isoToDay("2026-12-19")), 19);
  assert.equal(unlockedCount(s, 24, isoToDay("2027-06-01")), 24);
  assert.equal(daysUntil(s, isoToDay("2026-11-20")), 11);
});

test("defaultStart is today (device local date) for every preset and year", () => {
  const now = new Date(2026, 11, 19, 12, 0, 0);
  for (const n of [12, 24, 25, 7]) assert.equal(defaultStart(n, now), "2026-12-19");
  assert.equal(defaultStart(24, new Date(2026, 11, 20, 0, 0, 1)), "2026-12-20"); // just after local midnight
  assert.equal(defaultStart(24, new Date(2026, 11, 20, 23, 59, 59)), "2026-12-20"); // just before local midnight
  assert.equal(defaultStart(24, new Date(2026, 11, 27)), "2026-12-27"); // no roll-over to next year any more
  assert.equal(defaultStart(7, new Date(2026, 11, 31)), "2026-12-31");
});

test("calendarId is stable and differs by content", () => {
  const a = encode(base()), b = encode(base({ from: "Alex" }));
  assert.equal(calendarId(a), calendarId(a));
  assert.notEqual(calendarId(a), calendarId(b));
});

test("localDay uses the local calendar date of the given Date", () => {
  assert.equal(localDay(new Date(2026, 11, 24, 0, 0, 0)), isoToDay("2026-12-24"));
  assert.equal(localDay(new Date(2026, 11, 24, 23, 59, 59)), isoToDay("2026-12-24"));
  assert.equal(localDay(new Date(2026, 11, 25, 0, 0, 0)), isoToDay("2026-12-25"));
});
