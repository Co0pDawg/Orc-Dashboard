import {test} from "node:test";
import assert from "node:assert/strict";
import {momentOf} from "../js/moments.js";
import {timelineHtml} from "../js/render/timeline.js";
import {sleekLog} from "../js/render/sleek.js";
import {leetLog} from "../js/render/leet.js";
import {state} from "../js/state.js";
import {EVENT_KINDS} from "../local/ops.js";

const at = "2026-11-15T10:00:00-05:00", label = (text, more) => momentOf({at, text, ...more})?.label ?? null;

test("a line is named from its words: the first role that did something, else what happened", () => {
  for (const [text, want] of [
    ["Plan: one builder, then a refuter, then a draft PR opened", "Plan"],
    ["builder dispatched on #12", "Builder started"], ["p1: builder done, refuter dispatched", "Builder done"],
    ["builder rework 1 done: 20 tests pass", "Builder done"], ["builder resumed (rework 1)", "Builder started"], ["builder BLOCKED by a denied read", "Builder blocked"],
    ["refuter (Mid tier) dispatched on #12", "Refuter started"], ["refuter REWORK: 3 must-fixes; builder resumed", "Refuter found 3"],
    ["refuter REWORK: one test-only must-fix", "Refuter found 1"], ["refuter round 2: 2 small must-fixes", "Refuter found 2"], ["refuter REWORK on the spec", "Refuter rework"],
    ["refuter ACCEPT: 0 must-fixes", "Refuter passed"], ["refuter ACCEPT, no small must-fixes", "Refuter passed"],
    ["review panel dispatched", "Review started"], ["Review panel done: needs changes, 4 issue", "Review rework"], ["Review panel done. No code bug found", "Review done"],
    ["second reviewer (tool) REWORK: 6 must-fix", "Review found 6"],
    ["orchestrator accepted after 2 refuter rounds", "Orchestrator accepted"], ["Sam approved the plan; builder dispatched", "Decision"],
    ["committed 1234567, pushed", "Committed"], ["Draft PR #4 opened", "Pull request"], ["1.0.7 published to the store", "Published"], ["full suite: 90 pass", "Tests"],
    ["refuter (Mid; builder used many tokens) dispatched", "Refuter started"], ["builder stopped mid-task (part one done, it says)", null], ["builder reported interim", null],
    ["second reviewer did not run: usage limit. Session done", null], ["builder starts on the plug-in; refuter ACCEPT", "Refuter passed"],
    ["refuter round 2: 3 must-fixes resolved, one small guard left", null], ["refuter: test gap only; fixed inline and accepted", null], ["Reviewer and refuter accepted (8 of 8)", "Refuter passed"],
    ["refuter: ACCEPT 16, REWORK 3 (tests); builders resumed", "Refuter rework"], ["refuter ACCEPT on REWORK 1", "Refuter passed"], ["refuter ACCEPT, rework fixes verified", "Refuter passed"],
    ["review panel on the fix: 0 issue; fix round dispatched", null], ["the kitchen and research layouts done", null], ["the item research done: 30 rules", "Research done"],
    ["refuter done: no code must-fix", "Refuter done"], ["refuter REWORK on the spec; builder resumed for 3 must-fixes", "Refuter rework"], ["refuter ACCEPT, no rework needed", "Refuter passed"], ["builder will be dispatched", null],
    ["refuter waits: builder done, tests next", "Builder done"],     ["Audit confirmed: the copies differ", null], ["Builder asked which port to use", null], ["builder rework pushed", "Builder done"], ["builder not done yet", null], ["nothing committed", null],
    ["PR cannot be merged", null], ["PR to be opened later", null], ["PR not ready; PR #3 opened", "Pull request"], ["debugger dispatched", "Debugger started"], ["researcher done: 3 facts", "Research done"],
    ["builder waits for its test run", null], ["Cause found: the list is copied on every read", null], ["PR not opened yet", null], ["not committed", null], ["", null],
  ]) assert.equal(label(text), want, text);
  assert.equal(momentOf(null), null);
  assert.equal(momentOf({text: 5}), null);
});

