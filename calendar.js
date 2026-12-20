// Advent Calendar: pure logic (no DOM). Shared by the browser UI and the Node tests.
//
// LINK FORMAT (designed first, before any UI):
//   #adv1=<base64url( UTF-8( JSON [1, title, from, startISO, [doorText, ...]] ) )>
//   - "adv1" is the version tag; a future format becomes "adv2" and old links keep working.
//   - Door i (0-based) unlocks on the receiver's local calendar day start + i.
//   - No server, no account: the whole calendar lives in the link. It can be read by anyone with the link.
//
// CAPS (all enforced on encode AND decode, so a tampered link is rejected, not trusted):
//   doors 1..31, door text 200 characters, title 60, from 40, whole hash 6000 characters.
//   The hash cap is the binding limit (about 4.4 KB of JSON). Emoji and CJK text use 3-4 bytes per character.

export const VERSION_TAG = "adv1";
export const LIMITS = Object.freeze({
  minDoors: 1,
  maxDoors: 31,
  maxDoorChars: 200,
  maxTitleChars: 60,
  maxFromChars: 40,
  maxHashChars: 6000, // characters after the "#"
  softHashChars: 2000, // some chat apps cut links longer than this
  minYear: 2000,
  maxYear: 2100,
});

export class CalendarError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "CalendarError";
    this.code = code;
  }
}

// ---------- text safety ----------
// Strip C0/C1 control characters (keep newline) and bidi override/isolate marks, normalise line endings.
// Rendering uses textContent, so this is defence in depth and keeps lookalike-reordering tricks out.
const BAD_CHARS = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F‪-‮⁦-⁩﻿]/g;
export function cleanText(s) {
  return String(s ?? "").replace(/\r\n?/g, "\n").replace(BAD_CHARS, "").trim();
}
export const charCount = (s) => [...String(s)].length; // code points (a family emoji counts as several)

// ---------- dates (all day maths in UTC day numbers, so DST and time zones cannot shift a day) ----------
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parse "YYYY-MM-DD" to a day number (days since 1970-01-01), or null if not a real calendar date. */
export function isoToDay(iso) {
  const m = ISO.exec(String(iso));
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < LIMITS.minYear || y > LIMITS.maxYear) return null;
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null; // e.g. Feb 30
  return t / 86400000;
}
export function dayToIso(day) {
  const dt = new Date(day * 86400000);
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(dt.getUTCFullYear(), 4)}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
}
/** The receiver's local calendar day (what their wall calendar says right now). */
export function localDay(now = new Date()) {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
}
export const doorDay = (startIso, index) => isoToDay(startIso) + index;
export const doorIso = (startIso, index) => dayToIso(doorDay(startIso, index));

/** "locked" before the door's day, "today" on it, "open" after it. */
export function doorStatus(startIso, index, today) {
  const d = doorDay(startIso, index);
  return today < d ? "locked" : today === d ? "today" : "open";
}
/** "before" the first door, "during" the run, "after" the last door's day. */
export function phase(startIso, count, today) {
  const first = isoToDay(startIso);
  if (today < first) return "before";
  if (today > first + count - 1) return "after";
  return "during";
}
export const daysUntil = (startIso, today) => isoToDay(startIso) - today;
/** How many doors a receiver can open on day `today` (0..count). */
export function unlockedCount(startIso, count, today) {
  return Math.max(0, Math.min(count, today - isoToDay(startIso) + 1));
}

/** Suggested start date for a preset. The year rolls to next year once Dec 25 has passed. */
export function defaultStart(count, now = new Date()) {
  const afterXmas = now.getMonth() === 11 && now.getDate() > 25;
  const y = now.getFullYear() + (afterXmas ? 1 : 0);
  if (count === 12) return `${y}-12-13`; // 12 doors, last one on Dec 24
  if (count === 24 || count === 25) return `${y}-12-01`;
  return dayToIso(localDay(now) + 1); // custom: tomorrow
}

