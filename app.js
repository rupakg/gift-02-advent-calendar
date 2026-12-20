// Advent Calendar UI. Pure logic is in calendar.js; this file wires the DOM.
// Every piece of user text goes in through textContent / .value, never innerHTML.
import config from "./series-config.js";
import { getGift, renderHeader, renderFooter, applyGiftTheme } from "./shell.js";
import { initShare } from "./share.js";
import { sparkleSVG, confettiBurst, prefersReducedMotion } from "./tokens/graphics.js";
import { garlandSVG, starSVG, lockSVG } from "./art.js";
import {
  LIMITS, encode, decode, measure, checkCalendar, charCount, isoToDay, dayToIso, localDay, doorIso,
  doorStatus, phase, daysUntil, unlockedCount, defaultStart, calendarId,
} from "./calendar.js";
import { SUGGESTIONS, pickTarget } from "./suggestions.js";

const gift = getGift(document.documentElement.dataset.gift);
if (!gift) throw new Error("Set <html data-gift> to a gift number from series-config.json");
applyGiftTheme(gift);
renderHeader(document.getElementById("site-header"));
renderFooter(document.getElementById("site-footer"), gift);
initShare({
  button: document.getElementById("share-btn"),
  status: document.getElementById("share-status"),
  fallbackInput: document.getElementById("share-fallback"),
  title: `${gift.name} | ${config.seriesName}`,
});

const $ = (id) => document.getElementById(id);
const DRAFT_KEY = "advent.draft.v1";
const OPENED_KEY = "advent.opened.v1";
const now = () => new Date();

// ---------- tiny storage helpers (localStorage can be blocked; never let that break the app) ----------
function load(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode or full: ignore */ }
}

// ---------- date formatting (UTC day numbers, so the viewer's time zone cannot shift the printed date) ----------
const fmtDate = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const fmtLong = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const fmtShort = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const dayDate = (day) => new Date(day * 86400000);

// ---------- decoration ----------
// Fewer swags on a phone, more on a wide screen, so the string always spans the main area at about the same bulb size.
const wide = window.matchMedia("(min-width: 600px)");
function drawGarland() {
  const holder = document.createElement("div");
  holder.innerHTML = garlandSVG({ swags: wide.matches ? 6 : 4 });
  $("garland").querySelector(".garland-svg")?.remove();
  $("garland").prepend(holder.firstElementChild);
}
drawGarland();
wide.addEventListener("change", drawGarland);
for (const [i, cls] of [[0, "sp-1"], [2, "sp-2"], [4, "sp-3"]]) {
  const s = document.createElement("span");
  s.className = `hero-spark ${cls}`;
  s.innerHTML = sparkleSVG({ size: i === 2 ? 14 : 18, index: i });
  $("garland").append(s);
}
$("cap-door").textContent = String(LIMITS.maxDoorChars);

// ---------- views ----------
const views = { builder: $("view-builder"), cal: $("view-cal"), error: $("view-error") };
function show(name, focusEl) {
  for (const [k, el] of Object.entries(views)) el.hidden = k !== name;
  $("door-dialog").open && $("door-dialog").close();
  window.scrollTo(0, 0);
  if (focusEl) focusEl.focus({ preventScroll: true });
}

// The "skip to content" link would change the hash and drop the calendar; focus main directly instead.
document.querySelector(".skip-link")?.addEventListener("click", (e) => { e.preventDefault(); $("main").focus(); });

// =====================================================================
// Creator (builder)
// =====================================================================
const form = {
  title: $("in-title"), from: $("in-from"), start: $("in-start"), count: $("in-count"),
  presets: [...document.querySelectorAll('input[name="preset"]')],
};
let texts = []; // messages are kept in memory for up to 31 doors, so shrinking and growing the count loses nothing
let count = 12; // default: 12 doors

function presetValue() { return form.presets.find((r) => r.checked)?.value ?? "12"; }
function setPreset(v) { for (const r of form.presets) r.checked = r.value === v; $("custom-wrap").hidden = v !== "custom"; }

function readDraft() {
  return { title: form.title.value, from: form.from.value, start: form.start.value, doors: texts.slice(0, count).map((t) => t ?? "") };
}
function persist() {
  save(DRAFT_KEY, { title: form.title.value, from: form.from.value, start: form.start.value, count, preset: presetValue(), texts });
}

