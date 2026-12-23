import {test} from "node:test";
import assert from "node:assert/strict";
import {cardState, stagesOf, stageSince, isDone, subsOf, lastAt, liveIds, visibleSessions, progress, prFinal, mergeOrder, prunedShown, tokenCount, tokensText, sumTokens, dayTokens, fmtTokens} from "../js/model.js";
import {ago, esc, ticketUrl} from "../js/util.js";

const stages = (...s) => ({stages: s.map(state => ({label: state, state}))});
const minsAgo = m => new Date(Date.now() - m * 60000).toISOString();

test("cardState: rework beats active beats done; skipped counts as done; else pending", () => {
  assert.equal(cardState(stages("done", "active", "rework")), "rework");
  assert.equal(cardState(stages("done", "active", "pending")), "active");
  assert.equal(cardState(stages("done", "skipped")), "done");
  assert.equal(cardState(stages("done", "pending")), "pending");
  assert.equal(cardState({}), "pending");
});

test("cardState: a pending PR stage does not hold Done; an active one or other pending stages still do", () => {
  const card = (...s) => ({stages: s.map(([label, state]) => ({label, state}))});
  assert.equal(cardState(card(["Build", "done"], ["Refute", "done"], ["PR", "pending"])), "done");
  assert.equal(cardState(card(["Build", "done"], ["Commit", "pending"], ["PR", "pending"])), "pending");
  assert.equal(cardState(card(["Build", "done"], ["PR", "active"])), "active");
  assert.deepEqual(progress([card(["Build", "done"], ["PR", "pending"])]), {all: 2, done: 2, tickets: 1, ticketsDone: 1});
});

test("stageSince: rework stage first, its started over the card's updated", () => {
  const c = {updated: "2026-10-19T10:00:00Z", stages: [
    {state: "active", started: "2026-10-19T09:00:00Z"},
    {state: "rework", started: "2026-10-19T08:00:00Z"}]};
  assert.equal(stageSince(c), "2026-10-19T08:00:00Z");
  assert.equal(stageSince({updated: "U", stages: [{state: "active"}]}), "U");
  assert.equal(stageSince({updated: "U", stages: [{state: "done"}]}), null);
});

test("isDone: completed field, or status Done/complete/finished in any case", () => {
  assert.equal(isDone({data: {completed: "2026-10-19T10:00:00Z"}}), true);
  for (const status of ["Done", "COMPLETE", "completed", "Finished"]) assert.equal(isDone({data: {status}}), true, status);
  assert.equal(isDone({data: {status: "building"}}), false);
  assert.equal(isDone({data: {status: "not done"}}), false);
  assert.equal(isDone({data: {}}), false);
});

test("subsOf: own subs plus the card's progress from this dispatch to the next one for the card, sorted", () => {
  const events = [
    {at: "2026-10-19T10:00:00Z", text: "builder dispatched", card: "c1", sub: [{at: "2026-10-19T10:30:00Z", text: "own check-in"}]},
    {at: "2026-10-19T10:10:00Z", text: "other card", card: "c2"},
    {at: "2026-10-19T11:00:00Z", text: "refuter dispatched", card: "c1"}];
  const cards = [{_id: "c1", progress: [
    {at: "2026-10-19T09:59:00Z", text: "before"},
    {at: "2026-10-19T10:20:00Z", text: "build green"},
    {at: "2026-10-19T10:05:00Z", text: "spec read"},
    {at: "2026-10-19T11:00:00Z", text: "refuter start"}]}];
  assert.deepEqual(subsOf(events, 0, cards).map(x => x.text), ["spec read", "build green", "own check-in"]);
  assert.deepEqual(subsOf(events, 2, cards).map(x => x.text), ["refuter start"]);
  assert.deepEqual(subsOf(events, 1, cards), []);
});

test("lastAt: counts sub-events and card progress, ignores bad dates", () => {
  const events = [{at: "2026-10-19T10:00:00Z", sub: [{at: "2026-10-19T12:00:00Z"}, {at: "garbage"}]}, {at: "nope"}];
  assert.equal(lastAt(events), "2026-10-19T12:00:00Z");
  assert.equal(lastAt(events, [{progress: [{at: "2026-10-19T13:00:00Z"}, {at: "bad"}]}]), "2026-10-19T13:00:00Z");
  assert.equal(lastAt([{at: "bad"}]), null);
});

