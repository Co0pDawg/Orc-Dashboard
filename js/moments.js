// Names each line of a session's log for the Timeline view ("Builder done", "Refuter found 3"). Pure: no DOM, no storage.
// A line that says nothing this file knows is a note, never a guess: a wrong badge is worse than none.
import {listOf} from "./model.js";

const KIND = {requirement: ["Requirement", ""], decision: ["Decision", ""], build: ["Build", ""], review: ["Review", ""], correction: ["Found bug", "bad"], milestone: ["Milestone", "good"]};
const ROLES = [["Builder", /\bbuilders?\b/i], ["Refuter", /\brefuters?\b/i], ["Review", /\b(?:review panel|pre-PR review|second review(?:er)?)\b/i],
  ["Debugger", /\bdebuggers?\b/i], ["Research", /\bresearch(?:er)?\b/i], ["Orchestrator", /\borchestrator\b/i]];
const START = [/\b(?:dispatched|launched|resumed|started)\b/i, "started", "run"], DONE = [/\b(?:done|finished|reported)\b/i, "done", "good"];
const REVIEW = [START, [/\brework\b|\bneeds changes\b|(?<!\b(?:0|no) (?:[\w-]+ )?)\bmust-fix(?:es)?\b/i, "rework", "bad"], [/\baccept(?:ed)?\b/i, "passed", "good"], [/\b(?:done|finished)\b/i, "done", ""]];
const WORK = [START, [/\bblocked\b|\bfailed (?:at|to)\b/i, "blocked", "bad"], [/\brework\b(?! (?:\d+ )?(?:done|finished))/i, "rework", "bad"], DONE];
const VERBS = {Builder: WORK, Debugger: WORK, Research: WORK, Refuter: REVIEW, Review: REVIEW, Orchestrator: [[/\baccepted\b/i, "accepted", "good"]]};
const OTHER = [[/^[A-Z][a-z]+ (?:asked|approved|chose|confirmed)\b/, "Decision", ""],
  [/\b(?:PRs?|pull requests?)\b[^.;:]*(?<!\bnot |\bto be )\b(?:open(?:ed)?|merged|ready)\b/i, "Pull request", "good"],
  [/^(?:\S+ ){0,4}?(?<!\bnot )published\b/i, "Published", "good"], [/(?<!\bnot )\bcommitted\b|^commit [0-9a-f]{7,}\b/i, "Committed", "good"], [/\bfull suite\b/i, "Tests", ""]];
const COUNT = /\b(\d+|one|two|three) (?:[\w-]+ ){0,2}must-fix(?:es)?\b/i, WORDS = {one: 1, two: 2, three: 3};
// A role counts only with a verb before the next role; a rework that gives its must-fix count shows the count.
function roleMoments(text){
  const at = ROLES.map(([role, re]) => ({role, i: text.search(re)})).filter(x => x.i >= 0).sort((a, b) => a.i - b.i);
  return at.flatMap(({role, i}, k) => {
    const part = text.slice(i, at[k + 1]?.i), hits = VERBS[role].map(([re, word, tone]) => ({i: part.search(re), word, tone})).filter(x => x.i >= 0).sort((a, b) => a.i - b.i);
    // "Review panel done: needs changes" is a rework: the verdict says more than "done".
    const hit = hits[0]?.word === "done" && VERBS[role] === REVIEW && hits.find(x => x.word !== "done" && x.word !== "started") || hits[0];
    if (!hit) return [];
    const n = hit.word === "rework" && VERBS[role] === REVIEW && COUNT.exec(part), found = n ? WORDS[n[1].toLowerCase()] ?? Number(n[1]) : 0;
    return [{i, label: `${role} ${found ? "found " + found : hit.word}`, tone: hit.tone}];
  });
}
function byWords(text){
  if (/^plan\b/i.test(text)) return {label: "Plan", tone: ""};
  const all = roleMoments(text).concat(OTHER.map(([re, label, tone]) => ({i: text.search(re), label, tone})).filter(x => x.i >= 0));
  const first = all.sort((a, b) => a.i - b.i)[0];
  return first ? {label: first.label, tone: first.tone} : null;
}
/** An event as {label, tone: "good"|"bad"|"run"|"", found?}: from its `kind`, the sprint's catches, else its words; null is a note. */
export function momentOf(e, catches = []){
  const text = String(e?.text ?? "").trim();
  const found = listOf(catches).find(c => c.at === e?.at && c.title === text);
  const kind = found ? "correction" : e?.kind;
  if (!Object.hasOwn(KIND, String(kind))) return byWords(text);
  const words = kind === "build" || kind === "review" ? byWords(text) : null;
  return words || {label: KIND[kind][0], tone: KIND[kind][1], ...(found ? {found} : {})};
}