function renderDoorFields() {
  const list = $("door-fields");
  while (texts.length < count) texts.push("");
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const li = document.createElement("li");
    li.className = "door-field";
    const id = `door-${i + 1}`;
    const label = document.createElement("label");
    label.htmlFor = id;
    const num = document.createElement("span");
    num.className = "df-num";
    num.textContent = `Door ${i + 1}`;
    const when = document.createElement("span");
    when.className = "df-date";
    when.dataset.i = String(i);
    label.append(num, when);
    const ta = document.createElement("textarea");
    ta.id = id; ta.rows = 2; ta.maxLength = LIMITS.maxDoorChars * 2; ta.value = texts[i];
    ta.dataset.i = String(i);
    ta.setAttribute("aria-describedby", `${id}-count`);
    const cnt = document.createElement("span");
    cnt.className = "df-count"; cnt.id = `${id}-count`; cnt.dataset.i = String(i);
    li.append(label, ta, cnt);
    frag.append(li);
  }
  list.replaceChildren(frag);
  refreshFieldMeta();
  renderSuggestTargets();
}
function refreshFieldMeta() {
  const start = form.start.value;
  const ok = isoToDay(start) !== null;
  document.querySelectorAll(".df-date").forEach((el) => {
    const i = Number(el.dataset.i);
    el.textContent = ok ? ` opens ${fmtDate.format(dayDate(isoToDay(start) + i))}` : "";
  });
  document.querySelectorAll(".df-count").forEach((el) => {
    const n = charCount(texts[Number(el.dataset.i)] ?? "");
    el.textContent = `${n} / ${LIMITS.maxDoorChars}`;
    el.classList.toggle("is-over", n > LIMITS.maxDoorChars);
  });
  const r = $("range-note");
  if (ok) {
    const last = isoToDay(start) + count - 1;
    r.textContent = `${count} ${count === 1 ? "door" : "doors"}, from ${fmtShort.format(dayDate(isoToDay(start)))} to ${fmtShort.format(dayDate(last))}. One door a day.`;
  } else r.textContent = "Pick a start date to see the range.";
}
function refreshMeter() {
  const m = measure(readDraft());
  const pct = Math.min(100, Math.round((m.length / LIMITS.maxHashChars) * 100));
  $("size-bar").value = pct;
  const base = `Link size: ${m.length.toLocaleString()} of ${LIMITS.maxHashChars.toLocaleString()} characters allowed.`;
  $("size-text").textContent = m.tooLong
    ? `${base} Too long: shorten some messages (emoji and non-Latin text take more room).`
    : m.soft ? `${base} Long links can get cut off by some chat apps; send a test first.` : base;
  $("size-text").classList.toggle("is-over", m.tooLong);
}
function invalidateLink() { $("link-panel").hidden = true; $("errors").textContent = ""; }
function onChange() {
  refreshFieldMeta(); refreshMeter(); persist(); invalidateLink();
}

// ---------- suggested messages ----------
function renderSuggestTargets() {
  const sel = $("sug-door");
  const keep = sel.value;
  const frag = document.createDocumentFragment();
  const next = document.createElement("option");
  next.value = "next"; next.textContent = "The next empty door";
  frag.append(next);
  for (let i = 0; i < count; i++) {
    const o = document.createElement("option");
    o.value = String(i);
    o.textContent = `Door ${i + 1}${(texts[i] ?? "").trim() ? " (replaces its message)" : ""}`;
    frag.append(o);
  }
  sel.replaceChildren(frag);
  sel.value = [...sel.options].some((o) => o.value === keep) ? keep : "next";
}
(function buildSuggestions() {
  const list = $("sug-list");
  SUGGESTIONS.forEach((msg, k) => {
    const li = document.createElement("li");
    const q = document.createElement("p"); q.className = "sug-text"; q.id = `sug-${k}`; q.textContent = msg;
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn btn--ghost sug-use"; b.dataset.k = String(k);
    b.textContent = "Use this";
    b.setAttribute("aria-describedby", q.id);
    li.append(q, b); list.append(li);
  });
})();
$("sug-list").addEventListener("click", (e) => {
  const b = e.target.closest(".sug-use");
  if (!b) return;
  const i = pickTarget(texts, count, $("sug-door").value);
  if (i < 0) { $("sug-status").textContent = "Every door already has a message. Pick a door in the list to replace one."; return; }
  const had = (texts[i] ?? "").trim() !== "";
  texts[i] = SUGGESTIONS[Number(b.dataset.k)];
  const ta = $(`door-${i + 1}`);
  if (ta) ta.value = texts[i];
  $("sug-status").textContent = `${had ? "Replaced the message in" : "Added to"} Door ${i + 1}.`;
  onChange();
  renderSuggestTargets();
});