test("liveIds: drops hidden finished sessions; falls back to the newest unfinished", () => {
  const sessions = [{id: "new", data: {}}, {id: "old", data: {}}, {id: "fin", data: {status: "Done"}}];
  assert.deepEqual(liveIds(["fin", "old"], visibleSessions(sessions, false)), ["old"]);
  assert.deepEqual(liveIds(["fin"], visibleSessions(sessions, false)), ["new"]);
  assert.deepEqual(liveIds(["fin"], visibleSessions(sessions, true)), ["fin"]);
  assert.deepEqual(liveIds([], []), []);
});

test("visibleSessions: unfinished first, finished after only when shown", () => {
  const sessions = [{id: "fin", data: {completed: "x"}}, {id: "a", data: {}}];
  assert.deepEqual(visibleSessions(sessions, true).map(s => s.id), ["a", "fin"]);
  assert.deepEqual(visibleSessions(sessions, false).map(s => s.id), ["a"]);
});

test("ago: minutes, hours and days", () => {
  assert.equal(ago(minsAgo(59)), "59m");
  assert.equal(ago(minsAgo(61)), "1h 1m");
  assert.equal(ago(minsAgo(25 * 60)), "1d 1h");
  assert.equal(ago(minsAgo(-5)), "0m");
});

test("esc: escapes the five HTML characters and nullish input", () => {
  assert.equal(esc(`<a href="x">Tom & Jerry's</a>`), "&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;");
  assert.equal(esc(null), "");
  assert.equal(esc(undefined), "");
  assert.equal(esc(0), "0");
});

test("ticketUrl: the session's org/project when given, no link when missing or malformed", () => {
  assert.equal(ticketUrl(17983, {}), "");
  assert.equal(ticketUrl("18001", {ado: "contoso/Contoso Payments"}), "https://dev.azure.com/contoso/Contoso%20Payments/_workitems/edit/18001");
  assert.equal(ticketUrl(1, {ado: "no-slash"}), "");
  assert.equal(ticketUrl(1, {ado: "a/b/c"}), "");
  assert.equal(ticketUrl(`1" onmouseover="x`, {ado: "contoso/AcmeApp"}), "https://dev.azure.com/contoso/AcmeApp/_workitems/edit/1%22%20onmouseover%3D%22x");
});

test("stagesOf: reads the array contract and the object shape writers have used", () => {
  const arr = [{label: "Build", state: "done"}, null, {label: "Refute", state: "active"}];
  assert.deepEqual(stagesOf({stages: arr}).map(s => s.label), ["Build", "Refute"]);
  assert.deepEqual(stagesOf({stages: {build: "done", refute: "active", commit: "pending"}}),
    [{label: "Build", state: "done"}, {label: "Refute", state: "active"}, {label: "Commit", state: "pending"}]);
  assert.deepEqual(stagesOf({stages: {build: {state: "active", started: "2026-10-20T12:05:00-04:00"}}}),
    [{label: "Build", state: "active", started: "2026-10-20T12:05:00-04:00"}]);
  assert.deepEqual(stagesOf({}), []);
  const card = {stages: {build: "done", refute: "active", review: "pending", commit: "pending"}};
  assert.equal(cardState(card), "active");
  assert.deepEqual(progress([card]), {all: 4, done: 1, tickets: 1, ticketsDone: 0});
});

test("isDone with the pr setting: a finished session waits for a final PR status", () => {
  const sess = (data) => ({id: "s", data});
  const done = {completed: "2026-10-20T12:00:00-04:00"};
  assert.equal(isDone(sess({...done, pr: {id: 6240, status: "active"}})), true, "default mode ignores the PR");
  assert.equal(isDone(sess({...done, pr: {id: 6240, status: "draft"}}), "pr"), false);
  assert.equal(isDone(sess({...done, pr: {id: 6240, status: "active"}}), "pr"), false);
  assert.equal(isDone(sess({...done, pr: {id: 6240, status: "completed"}}), "pr"), true);
  assert.equal(isDone(sess({...done, pr: {id: 6240, status: "Abandoned"}}), "pr"), true);
  assert.equal(isDone(sess({...done}), "pr"), true, "no recorded PR finishes as before");
  assert.equal(isDone(sess({status: "Building", pr: {id: 1, status: "completed"}}), "pr"), false, "the orchestrator still owns finishing");
  assert.equal(prFinal("merged"), true);
  const list = [sess({...done, pr: {id: 1, status: "active"}})];
  assert.equal(visibleSessions(list, false, "pr").length, 1, "an awaiting session stays on the chips");
  assert.equal(visibleSessions(list, false, "orchestrator").length, 0);
});

