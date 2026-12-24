import {test} from "node:test";
import assert from "node:assert/strict";
import {momentOf} from "../js/moments.js";
import {timelineHtml} from "../js/render/timeline.js";
import {sleekLog} from "../js/render/sleek.js";
import {leetLog} from "../js/render/leet.js";
import {state} from "../js/state.js";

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
    ["builder waits for its test run", null], ["Cause found: the list is copied on every read", null], ["PR not opened yet", null], ["not committed", null], ["", null],
  ]) assert.equal(label(text), want, text);
  assert.equal(momentOf(null), null);
  assert.equal(momentOf({text: 5}), null);
});

test("kind wins over the words, except that a build or review says who did it when it can", () => {
  assert.deepEqual(momentOf({at, text: "refuter dispatched later", kind: "decision"}), {label: "Decision", tone: ""});
  assert.equal(label("Refuter on slice 1: REWORK, one must-fix", {kind: "review"}), "Refuter found 1");
  assert.equal(label("Slice 1 runs", {kind: "build"}), "Build");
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
      const html = timelineHtml(sess, cards, leet), tags = h => [...h.matchAll(/tl-tag">([^<]*)/g)].map(m => m[1]);
      assert.deepEqual(tags(html), leet ? ["Builder started", "Refuter passed"] : ["Refuter passed", "Builder started"]);
      assert.ok(html.includes("dispatched &lt;b&gt;") && html.includes('tl-card">#12<') && html.includes("no time") && !html.includes("just a remark"));
      assert.match(html, /data-subs="s1\|notes" aria-expanded="false">[^<]*1 note[^s]/);
      assert.ok(!timelineHtml(sess, cards.slice(0, 1), leet).includes("tl-card"));
      state.subOpen.set("s1|notes", true);
      assert.deepEqual(tags(timelineHtml(sess, cards, leet)).sort(), ["Builder started", "Note", "Refuter passed"]);
      state.subOpen.clear();
      assert.match(timelineHtml({id: "s1", events: []}, [], leet), /othing logged yet/);
      const only = timelineHtml({id: "s1", events: [events[1]]}, [], leet);
      assert.ok(only.includes("1 note") && !only.includes("othing logged"), "only notes: the button says so");
    }
  } finally { state.subOpen.clear(); }
});

test("both logs carry the view button, and a given body replaces only the list", () => {
  for (const log of [body => sleekLog(events, false, "s1", cards, body), body => leetLog(events, null, false, "s1", cards, body)]){
    assert.match(log(), /data-logview="log:s1" aria-pressed="false"/);
    assert.ok(log().includes("just a remark"));
    const swapped = log("<ol>X</ol>");
    assert.ok(swapped.endsWith("<ol>X</ol>") && swapped.includes("data-logview") && !swapped.includes("just a remark"));
  }
});