function applyPreset(v, { resetStart = true } = {}) {
  setPreset(v);
  count = v === "custom" ? clampCount(Number(form.count.value)) : Number(v);
  if (v !== "custom") form.count.value = String(count);
  if (resetStart) form.start.value = defaultStart(count, now());
  renderDoorFields(); refreshMeter(); persist(); invalidateLink();
}
const clampCount = (n) => (Number.isFinite(n) ? Math.min(LIMITS.maxDoors, Math.max(LIMITS.minDoors, Math.round(n))) : 7);

form.presets.forEach((r) => r.addEventListener("change", () => applyPreset(r.value)));
form.count.addEventListener("change", () => { const n = clampCount(Number(form.count.value)); form.count.value = String(n); count = n; renderDoorFields(); refreshMeter(); persist(); invalidateLink(); });
for (const el of [form.title, form.from, form.start]) el.addEventListener("input", onChange);
$("door-fields").addEventListener("input", (e) => {
  const ta = e.target.closest("textarea");
  if (!ta) return;
  const wasEmpty = !(texts[Number(ta.dataset.i)] ?? "").trim();
  texts[Number(ta.dataset.i)] = ta.value;
  if (wasEmpty !== !ta.value.trim()) renderSuggestTargets();
  onChange();
});
$("builder").addEventListener("submit", (e) => e.preventDefault());

function loadDraft() {
  const d = load(DRAFT_KEY, null);
  const ok = d && typeof d === "object" && Array.isArray(d.texts);
  if (ok) {
    texts = d.texts.slice(0, LIMITS.maxDoors).map((t) => (typeof t === "string" ? t : ""));
    form.title.value = typeof d.title === "string" ? d.title : "";
    form.from.value = typeof d.from === "string" ? d.from : "";
    const preset = ["12", "24", "25", "custom"].includes(d.preset) ? d.preset : "12";
    setPreset(preset);
    count = clampCount(Number(d.count));
    form.count.value = String(count);
    form.start.value = isoToDay(d.start) !== null ? d.start : defaultStart(count, now());
  } else {
    setPreset("12"); count = 12; form.count.value = "12"; form.start.value = defaultStart(12, now());
  }
  renderDoorFields(); refreshMeter();
}

function linkUrl(hash) { return `${location.origin === "null" ? "" : location.origin}${location.pathname}${location.search}#${hash}`; }
function validate() {
  const draft = readDraft();
  const { cal, errors } = checkCalendar(draft);
  if (!cal) return { errors };
  try { return { cal, hash: encode(cal) }; } catch (e) { return { errors: [e.message] }; }
}
function reportErrors(errors) {
  $("errors").textContent = errors.slice(0, 3).join(" ") + (errors.length > 3 ? ` (and ${errors.length - 3} more)` : "");
}
$("make-link").addEventListener("click", () => {
  const r = validate();
  if (!r.hash) { reportErrors(r.errors); $("link-panel").hidden = true; return; }
  $("errors").textContent = "";
  const out = $("link-out");
  out.value = linkUrl(r.hash);
  $("link-panel").hidden = false;
  $("link-status").textContent = `Link ready (${r.hash.length.toLocaleString()} characters).`;
  $("share-link").hidden = !navigator.share;
  $("link-panel").scrollIntoView({ block: "nearest" });
  out.focus(); out.select();
});
$("copy-link").addEventListener("click", async () => {
  const out = $("link-out");
  try { await navigator.clipboard.writeText(out.value); $("link-status").textContent = "Link copied."; }
  catch { out.focus(); out.select(); $("link-status").textContent = "Press and hold, or Ctrl+C, to copy the selected link."; }
});
$("share-link").addEventListener("click", async () => {
  try { await navigator.share({ title: form.title.value.trim() || "Advent Calendar", url: $("link-out").value }); }
  catch (e) { if (e?.name !== "AbortError") $("link-status").textContent = "Sharing is not available here; use Copy link."; }
});
$("preview-btn").addEventListener("click", () => {
  const r = validate();
  if (!r.cal) { reportErrors(r.errors); return; }
  $("errors").textContent = "";
  openCalendar(r.cal, { mode: "preview" });
});

// =====================================================================
// Calendar (receiver and creator preview)
// =====================================================================
const cs = { cal: null, mode: "receiver", id: "", asReceiver: false, pretend: "", opened: new Set() };

