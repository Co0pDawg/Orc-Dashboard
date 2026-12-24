// Write-time checks for board docs against README "Data contract". Pure: warnings only, never blocks a write.

/** The five stage states the page knows. */
export const STATES = ["pending", "active", "rework", "done", "skipped"];
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/;
const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

/** True when s is an ISO time with seconds optional and an offset (or Z). */
export const isIso = s => typeof s === "string" && ISO.test(s) && !Number.isNaN(Date.parse(s));

/** Warnings for a sessions or cards doc; opts.sessionExists(id) adds the card-to-session check (server side). */
export function lint(collection, data, {sessionExists} = {}){
  if (collection !== "sessions" && collection !== "cards") return [];
  if (!isObj(data)) return ["doc is not an object"];
  const w = [];
  const time = (v, where) => { if (v !== undefined && !isIso(v)) w.push(`${where} is not an ISO time with offset: ${JSON.stringify(v)}`); };
  const lines = (arr, where, sub) => {
    if (arr === undefined) return;
    if (!Array.isArray(arr)) { w.push(`${where} is not an array`); return; }
    arr.forEach((e, i) => {
      if (!isObj(e) || e.at === undefined || typeof e.text !== "string") { w.push(`${where}[${i}] needs at and text`); return; }
      time(e.at, `${where}[${i}].at`);
      if (sub) lines(e.sub, `${where}[${i}].sub`, false);
    });
  };
  if (typeof data.title !== "string" || !data.title) w.push("missing title");
  time(data.updated, "updated");
  time(data.started, "started");
  if (collection === "sessions"){
    lines(data.events, "events", true);
    if (data.links !== undefined){
      if (!isObj(data.links)) w.push("links is not an object");
      else for (const [k, t] of Object.entries(data.links))
        if (typeof t !== "string" || !t.startsWith("https://") || !t.includes("{id}")) w.push(`links.${k} must be an https:// template containing {id}`);
    }
    if (data.sprint !== undefined) sprintLint(data.sprint, w);
    if (data.report !== undefined) reportLint(data.report, w);
  } else {
    if (data.stages !== undefined && !isLegacyStages(data.stages)){
      if (!Array.isArray(data.stages)) w.push("stages is not an array of {label, state}");
      else data.stages.forEach((s, i) => {
        if (!isObj(s) || typeof s.label !== "string" || typeof s.state !== "string") { w.push(`stages[${i}] is not {label, state}`); return; }
        if (!STATES.includes(s.state)) w.push(`stages[${i}] (${s.label}) state ${JSON.stringify(s.state)} is not one of ${STATES.join("|")}`);
        time(s.started, `stages[${i}].started`);
      });
    }
    lines(data.progress, "progress", false);
    if (sessionExists && typeof data.session === "string" && !exists(sessionExists, data.session)) w.push(`session ${data.session} does not exist`);
  }
  return w;
}

// The optional `sprint` mirror. kind, clock, start and deadline are always present; every other part may be absent.
function sprintLint(s, w){
  if (!isObj(s)) { w.push("sprint is not an object"); return; }
  if (s.kind !== "build" && s.kind !== "bug-hunt") w.push(`sprint.kind ${JSON.stringify(s.kind)} is not build or bug-hunt`);
  if (!(Number.isFinite(s.clock) && s.clock > 0)) w.push(`sprint.clock is not a positive number of minutes: ${JSON.stringify(s.clock)}`);
  for (const k of ["start", "deadline", "coreComplete"])
    if (!isIso(s[k]) && !(k === "coreComplete" && s[k] === undefined)) w.push(`sprint.${k} is not an ISO time with offset: ${JSON.stringify(s[k])}`);
  const each = (k, ok, needs) => {
    if (s[k] === undefined) return;
    if (!Array.isArray(s[k])) { w.push(`sprint.${k} is not an array`); return; }
    s[k].forEach((x, i) => { if (!isObj(x) || !ok(x)) w.push(`sprint.${k}[${i}] needs ${needs}`); });
  };
  const str = v => typeof v === "string";
  each("acs", a => str(a.id) && str(a.text) && (a.status === "met" || a.status === "not met"), "id, text and status met or not met");
  each("catches", c => isIso(c.at) && str(c.title) && ["detail", "caughtBy", "fix", "guard"].every(k => c[k] === undefined || str(c[k])),
    "an ISO at with offset and a title; detail, caughtBy, fix and guard are text");
  for (const [k, a] of [["tests", "passed"], ["hidden", "found"]])
    if (s[k] !== undefined && !(isObj(s[k]) && [s[k][a], s[k].total].every(n => Number.isInteger(n) && n >= 0))) w.push(`sprint.${k} needs whole numbers ${a} and total`);
}

// The optional `report` (change report) on a session doc. Checked strictly against the contract; js/model.js reportOf is the tolerant reader.
const RISKS = ["high", "medium", "low"];
const isSha = v => typeof v === "string" && /^[0-9a-f]{7,40}$/i.test(v);
const nonEmpty = v => typeof v === "string" && v.trim().length > 0;
const isRepoPath = p => typeof p === "string" && p.length > 0 && !p.startsWith("/") && !p.endsWith("/") && !p.includes("\\") && !/^[a-zA-Z]:/.test(p)
  && p.split("/").every(s => s.trim() && s !== "." && s !== "..");