test("mergeOrder: ids a reorder did not see go back after the id they followed", () => {
  // c1 (hidden, done) followed the log; c3 (hidden) followed c2. c2 is dragged to the front.
  assert.deepEqual(mergeOrder(["log", "c1", "c2", "c3", "c4"], ["c2", "log", "c4"]), ["c2", "c3", "log", "c1", "c4"]);
  // A hidden id first in the old order stays first; nothing hidden leaves the new order as it is.
  assert.deepEqual(mergeOrder(["c1", "log", "c2"], ["c2", "log"]), ["c1", "c2", "log"]);
  assert.deepEqual(mergeOrder(["log", "c1", "c2"], ["c2", "c1", "log"]), ["c2", "c1", "log"]);
  // Two hidden ids in a row keep their order behind the visible id before them.
  assert.deepEqual(mergeOrder(["log", "c1", "c2", "c3"], ["c3", "log"]), ["c3", "log", "c1", "c2"]);
});

import {untilText} from "../js/util.js";
test("untilText counts down to a scheduled start and says starting now once it passes", () => {
  const now = new Date("2026-10-22T14:00:00").getTime();
  assert.match(untilText("2026-10-22T15:28:00", now), /^starts .+ · in 1h 28m$/);
  assert.match(untilText("2026-10-22T14:05:00", now), /· in 5m$/);
  assert.match(untilText("2026-10-22T13:00:00", now), /^starting now/);
  assert.equal(untilText("nope", now), "");
});

test("prunedShown: drops ids no session has, but an empty snapshot keeps the saved selection", () => {
  assert.deepEqual(prunedShown(["a", "gone"], [{id: "a"}, {id: "b"}]), ["a"]);
  assert.deepEqual(prunedShown(["a", "b"], []), ["a", "b"]);
});

test("ticketUrl: links beats github beats ado; a malformed github falls through", () => {
  assert.equal(ticketUrl(19, {links: {ticket: "https://x.test/{id}"}, github: "octo/widgets", ado: "contoso/Other"}), "https://x.test/19");
  assert.equal(ticketUrl("41", {github: "Co0pDawg/Orc-istration"}), "https://github.com/Co0pDawg/Orc-istration/issues/41");
  assert.equal(ticketUrl(19, {github: "octo/widgets"}), "https://github.com/octo/widgets/issues/19");
  assert.equal(ticketUrl("19", {github: " octo/widgets ", ado: "contoso/Other"}), "https://github.com/octo/widgets/issues/19");
  assert.equal(ticketUrl("20", {github: "octo/widgets"}, "task"), "https://github.com/octo/widgets/issues/20");
  assert.equal(ticketUrl(`1" x`, {github: "octo/widgets"}), "https://github.com/octo/widgets/issues/1%22%20x");
  for (const bad of ["octo", "a/b/c", "octo/wid gets", "https://evil.example/a", 7, null]) {
    assert.equal(ticketUrl(1, {github: bad, ado: "contoso/Other"}), "https://dev.azure.com/contoso/Other/_workitems/edit/1", String(bad));
    assert.equal(ticketUrl(1, {github: bad}), "", String(bad));
  }
  assert.equal(ticketUrl(1, {}), "");
  assert.equal(ticketUrl(1, ""), "");
});

