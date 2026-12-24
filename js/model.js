// Pure data logic over the db documents: no DOM, no storage.

/** Sleek stage-state labels. */
export const LABEL = {done:"Done", active:"In progress", rework:"Rework", pending:"Queued", skipped:"Skipped"};
/** 1337 stage-state words. */
export const WORD = {done:"✓ done", active:"● running", rework:"✗ rework", pending:"· queued", skipped:"– skipped"};
/** True for a stage state the page knows; any other state shows raw, with a warning style, and never counts as done. */
export const knownState = st => Object.hasOwn(LABEL, String(st));
/** x when it is an array, without null and non-object entries; else []. A malformed doc must not stop the board. */
export const listOf = x => Array.isArray(x) ? x.filter(o => o && typeof o === "object") : [];
/** A snapshot's docs as [{id, data}], without docs whose data is not an object (a null doc must not stop the board). */
export const snapDocs = snap => (snap && Array.isArray(snap.docs) ? snap.docs : []).map(d => ({id: d.id, data: d.data()}))
  .filter(d => d.data && typeof d.data === "object" && !Array.isArray(d.data));
/** A session doc's events, guarded like listOf. */
export const eventsOf = d => listOf(d && d.events);
/** The activity log turns amber after this long without an event. */
export const QUIET_MS = 45 * 60000;