// ---------- base64url over UTF-8 (works in browsers and Node 20) ----------
function toB64url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x2000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x2000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(s) {
  const b = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b + "=".repeat((4 - (b.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ---------- validation ----------
/**
 * Normalise and check a calendar {title, from, start, doors[]}. Returns {cal, errors[]}.
 * errors are human-readable strings for the form; cal is null when there are errors.
 */
export function checkCalendar(input) {
  const errors = [];
  const title = cleanText(input?.title);
  const from = cleanText(input?.from);
  const start = String(input?.start ?? "");
  const doors = Array.isArray(input?.doors) ? input.doors.map(cleanText) : [];
  if (charCount(title) > LIMITS.maxTitleChars) errors.push(`The title is over ${LIMITS.maxTitleChars} characters.`);
  if (charCount(from) > LIMITS.maxFromChars) errors.push(`The "from" name is over ${LIMITS.maxFromChars} characters.`);
  if (doors.length < LIMITS.minDoors || doors.length > LIMITS.maxDoors)
    errors.push(`Use between ${LIMITS.minDoors} and ${LIMITS.maxDoors} doors.`);
  const first = isoToDay(start);
  if (first === null) errors.push("Pick a valid start date.");
  else if (first + doors.length - 1 > isoToDay(`${LIMITS.maxYear}-12-31`)) errors.push("The calendar runs past the year 2100.");
  doors.forEach((t, i) => {
    if (charCount(t) > LIMITS.maxDoorChars) errors.push(`Door ${i + 1} is over ${LIMITS.maxDoorChars} characters.`);
  });
  return errors.length ? { cal: null, errors } : { cal: { title, from, start, doors }, errors };
}

// ---------- encode / decode ----------
/** Returns the hash text WITHOUT the leading "#". Throws CalendarError with a code. */
export function encode(input) {
  const { cal, errors } = checkCalendar(input);
  if (!cal) throw new CalendarError("invalid", errors.join(" "));
  const json = JSON.stringify([1, cal.title, cal.from, cal.start, cal.doors]);
  const hash = `${VERSION_TAG}=${toB64url(new TextEncoder().encode(json))}`;
  if (hash.length > LIMITS.maxHashChars)
    throw new CalendarError("too-long", `The link would be ${hash.length} characters; the limit is ${LIMITS.maxHashChars}. Shorten some messages.`);
  return hash;
}
/** Link length for the size meter; never throws. Returns {length, ok, tooLong}. */
export function measure(input) {
  const doors = Array.isArray(input?.doors) ? input.doors.map(cleanText) : [];
  const json = JSON.stringify([1, cleanText(input?.title), cleanText(input?.from), String(input?.start ?? ""), doors]);
  const length = VERSION_TAG.length + 1 + Math.ceil((new TextEncoder().encode(json).length * 4) / 3);
  return { length, tooLong: length > LIMITS.maxHashChars, soft: length > LIMITS.softHashChars };
}
/** Parse "#adv1=..." (or without the "#"). Returns {ok:true, cal} or {ok:false, reason}. Never throws. */
export function decode(hash) {
  try {
    const h = String(hash ?? "").replace(/^#/, "");
    if (!h) return { ok: false, reason: "empty" };
    if (h.length > LIMITS.maxHashChars) return { ok: false, reason: "too-long" };
    const m = /^adv1=([A-Za-z0-9_-]+)$/.exec(h);
    if (!m) return { ok: false, reason: "format" };
    const text = new TextDecoder("utf-8", { fatal: true }).decode(fromB64url(m[1]));
    const a = JSON.parse(text);
    if (!Array.isArray(a) || a.length !== 5 || a[0] !== 1) return { ok: false, reason: "shape" };
    const [, title, from, start, doors] = a;
    if (typeof title !== "string" || typeof from !== "string" || typeof start !== "string") return { ok: false, reason: "shape" };
    if (!Array.isArray(doors) || doors.some((d) => typeof d !== "string")) return { ok: false, reason: "shape" };
    const { cal } = checkCalendar({ title, from, start, doors });
    return cal ? { ok: true, cal } : { ok: false, reason: "caps" };
  } catch {
    return { ok: false, reason: "corrupt" };
  }
}

/** Short stable id for remembering which doors a receiver opened (FNV-1a over the hash text). */
export function calendarId(hash) {
  let h = 0x811c9dc5;
  for (let i = 0; i < hash.length; i++) { h ^= hash.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