function effectiveToday() {
  if (cs.mode === "preview" && cs.asReceiver && isoToDay(cs.pretend) !== null) return isoToDay(cs.pretend);
  return localDay(now());
}
function statusOf(i) {
  if (cs.mode === "preview" && !cs.asReceiver) return "open"; // creator preview: the date lock is off
  return doorStatus(cs.cal.start, i, effectiveToday());
}

function openCalendar(cal, { mode, hash = "" }) {
  cs.cal = cal; cs.mode = mode; cs.asReceiver = false; cs.pretend = "";
  cs.id = hash ? calendarId(hash) : "";
  const store = load(OPENED_KEY, {});
  cs.opened = new Set(mode === "receiver" && Array.isArray(store[cs.id]) ? store[cs.id] : []);
  $("as-receiver").checked = false;
  $("in-pretend").value = dayToIso(localDay(now()));
  $("pretend-wrap").hidden = true;
  $("preview-bar").hidden = mode !== "preview";
  $("receiver-actions").hidden = mode === "preview";
  show("cal", $("cal-title"));
  renderCalendar(true);
}
function rememberOpened() {
  if (cs.mode !== "receiver" || !cs.id) return;
  const store = load(OPENED_KEY, {});
  store[cs.id] = [...cs.opened];
  const keys = Object.keys(store);
  if (keys.length > 20) for (const k of keys.slice(0, keys.length - 20)) delete store[k]; // keep the store small
  save(OPENED_KEY, store);
}

function renderCalendar(animate = false) {
  const { cal } = cs;
  const today = effectiveToday();
  const n = cal.doors.length;
  $("cal-title").textContent = cal.title || "Advent Calendar";
  $("cal-from").textContent = cal.from ? `From ${cal.from}` : "A little calendar for you";

  const ph = phase(cal.start, n, today);
  const startDay = isoToDay(cal.start);
  let msg;
  if (cs.mode === "preview" && !cs.asReceiver) {
    msg = "Every door is open in this preview. Receivers only see doors up to their own date.";
  } else if (ph === "before") {
    const d = daysUntil(cal.start, today);
    msg = `The first door opens on ${fmtLong.format(dayDate(startDay))}, ${d === 1 ? "tomorrow" : `in ${d} days`}. Come back then. Until then the doors stay shut.`;
  } else if (ph === "after") {
    msg = `All ${n} ${n === 1 ? "door is" : "doors are"} open. The calendar ran from ${fmtShort.format(dayDate(startDay))} to ${fmtShort.format(dayDate(startDay + n - 1))}, and you can open any of them again.`;
  } else {
    const k = unlockedCount(cal.start, n, today);
    msg = `Door ${k} of ${n} opens today. Earlier doors are open too; later ones stay shut until their day.`;
  }
  $("cal-phase").textContent = msg;
  const openable = cs.mode === "preview" && !cs.asReceiver ? n : unlockedCount(cal.start, n, today);
  $("cal-progress").textContent = cs.mode === "receiver" ? `${[...cs.opened].filter((i) => i < n).length} of ${n} doors opened by you. ${openable} can be opened today.` : "";
  $("door-status").textContent = "";

  const list = $("doors");
  list.classList.toggle("enter", animate);
  const frag = document.createDocumentFragment();
  for (let i = 0; i < n; i++) {
    const st = statusOf(i);
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.className = `door door--${st}${cs.opened.has(i) ? " is-open" : ""}`;
    b.dataset.i = String(i);
    b.style.setProperty("--i", String(Math.min(i, 24)));
    const date = fmtDate.format(dayDate(isoToDay(cal.start) + i));
    const label = `Door ${i + 1}, ${st === "locked" ? `locked, opens ${date}` : st === "today" ? `today, ${date}` : date}${cs.opened.has(i) ? ", opened" : ""}`;
    b.setAttribute("aria-label", label);
    if (st === "locked") b.setAttribute("aria-disabled", "true");
    const back = document.createElement("span");
    back.className = "door-back"; back.setAttribute("aria-hidden", "true"); back.innerHTML = starSVG({ size: 26 });
    const bn = document.createElement("span"); bn.className = "door-back-n"; bn.textContent = String(i + 1); back.append(bn);
    const front = document.createElement("span");
    front.className = "door-front"; front.setAttribute("aria-hidden", "true");
    const num = document.createElement("span"); num.className = "door-n"; num.textContent = String(i + 1);
    const dt = document.createElement("span"); dt.className = "door-date"; dt.textContent = fmtShort.format(dayDate(isoToDay(cal.start) + i));
    front.append(num, dt);
    if (st === "locked") { const lk = document.createElement("span"); lk.className = "door-lock"; lk.innerHTML = lockSVG(); front.append(lk); }
    b.append(back, front);
    li.append(b);
    frag.append(li);
  }
  list.replaceChildren(frag);
}