test("cards and headers link tickets through the session's GitHub repo", async () => {
  const {sleekCard, sleekHead} = await import("../js/render/sleek.js"), {leetCard, leetHead} = await import("../js/render/leet.js");
  const s = {github: "octo/widgets", ticket: "19", title: "t"}, c = {_id: "c1", ticket: "19", task: "20", kind: "Issue", title: "t", stages: []};
  for (const html of [sleekCard(c, s, false), leetCard(c, s, false)]) {
    assert.match(html, /github\.com\/octo\/widgets\/issues\/19"/);
    assert.match(html, /github\.com\/octo\/widgets\/issues\/20"/);
    assert.doesNotMatch(html, /dev\.azure\.com/);
  }
  const real = {id: "2026-11-24-orc-istration-phase1-build", data: {github: "Co0pDawg/Orc-istration", ticket: "41", title: "Phase 1"}};
  for (const html of [sleekHead(real, []), leetHead(real, [])]) {
    assert.match(html, /https:\/\/github\.com\/Co0pDawg\/Orc-istration\/issues\/41"/);
  }
});

test("tokenCount: numbers and text forms parse, anything else is 0", () => {
  assert.equal(tokenCount({tokens: 41000}), 41000);
  assert.equal(tokenCount({tokens: "41,000"}), 41000);
  assert.equal(tokenCount({tokens: "41k"}), 41000);
  assert.equal(tokenCount({tokens: "1.2M tokens"}), 1200000);
  for (const t of [undefined, null, "", "abc", -5, NaN, "12 files"]) assert.equal(tokenCount({tokens: t}), 0);
  assert.equal(tokenCount(null), 0);
});

test("tokenCount: a count per agent and written-out sums add up; brackets and remarks do not", () => {
  assert.equal(tokenCount({tokens: {builder: 347951, refuter: 212297}}), 560248);
  assert.equal(tokenCount({tokens: {builder: "41k", refuter: null, nested: {a: 5000}}}), 41000);
  assert.equal(tokenCount({tokens: "builder 305735 + refuter 174644 + refuter(Mid) 162165"}), 642544);
  assert.equal(tokenCount({tokens: "324k (105.6k first, 90.8k builder, 128k refuter)"}), 324000);
  assert.equal(tokenCount({tokens: "1,322,540 subagent tokens (panel 936,457) + 133,970 second review; 5000 unmeasured"}), 1456510);
  for (const t of ["see 2026-12-05", "unmeasured", [5000], {}, true]) assert.equal(tokenCount({tokens: t}), 0);
});

test("a card's pane shows a count per agent as words, in both skins", async () => {
  const {sleekCard} = await import("../js/render/sleek.js"), {leetCard} = await import("../js/render/leet.js");
  const c = {_id: "c1", title: "t", ...stages("done"), tokens: {builder: 347951, "<b>x": 5}};
  assert.equal(tokensText({tokens: 41000}), 41000);
  for (const html of [sleekCard(c, {}, false), leetCard(c, {}, false)]){
    assert.match(html, /builder 347951 \+ &lt;b&gt;x 5/);
    assert.doesNotMatch(html, /object Object/);
  }
});

test("a session's header shows its token total, and nothing when no card has one", async () => {
  const {sleekHead} = await import("../js/render/sleek.js"), {leetHead} = await import("../js/render/leet.js");
  const sess = {id: "s", data: {title: "t"}};
  for (const head of [sleekHead, leetHead]){
    assert.match(head(sess, [{tokens: 1000}, {tokens: {builder: 2000}}]), /tokens <b>3k<\/b>/i);
    assert.doesNotMatch(head(sess, [{tokens: 0}, {}]), /tokens/i);
  }
});

test("sumTokens: adds the cards' tokens, text forms included; a malformed list is 0", () => {
  assert.equal(sumTokens([{tokens: 1000}, {tokens: "2k"}, {}]), 3000);
  assert.equal(sumTokens([]), 0);
  assert.equal(sumTokens(null), 0);
});

test("dayTokens: each card counts once, on the local day of its last update", () => {
  const at = (d, h) => new Date(2026, 11, d, h, 30).toISOString();
  const cards = [{updated: at(22, 0), tokens: 1000}, {updated: at(22, 23), tokens: {builder: 2000}}, {updated: at(23, 0), tokens: 400},
    {updated: at(22, 9)}, {tokens: 9000}, {updated: "soon", tokens: 9000}, null];
  assert.deepEqual(dayTokens(cards, "2026-12-22"), {n: 3000, cards: 2});
  assert.deepEqual(dayTokens(cards, "2026-12-23"), {n: 400, cards: 1});
  assert.deepEqual(dayTokens(cards, "2026-12-24"), {n: 0, cards: 0});
  assert.deepEqual(dayTokens(null, "2026-12-22"), {n: 0, cards: 0});
});

test("fmtTokens: short form for the bar", () => {
  assert.deepEqual([950, 1500, 41234, 999949, 999950, 1350000].map(fmtTokens), ["950", "1.5k", "41.2k", "999.9k", "1M", "1.35M"]);
});