test("kind wins over the words, except that a build or review says who did it when it can", () => {
  assert.deepEqual(momentOf({at, text: "refuter dispatched later", kind: "decision"}), {label: "Decision", tone: ""});
  assert.equal(label("Refuter on slice 1: REWORK, one must-fix", {kind: "review"}), "Refuter found 1");
  assert.equal(label("Slice 1 runs", {kind: "build"}), "Build");
  assert.equal(label("builder done", {kind: "build"}), "Builder done");
  assert.equal(momentOf({at, text: "builder rework 2 under way"}).tone, "run");
  assert.equal(label("Rows vanished", {kind: "correction"}), "Found bug");
  for (const kind of ["other", "toString", 7]) assert.equal(label("builder done", {kind}), "Builder done");
});

test("a sprint's catch is a found bug even without a kind, matched on time and title", () => {
  const catches = [{at, title: "Wrong order", caughtBy: "The history test", fix: "Sort by number"}];
  assert.equal(momentOf({at, text: "Wrong order"}, catches).found.caughtBy, "The history test");
  assert.equal(momentOf({at: "2026-11-15T10:01:00-05:00", text: "Wrong order"}, catches), null);
});

const events = [{at, text: "builder dispatched <b>", card: "c1"}, {at, text: "just a remark"}, {text: "refuter ACCEPT", card: "c2"}];
const cards = [{_id: "c1", task: "12"}, {_id: "c2", task: "P-2"}], sess = {id: "s1", events};

test("timeline: escaped rows in the skin's order, a card id only when there are several, notes counted and hidden", () => {
  try {
    for (const leet of [false, true]){
      const html = timelineHtml(sess, cards, leet), tags = h => [...h.matchAll(/lt-tag">([^<]*)/g)].map(m => m[1]);
      assert.deepEqual(tags(html), leet ? ["Builder started", "Refuter passed"] : ["Refuter passed", "Builder started"]);
      assert.ok(html.includes("dispatched &lt;b&gt;") && html.includes('lt-card">#12<') && html.includes("no time") && !html.includes("just a remark"));
      assert.match(html, /data-subs="s1\|notes" aria-expanded="false">[^<]*1 note[^s]/);
      assert.ok(!timelineHtml(sess, cards.slice(0, 1), leet).includes("lt-card"));
      state.subOpen.set("s1|notes", true);
      assert.deepEqual(tags(timelineHtml(sess, cards, leet)).sort(), ["Builder started", "Note", "Refuter passed"]);
      state.subOpen.clear();
      assert.match(timelineHtml({id: "s1", events: []}, [], leet), /othing logged yet/);
      const only = timelineHtml({id: "s1", events: [events[1]]}, [], leet);
      assert.ok(only.includes("1 note") && !only.includes("othing logged"), "only notes: the button says so");
    }
  } finally { state.subOpen.clear(); }
});

test("a found bug says what caught it and the fix, escaped; tone, card id and the pressed button show", () => {
  const catches = [{at, title: "Rows <lost>", caughtBy: "<the test>", fix: "Save & reload"}], ev = [{at, text: "Rows <lost>", card: "c1"}, {at, text: "builder done", card: "c1"}];
  for (const leet of [false, true]){
    const html = timelineHtml({id: "s1", events: ev, sprint: {catches}}, [{_id: "c1", task: "<9>"}, {_id: "c2"}], leet);
    for (const t of ['lt-row lt-bad">', "Found bug", "<small>Caught by: &lt;the test&gt;</small><small>Fix: Save &amp; reload</small>", '"lt-card">&lt;9&gt;<', 'lt-row lt-good">', `<ol class="lt${leet ? " feed" : ""}">`]) assert.ok(html.includes(t), t);
  }
  state.timeline = true;
  try { assert.match(sleekLog([], false, "s1", []), /data-logview="log:s1" aria-pressed="true"/); } finally { state.timeline = false; }
});

test("every kind the CLI takes has its own badge", () => {
  assert.deepEqual(EVENT_KINDS.map(kind => label("words", {kind})), ["Requirement", "Decision", "Build", "Review", "Found bug", "Milestone"]);
});

test("both logs carry the view button, and a given body replaces only the list", () => {
  for (const log of [body => sleekLog(events, false, "s1", cards, body), body => leetLog(events, null, false, "s1", cards, body)]){
    assert.match(log(), /data-logview="log:s1" aria-pressed="false"/);
    assert.ok(log().includes("just a remark"));
    const swapped = log("<ol>X</ol>");
    assert.ok(swapped.endsWith("<ol>X</ol>") && swapped.includes("data-logview") && !swapped.includes("just a remark"));
  }
});