$("doors").addEventListener("click", (e) => {
  const b = e.target.closest(".door");
  if (!b) return;
  const i = Number(b.dataset.i);
  const st = statusOf(i);
  const date = fmtLong.format(dayDate(isoToDay(cs.cal.start) + i));
  if (st === "locked") {
    b.classList.remove("shake"); void b.offsetWidth; b.classList.add("shake");
    $("door-status").textContent = `Door ${i + 1} is locked. It opens on ${date}, by the date on your device.`;
    return;
  }
  const first = !cs.opened.has(i);
  cs.opened.add(i);
  if (cs.mode === "receiver") rememberOpened();
  b.classList.add("is-open");
  b.setAttribute("aria-label", b.getAttribute("aria-label").replace(/, opened$/, "") + ", opened");
  if (cs.mode === "receiver") $("cal-progress").textContent = `${[...cs.opened].length} of ${cs.cal.doors.length} doors opened by you. ${unlockedCount(cs.cal.start, cs.cal.doors.length, effectiveToday())} can be opened today.`;
  lastDoor = b;
  const go = () => showDoor(i, date, first);
  if (prefersReducedMotion()) go(); else setTimeout(go, 420);
});
document.getElementById("doors").addEventListener("animationend", (e) => e.target.classList?.remove("shake"));

function showDoor(i, date, first) {
  const dlg = $("door-dialog");
  const text = cs.cal.doors[i];
  $("dlg-when").textContent = date;
  $("dlg-h").textContent = `Door ${i + 1}`;
  const from = cs.cal.from;
  $("dlg-text").textContent = text || (from ? `No message today, just a wave from ${from}.` : "No message today, just a wave.");
  if (typeof dlg.showModal === "function") { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute("open", "");
  if (first) confettiBurst($("dlg-body"), { count: 24 });
}
let lastDoor = null; // Safari does not focus buttons on tap, so return focus ourselves when the dialog closes
$("door-dialog").addEventListener("close", () => { lastDoor?.focus({ preventScroll: true }); });
$("dlg-close").addEventListener("click", () => $("door-dialog").close());
$("door-dialog").addEventListener("click", (e) => { if (e.target === $("door-dialog")) $("door-dialog").close(); }); // click on the backdrop

$("as-receiver").addEventListener("change", (e) => {
  cs.asReceiver = e.target.checked;
  $("pretend-wrap").hidden = !cs.asReceiver;
  cs.pretend = cs.asReceiver ? $("in-pretend").value : "";
  $("preview-note").textContent = cs.asReceiver ? "Showing what a receiver sees. Change the pretend date to step through the days." : "The date lock is off so you can read every door.";
  renderCalendar();
});
$("in-pretend").addEventListener("input", (e) => { cs.pretend = e.target.value; renderCalendar(); });
$("back-edit").addEventListener("click", () => { show("builder", $("app-title")); });
$("preview-note").textContent = "The date lock is off so you can read every door.";

$("copy-edit").addEventListener("click", () => {
  const cal = cs.cal;
  texts = cal.doors.slice();
  count = cal.doors.length;
  form.title.value = cal.title; form.from.value = cal.from; form.start.value = cal.start; form.count.value = String(count);
  setPreset([12, 24, 25].includes(count) ? String(count) : "custom");
  history.replaceState(null, "", location.pathname + location.search);
  renderDoorFields(); refreshMeter(); persist(); invalidateLink();
  show("builder", $("app-title"));
});

// =====================================================================
// Router
// =====================================================================
const REASONS = {
  "too-long": "The link is longer than this app allows, so it was probably changed.",
  format: "The link is not in the format this calendar uses.",
  corrupt: "The link looks damaged, perhaps cut short by a chat app or email.",
  shape: "The link does not hold a calendar this app can read.",
  caps: "The link holds more than this app allows (too many doors or too much text).",
  empty: "The link is empty.",
};
function route() {
  const h = location.hash.replace(/^#/, "");
  if (h === "") { show("builder"); return; }
  if (!/^adv/.test(h)) return; // other fragments (like #main) never change the view
  const r = decode(h);
  if (r.ok) { openCalendar(r.cal, { mode: "receiver", hash: h }); return; }
  $("err-msg").textContent = REASONS[r.reason] ?? REASONS.corrupt;
  show("error", $("err-h"));
}
window.addEventListener("hashchange", route);
loadDraft();
route();