const isLineRange = s => {
  if (typeof s !== "string") return false;
  const m = /^(\d+)(?:-(\d+))?$/.exec(s);
  if (!m) return false;
  const a = Number(m[1]), b = m[2] ? Number(m[2]) : null;
  return a >= 1 && (b === null || b >= a);
};
// The page drops what it does not know, so a misspelt key ("notrun") would vanish without a word.
const REPORT_KEYS = ["at", "commit", "base", "summary", "items", "undescribed", "checked", "notRun"];
const ITEM_KEYS = ["title", "ids", "risk", "why", "happened", "change", "code", "tests", "open"];
const CODE_KEYS = ["file", "lines", "method", "before", "after"];
function reportLint(r, w){
  if (!isObj(r)) { w.push("report is not an object"); return; }
  const known = (o, keys, where) => { for (const k of Object.keys(o)) if (!keys.includes(k)) w.push(`${where} has an unknown key ${JSON.stringify(k)}; known: ${keys.join(", ")}`); };
  known(r, REPORT_KEYS, "report");
  if (!isIso(r.at)) w.push(`report.at is not an ISO time with offset: ${JSON.stringify(r.at)}`);
  if (r.commit !== undefined && !isSha(r.commit)) w.push(`report.commit is not a git sha: ${JSON.stringify(r.commit)}`);
  if (r.base !== undefined && !isSha(r.base)) w.push(`report.base is not a git sha: ${JSON.stringify(r.base)}`);
  if (!nonEmpty(r.summary)) w.push("report.summary must be non-empty text");
  const strList = (arr, where) => {
    if (arr === undefined) return;
    if (!Array.isArray(arr)) { w.push(`${where} is not an array`); return; }
    arr.forEach((x, i) => { if (!nonEmpty(x)) w.push(`${where}[${i}] must be non-empty text`); });
  };
  if (!Array.isArray(r.items) || !r.items.length) w.push("report.items must be a non-empty array");
  else r.items.forEach((it, i) => {
    const p = `report.items[${i}]`;
    if (!isObj(it)) { w.push(`${p} is not an object`); return; }
    known(it, ITEM_KEYS, p);
    for (const k of ["title", "why", "happened", "change"]) if (!nonEmpty(it[k])) w.push(`${p}.${k} must be non-empty text`);
    if (!RISKS.includes(it.risk)) w.push(`${p}.risk ${JSON.stringify(it.risk)} is not high, medium or low`);
    strList(it.ids, `${p}.ids`);
    strList(it.tests, `${p}.tests`);
    if (it.open !== undefined && typeof it.open !== "string") w.push(`${p}.open must be text`);
    if (!Array.isArray(it.code) || !it.code.length) w.push(`${p}.code must be a non-empty array`);
    else it.code.forEach((c, j) => {
      const cp = `${p}.code[${j}]`;
      if (!isObj(c)) { w.push(`${cp} is not an object`); return; }
      known(c, CODE_KEYS, cp);
      if (!isRepoPath(c.file)) w.push(`${cp}.file must be a repo-relative path with forward slashes: ${JSON.stringify(c.file)}`);
      if (!isLineRange(c.lines)) w.push(`${cp}.lines must be a line or range: ${JSON.stringify(c.lines)}`);
      for (const k of ["method", "before", "after"]) if (c[k] !== undefined && typeof c[k] !== "string") w.push(`${cp}.${k} must be text`);
    });
  });
  if (r.undescribed !== undefined && !Array.isArray(r.undescribed)) w.push("report.undescribed is not an array");
  else (r.undescribed || []).forEach((f, i) => { if (!isRepoPath(f)) w.push(`report.undescribed[${i}] must be a repo-relative path with forward slashes: ${JSON.stringify(f)}`); });
  strList(r.checked, "report.checked");
  strList(r.notRun, "report.notRun");
}

// A lookup that throws (an id the store rejects, like "sessions/abc") means the reference is bad: a warning, never an error,
// because lint runs after a write was applied and must not change that write's answer.
const exists = (fn, id) => { try { return !!fn(id); } catch { return false; } };

// The page also reads stages stored as an object ({build: "done"} or {build: {state, started}}); js/model.js stagesOf.
const isLegacyStages = st => isObj(st);

/** Lower-severity notes that never fail `lint` or block a write: today only the legacy stages object. */
export function notes(collection, data){
  return collection === "cards" && isObj(data) && isLegacyStages(data.stages) ? ["legacy stages object; write the array form"] : [];
}

/**
 * A card's stages as [{label, state, started?}] in stored order, whatever shape was stored. Mirrors js/model.js stagesOf
 * (an object entry {build: "done"} or {build: {state, started}} becomes one stage, the key capitalised); an object entry
 * without a state gets "pending", so every entry is a valid {label, state}. An unknown state stays raw (lint warns).
 */
export function stagesArray(st){
  const cap = k => k.charAt(0).toUpperCase() + k.slice(1);
  if (Array.isArray(st)) return st;
  if (isObj(st)) return Object.entries(st).map(([k, v]) => isObj(v) ? {label: cap(k), ...v, state: v.state == null ? "pending" : String(v.state)} : {label: cap(k), state: String(v)});
  return [];
}

// README "Data contract", the chips rule: a session is touched by its started, updated, completed, every event and
// sub-event at, and each of its cards' updated, progress[].at and stages[].started. Mirrors js/model.js touchTimes,
// which local/ cannot import (the CLI must run from a copy of local/ alone).
/** Every touch time (ms) of session doc s ({id, data}) and its cards ({data}); unparseable times are left out. */
export function touchTimes(s, cards = []){
  const d = isObj(s.data) ? s.data : {}, list = x => Array.isArray(x) ? x.filter(isObj) : [];
  return [d.started, d.updated, d.completed, ...list(d.events).flatMap(e => [e.at, ...list(e.sub).map(x => x.at)]),
    ...cards.map(c => c.data).filter(c => isObj(c) && c.session === s.id).flatMap(c => [c.updated, ...list(c.progress).map(p => p.at), ...stagesArray(c.stages).filter(isObj).map(x => x.started)])]
    .map(t => typeof t === "string" ? Date.parse(t) : NaN).filter(Number.isFinite);
}
