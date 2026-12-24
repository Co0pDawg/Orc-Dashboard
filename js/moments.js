// Names each line of a session's log for the Timeline view ("Builder done", "Refuter found 3"). Pure: no DOM, no storage.
// A line that says nothing this file knows is a note, never a guess: a wrong badge is worse than none.
import {listOf} from "./model.js";

const KIND = {requirement: ["Requirement", ""], decision: ["Decision", ""], build: ["Build", ""], review: ["Review", ""], correction: ["Found bug", "bad"], milestone: ["Milestone", "good"]};
const ROLES = [["Builder", /\bbuilders?\b/i], ["Refuter", /\brefuters?\b/i], ["Review", /\b(?:review panel|pre-PR review|second review(?:er)?)\b/i],
  ["Debugger", /\bdebuggers?\b/i], ["Research", /\bresearchers?\b|\bresearch(?= (?:dispatched|started|done|finished)\b)/i], ["Orchestrator", /\borchestrator\b/i]];
const MUST = String.raw`must-fix(?:es)?\b(?! (?:resolved|closed|fixed|done)\b)`;
const START = [/\b(?:dispatched|launched|resumed|started)\b/gi, "started", "run"], DONE = [/\b(?:done|finished)\b|\brework (?:pushed|committed)\b/gi, "done", "good"];
// "accepted" is a reviewer's verdict only right after its name: "fixed inline and accepted" is the orchestrator's.
// What starts after a semicolon is the next step ("0 issues; fix round dispatched"), not the review.
const REVIEW = [[/(?<!;.*)\b(?:dispatched|launched|resumed|started)\b/gi, "started", "run"], [new RegExp(String.raw`\brework\b|\bneeds changes\b|(?<!\b(?:0|no) (?:[\w-]+ )?)\b${MUST}`, "gi"), "rework", "bad"], [/\baccept\b|^\S+(?: [\w-]+){0,2} accepted\b/gi, "passed", "good"], [DONE[0], "done", ""]];
const WORK = [START, [/\bblocked\b|\bfailed (?:at|to)\b/gi, "blocked", "bad"], [/\brework\b(?! (?:\d+ )?(?:done|finished|pushed|committed))/gi, "rework", "run"], DONE];
const VERBS = {Builder: WORK, Debugger: WORK, Research: WORK, Refuter: REVIEW, Review: REVIEW, Orchestrator: [[/\baccepted\b/gi, "accepted", "good"]]};
const OTHER = [[/^(?!(?:Builder|Refuter|Reviewer|Researcher|Debugger|Orchestrator) )[A-Z][a-z]+ (?:asked|approved|chose)\b/g, "Decision", ""],
  [/\b(?:PRs?|pull requests?)\b[^.;:]{0,80}?\b(?:open(?:ed)?|merged|ready)\b/gi, "Pull request", "good"],
  [/^(?:\S+ ){0,4}?published\b/gi, "Published", "good"], [/\bcommitted\b|^commit [0-9a-f]{7,}\b/gi, "Committed", "good"], [/\bfull suite\b/gi, "Tests", ""]];
const COUNT = new RegExp(String.raw`\b(\d+|one|two|three) (?:[\w-]+ ){0,2}${MUST}`, "i"), WORDS = {one: 1, two: 2, three: 3};
/** Where re first matches text without a "not" (or the like) right before the match's last word; -1 when nowhere. */
function find(text, re){
  for (const m of text.matchAll(re)) if (!/(?:\b(?:no|not|zero|nothing|never|to be|will be|cannot be)|n't)(?: yet)? $/i.test(text.slice(0, m.index + m[0].search(/\S+$/)))) return m.index;
  return -1;
}
const hits = (text, verbs) => verbs.map(([re, word, tone]) => ({i: find(text, re), word, tone})).filter(x => x.i >= 0).sort((a, b) => a.i - b.i);
// A role counts only with a verb in its own sentence and before the next role; an aside in brackets names nobody. A rework
// that gives its must-fix count shows the count.
function roleMoments(text){
  const plain = text.replace(/\([^()]*\)/g, s => " ".repeat(s.length));
  const at = ROLES.map(([role, re]) => ({role, i: plain.search(re)})).filter(x => x.i >= 0).sort((a, b) => a.i - b.i);
  return at.flatMap(({role, i}, k) => {
    const end = plain.slice(i, at[k + 1]?.i).split(/\.(?=\s|$)/)[0].length, found = hits(plain.slice(i, i + end), VERBS[role]);
    // "Review panel done: needs changes" is a rework: the verdict says more than "done".
    // So is a split one ("ACCEPT 16, REWORK 3"), but not "ACCEPT on rework 1".
    const review = VERBS[role] === REVIEW, split = review && found[0]?.word === "passed" && /(?<!\b(?:on|after|the|of) )\bREWORK\b/.test(plain.slice(i, i + end));
    const hit = split ? found.find(x => x.word === "rework") : review && found[0]?.word === "done" && found.find(x => x.word !== "done" && x.word !== "started") || found[0];
    if (!hit) return [];
    const n = hit.word === "rework" && review && COUNT.exec(text.slice(i, i + end)), count = n ? WORDS[n[1].toLowerCase()] ?? Number(n[1]) : 0;
    return [{i, label: `${role} ${count ? "found " + count : hit.word}`, tone: hit.tone}];
  });
}
function byWords(text){
  if (/^plan\b/i.test(text)) return {label: "Plan", tone: ""};
  const all = roleMoments(text).concat(hits(text, OTHER).map(({i, word, tone}) => ({i, label: word, tone})));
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