// The contract stores stages as [{label, state, started?}], but writers have also stored an object
// ({build: "done"} or {build: {state, started}}), so every reader goes through this.
/** A card's stages as [{label, state, started?}], whatever shape was stored. */
export function stagesOf(c){
  const st = c && c.stages, cap = k => k.charAt(0).toUpperCase() + k.slice(1);
  if (Array.isArray(st)) return st.filter(x => x && typeof x === "object");
  if (st && typeof st === "object") return Object.entries(st).map(([k, v]) => v && typeof v === "object" ? {label: cap(k), ...v} : {label: cap(k), state: String(v)});
  return [];
}
// A PR stage still pending does not hold a card back: a branch's tickets often share one PR opened later.
/** True when a stage counts as finished: done, skipped, or a PR stage still pending. */
const settled = s => s.state === "done" || s.state === "skipped" || (s.state === "pending" && /^pr$/i.test(s.label || ""));
/** A card's overall state: rework beats active beats done (skipped and a pending PR count as done); otherwise pending. */
export function cardState(c){
  const st = stagesOf(c);
  if (st.some(s => s.state === "rework")) return "rework";
  if (st.some(s => s.state === "active")) return "active";
  if (st.length && st.every(settled)) return "done";
  return "pending";
}
/** Sleek pill text for a card. */
export function stageLabel(c){
  const st = stagesOf(c), s = cardState(c);
  if (s === "done") return "Done";
  const cur = st.find(x => x.state === "rework") || st.find(x => x.state === "active");
  if (cur) return (s === "rework" ? "Rework: " : "") + cur.label;
  const next = st.find(x => x.state === "pending");
  const odd = st.find(x => !knownState(x.state));
  if (odd) return `${odd.label}: ${odd.state}`;
  return st.some(x => x.state === "done") && next ? "Next: " + next.label : "Queued";
}
// The stage a card is waiting on (rework first), timed from its `started`, else the card's last update.
/** Start time of the stage a card is waiting on, or null. */
export function stageSince(c){
  const st = stagesOf(c), cur = st.find(x => x.state === "rework") || st.find(x => x.state === "active");
  return cur ? (cur.started || c.updated) : null;
}
/** "bad", "good" or "" for an event line, by its wording. */
export function tone(text){
  if (/\b(rework|fail(ed|ing|s)?|blocked|error|denied|refused)\b/i.test(text)) return "bad";
  if (/\b(accept(ed)?|committed|pushed|approved|passed|merged)\b/i.test(text)) return "good";
  return "";
}
/** Stage and ticket counts across a session's cards. */
export function progress(cards){
  const all = cards.flatMap(stagesOf);
  return {all: all.length, done: all.filter(settled).length, tickets: cards.length, ticketsDone: cards.filter(c => cardState(c) === "done").length};
}
// The orchestrator finishes a session by writing `completed` (or status Done). With the "pr" setting a finished session whose
// pull request is still open (draft or active) is not done yet; a session that never recorded a PR finishes as before.
/** True when the orchestrator has marked the session finished. */
export const orchestratorDone = s => !!s.data.completed || /^(done|complete|completed|finished)$/i.test(s.data.status || "");
/** True when a PR status is final: completed or merged (done), closed or abandoned (dropped). */
export const prFinal = status => /^(completed|merged|closed|abandoned)$/i.test(String(status || ""));
/** True when a PR status means it is still in review: draft, active, open or ready. */
export const prOpen = status => /^(draft|active|open|ready)$/i.test(String(status || ""));
/** True when a session is finished under the viewer's setting: "orchestrator" (default) or "pr". */
export const isDone = (s, mode = "orchestrator") => orchestratorDone(s) && (mode !== "pr" || !s.data.pr || !s.data.pr.id || prFinal(s.data.pr.status));
/** A card's agent-posted progress lines, or []. */
export const progressOf = c => listOf(c && c.progress);
// A dispatch event that names its `card` also nests that card's agent-posted progress from its time until the next
// dispatch for the same card, so a builder's milestones sit under "builder dispatched" and a refuter's under its own.
/** Sub-lines nested under events[i], oldest first. */
export function subsOf(events, i, cards){
  const e = events[i] || {}, own = listOf(e.sub);
  const c = e.card && cards.find(x => x && x._id === e.card);
  if (!c || !Array.isArray(c.progress)) return own;
  const from = Date.parse(e.at), next = events.slice(i + 1).find(x => x && x.card === e.card), to = next ? Date.parse(next.at) : Infinity;
  return own.concat(progressOf(c).filter(p => { const t = Date.parse(p.at); return t >= from && t < to; })).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
/** Newest activity, counting sub-events and agent-posted card progress; null when none. */
export const lastAt = (events, cards = []) => listOf(events).flatMap(e => [e.at, ...listOf(e.sub).map(x => x.at)]).concat(listOf(cards).flatMap(c => progressOf(c).map(x => x.at))).filter(t => !isNaN(Date.parse(t))).reduce((m, t) => !m || Date.parse(t) > Date.parse(m) ? t : m, null);
// A session counts on a day when it, an event or sub-event, or one of its cards (update, progress line, stage start)
// falls between that local midnight and the next, so a session started days ago shows again on each day it was touched.
/** Every time the session or one of its cards was touched: the sources touchedOn and session search both read. */
export function touchTimes(s, cards = []){
  const d = s.data || {}, events = eventsOf(d);
  return [d.started, d.updated, d.completed, ...events.flatMap(e => [e.at, ...listOf(e.sub).map(x => x.at)]),
    ...listOf(cards).filter(c => c.session === s.id).flatMap(c => [c.updated, ...progressOf(c).map(p => p.at), ...stagesOf(c).map(x => x.started)])];
}
/** True when the session or one of its cards was touched on the local day date (yyyy-MM-dd). */
export function touchedOn(s, date, cards = []){
  const a = new Date(date + "T00:00:00"), b = new Date(a); b.setDate(b.getDate() + 1);
  return touchTimes(s, cards).some(t => { const x = Date.parse(t); return x >= a.getTime() && x < b.getTime(); });
}
// Sessions on the chips: the day's sessions (on = touched that day), unfinished first (newest update first), finished
// after them when shown. A past day always shows its finished sessions, because history is mostly finished sessions.
/** Sessions offered on the chips. */
export function visibleSessions(sessions, showDone, mode, on = () => true, past = false){
  const day = sessions.filter(on);
  return day.filter(s => !isDone(s, mode)).concat(showDone || past ? day.filter(s => isDone(s, mode)) : []);
}
/** The Show finished count: the day's finished sessions, 0 on a past day (they always show there). */
export const doneCount = (sessions, mode, on = () => true, past = false) => past ? 0 : sessions.filter(s => on(s) && isDone(s, mode)).length;
// What the stack shows: the saved list minus hidden finished sessions, else the newest unfinished session.
/** Session ids the stack shows. */
export function liveIds(shown, vis){
  const ids = shown.filter(id => vis.some(s => s.id === id));
  return ids.length || !vis.length ? ids : [vis[0].id];
}
// Each shown session has its own activity log pane, so its id carries the session id.
/** Pane id of a session's activity log. */
export const logId = sid => "log:" + sid;
/** True for an activity log pane id. */
export const isLog = id => id.startsWith("log:");
// A reorder sees only the panes on screen; ids it did not see (cards Hide done keeps out) go back after the id they followed.
/** next with every id of prev it lacks re-inserted after the id that came before it in prev. */
export function mergeOrder(prev, next){
  const out = [...next];
  prev.forEach((id, i) => { if (!out.includes(id)) out.splice(i ? out.indexOf(prev[i - 1]) + 1 : 0, 0, id); });
  return out;
}
// An empty snapshot (first load before data, a server restarted on an empty dir) says nothing about which sessions exist.
/** The saved selection minus ids no session has; unchanged when there are no sessions at all. */
export const prunedShown = (shown, sessions) => sessions.length ? shown.filter(id => sessions.some(x => x.id === id)) : shown;
// A sprint is optional and mirrored from another tool's files, so each part is read on its own: a malformed one is dropped
// (or reads "not recorded") and the rest still shows.
const words = v => typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
const counts = (o, a, b) => o && [o[a], o[b]].every(n => Number.isInteger(n) && n >= 0) ? {[a]: o[a], [b]: o[b]} : null;
/** A session doc's `sprint`, cleaned: every text a string, every list an array, bad counts null; null when it has none. */
export function sprintOf(d){
  const s = d && d.sprint;
  if (!s || typeof s !== "object" || Array.isArray(s)) return null;
  return {
    bugHunt: s.kind === "bug-hunt", clock: s.clock, start: words(s.start), coreComplete: words(s.coreComplete),
    acs: listOf(s.acs).map(a => ({id: words(a.id), text: words(a.text), status: words(a.status) || "not recorded"})).filter(a => a.id || a.text),
    tests: counts(s.tests, "passed", "total"), hidden: counts(s.hidden, "found", "total"),
    catches: listOf(s.catches).map(c => ({at: words(c.at), title: words(c.title), detail: words(c.detail), caughtBy: words(c.caughtBy), fix: words(c.fix), guard: words(c.guard)})).filter(c => c.title || c.detail),
  };
}
// Minutes are whole and rounded down, like every other elapsed time here. `past` compares milliseconds, so the warning
// starts at the deadline (start plus clock) and not a minute after it.
// null without a usable start or length; `minutes` is null when `completed` is set but unreadable, so it never counts on.
/** The sprint clock at nowMs, or frozen at `completed`: {clock, minutes, left, over, past, pct (0-100), core, finished}. */
export function sprintClock(sprint, completed, nowMs){
  const {clock} = sprint, start = Date.parse(sprint.start), finished = !!completed;
  if (typeof clock !== "number" || !(clock > 0 && clock < Infinity) || isNaN(start)) return null;
  const since = t => isNaN(t) ? null : Math.max(0, t - start), whole = ms => ms === null ? null : Math.floor(ms / 60000);
  const ms = since(finished ? Date.parse(completed) : nowMs), minutes = whole(ms), past = ms > clock * 60000;
  const gap = n => Math.max(0, +n.toFixed(1)); // a clock of 7.5 min must not print a float's tail
  return {clock, minutes, left: gap(clock - minutes), over: past ? gap(minutes - clock) : 0, past, pct: Math.min(100, ms / (clock * 600)), core: whole(since(Date.parse(sprint.coreComplete))), finished};
}

// A change report is optional and written by an agent, so every part is read tolerantly: a bad item, code entry or
// list entry is dropped and never hides the rest. An unknown risk sorts at the top with high so it is never buried.
const RISK_RANK = {high: 0, unknown: 0, medium: 1, low: 2};
const plainList = arr => Array.isArray(arr) ? arr.filter(x => typeof x === "string").map(x => x.trim()).filter(Boolean) : [];
const idList = arr => Array.isArray(arr) ? arr.map(words).filter(Boolean) : [];
const codeText = v => typeof v === "string" && v.trim() ? v : "";
const cleanCode = c => {
  const file = words(c.file), lines = words(c.lines);
  return file && lines ? {file, lines, method: words(c.method), before: codeText(c.before), after: codeText(c.after)} : null;
};
const cleanItem = it => {
  const title = words(it.title);
  if (!title) return null;
  const raw = typeof it.risk === "string" ? it.risk.trim().toLowerCase() : "";
  const risk = raw === "high" || raw === "medium" || raw === "low" ? raw : "unknown";
  return {
    title, ids: idList(it.ids), risk, why: words(it.why), happened: words(it.happened), change: words(it.change),
    code: listOf(it.code).filter(c => !Array.isArray(c)).map(cleanCode).filter(Boolean),
    tests: plainList(it.tests), open: words(it.open)
  };
};
// An item's key holds its choices (open or closed), focus and place through a rewritten report, so it depends on nothing
// but the item: its title and ids as JSON, which no title can imitate, and a count that only an exact duplicate raises.
const keyed = items => {
  const seen = new Map();
  return items.map(it => {
    const k = JSON.stringify([it.title, it.ids]), n = (seen.get(k) || 0) + 1;
    seen.set(k, n);
    return {...it, key: JSON.stringify([it.title, it.ids, n])};
  });
};
/**
 * Items whose title or ids were rewritten, as [old key, new key] pairs: an old key that is gone and a new one that share a
 * title or their ids. When either could be more than one item it is left out, since a guess would move a choice to another item.
 */
export function renamedKeys(before, after){
  const gone = before.filter(k => !after.includes(k)), come = after.filter(k => !before.includes(k));
  const same = (a, b) => { const [t, ids] = JSON.parse(a), [t2, ids2] = JSON.parse(b); return t === t2 || ids.length > 0 && JSON.stringify(ids) === JSON.stringify(ids2); };
  return gone.flatMap(a => {
    const to = come.filter(b => same(a, b));
    return to.length === 1 && gone.filter(x => same(x, to[0])).length === 1 ? [[a, to[0]]] : [];
  });
}
/** A session doc's `report`, cleaned and sorted riskiest first (unknown counts as high); null when absent or unreadable. */
export function reportOf(d){
  const r = d && d.report;
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  const items = keyed(listOf(r.items).filter(x => !Array.isArray(x)).map(cleanItem).filter(Boolean)); // before the sort: a risk is not part of a key
  if (!items.length) return null;
  items.sort((a, b) => RISK_RANK[a.risk] - RISK_RANK[b.risk]);
  return {
    at: words(r.at), commit: words(r.commit), base: words(r.base), summary: words(r.summary),
    items, undescribed: plainList(r.undescribed), checked: plainList(r.checked), notRun: plainList(r.notRun)
  };
}

// A card's `tokens` should be a number, but writers have also stored text ("41k", "builder 305735 + refuter 174644",
// "324k (105.6k builder, 128k refuter)") and one count per agent ({builder: 347951, refuter: 212297}).
const scaled = (n, unit) => Math.round(Number(n.replace(/,/g, "")) * ({k: 1e3, m: 1e6}[(unit || "").toLowerCase()] || 1));
// One number, with or without words around it. Beside other words a number under 1,000 is not a count ("12 files").
function textTokens(text){
  const m = /^(\D*\s)?(\d[\d,]*(?:\.\d+)?)\s*([km])?(\s\D*)?$/i.exec(text.trim());
  if (!m) return 0;
  const n = scaled(m[2], m[3]), bare = !m[1] && /^(\s*tokens?\s*)?$/i.test(m[4] || "");
  return bare || n >= 1000 ? n : 0;
}
/** A card's tokens as one number: text and per-agent counts are added up, anything unreadable is 0. */
export function tokenCount(c){
  const v = c && c.tokens;
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? v : 0;
  // A bracket breaks down the count before it, and a semicolon starts a remark, so neither is added.
  if (typeof v === "string") return v.replace(/\([^)]*\)/g, " ").split(";")[0].split("+").reduce((n, part) => n + textTokens(part), 0);
  if (v && typeof v === "object" && !Array.isArray(v)) return Object.values(v).reduce((n, x) => n + (x && typeof x === "object" ? 0 : tokenCount({tokens: x})), 0);
  return 0;
}
/** A card's tokens as its pane shows them: a per-agent object as "builder 347951 + refuter 212297", anything else as stored. */
export const tokensText = c => { const v = c && c.tokens; return v && typeof v === "object" ? Object.entries(v).filter(([, n]) => typeof n !== "object").map(([k, n]) => `${k} ${n}`).join(" + ") : v; };
/** Total tokens over a list of cards. */
export const sumTokens = cards => listOf(cards).reduce((n, c) => n + tokenCount(c), 0);
// A card counts once, on the day of its last update, so the days add up to the cards' own total. Counting whole sessions
// instead would put a week-long session's full cost on each of its days.
/** The tokens of the cards last updated on the local day date (yyyy-MM-dd), and how many cards that is. */
export function dayTokens(cards, date){
  const a = new Date(date + "T00:00:00"), b = new Date(a); b.setDate(b.getDate() + 1);
  const on = listOf(cards).filter(c => { const t = Date.parse(c.updated); return t >= a.getTime() && t < b.getTime() && tokenCount(c) > 0; });
  return {n: sumTokens(on), cards: on.length};
}
/** A token count short for the bar: 950, 41.2k, 1.35M. */
export const fmtTokens = n => n >= 999950 ? `${+(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `${+(n / 1e3).toFixed(1)}k` : n >= 1e3 ? `${+(n / 1e3).toFixed(2)}k` : String(n);
