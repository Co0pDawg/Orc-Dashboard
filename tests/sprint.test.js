import {test} from "node:test";
import assert from "node:assert/strict";
import {sprintOf, sprintClock} from "../js/model.js";
import {sprintHtml, sprintClockText} from "../js/render/sprint.js";
import {sleekHead} from "../js/render/sleek.js";
import {leetHead} from "../js/render/leet.js";
import {state} from "../js/state.js";

const start = "2026-11-15T10:00:00-05:00", at = (min, sec = 0) => Date.parse(start) + min * 60000 + sec * 1000, iso = min => new Date(at(min)).toISOString();
const full = () => ({kind: "build", clock: 60, start, deadline: iso(60), coreComplete: iso(4),
  acs: [{id: "AC-1", text: "Adds a parcel", status: "met"}, {id: "AC-2", text: "Lists late parcels", status: "not met"}],
  tests: {passed: 7, total: 9}, hidden: {found: 9, total: 12},
  catches: [{at: iso(5), title: "Wrong order", detail: "Sorted by time alone.", caughtBy: "The history test", fix: "Sort by number.", guard: "test_order"}, {at: iso(8), title: "Late one"}]});
const sess = (sprint, more = {}) => ({id: "s1", data: {title: "T", now: "Working", ...(sprint === undefined ? {} : {sprint}), ...more}});
/** Runs fn with the session's lists open. */
const opened = fn => { state.subOpen.set("s1|sprint-acs", true); state.subOpen.set("s1|sprint-catches", true); try { return fn(); } finally { state.subOpen.clear(); } };
const skins = [["sleek", false, sleekHead], ["leet", true, leetHead]];

test("a header without a usable sprint ends right after its now line, in both skins", () => {
  // The exact tails from before the panel existed: even a blank line more would change every other session's markup.
  assert.ok(sleekHead(sess(), []).endsWith('<div class="now"><span class="lbl">Now</span><span>Working</span></div>\n  </div>'));
  assert.ok(leetHead(sess(), []).endsWith('<div class="now">Working</div>\n    </div>'));
  for (const [name, leet, head] of skins) for (const bad of [null, "x", 7, []]){
    assert.equal(head(sess(bad), []), head(sess(), []), `${name} ${JSON.stringify(bad)}`);
    assert.equal(sprintHtml(sess(bad), leet), "");
  }
  for (const [, , head] of skins) assert.match(head(sess(full()), []), /<div class="now">.*<\/div><div class="sprint">/);
});

test("clock: running, over time and finished", () => {
  const text = (now, completed, s = full()) => sprintClockText(sprintClock(s, completed, now));
  assert.equal(text(at(18, 40)), "18 of 60 min · 42 left");
  assert.equal(text(at(-5)), "0 of 60 min · 60 left");
  assert.equal(text(at(60)), "60 of 60 min · 0 left");
  assert.equal(text(at(60, 30)), "60 of 60 min · 0 over", "the warning starts at the deadline, not a minute after it");
  assert.equal(text(at(64)), "64 of 60 min · 4 over");
  assert.equal(text(at(500), iso(52)), "finished in 52 of 60 min");
  assert.equal(text(at(500), iso(64)), "finished in 64 of 60 min · 4 over");
  assert.equal(text(at(500), "soon"), "finished, time not recorded", "an unreadable finish never counts on");
  assert.equal(text(at(3), null, {...full(), clock: 7.1}), "3 of 7.1 min · 4.1 left");
  assert.deepEqual([-5, 15, 60, 300].map(m => sprintClock(full(), null, at(m)).pct), [0, 25, 100, 100]);
  assert.equal(sprintClock(full(), null, at(18)).core, 4);
});

test("only a running clock is marked for the 30 s tick, and only a late one carries the warning class", () => {
  for (const [name, leet] of skins){
    const run = sprintHtml(sess(full()), leet, at(18)), over = sprintHtml(sess(full()), leet, at(64)), fin = sprintHtml(sess(full(), {completed: iso(52)}), leet, at(500));
    assert.match(run, /<div class="sp-clock" data-sprint-start="2026-11-15T10:00:00-05:00" data-sprint-min="60">/, name);
    assert.match(run, /core complete at 4 min/);
    assert.match(over, /<div class="sp-clock over" data-sprint-start=/);
    assert.match(over, /width:100%/);
    assert.match(fin, /<div class="sp-clock">/);
    assert.match(fin, /finished in 52 of 60 min/);
  }
});

test("panel: counts, a warning on failing tests, and lists that open from state", () => {
  for (const [name, leet] of skins){
    const html = sprintHtml(sess(full()), leet, at(18));
    for (const t of ["<h2>Sprint</h2>", "1 of 2 requirements met", '<span class="sp-warn">7 of 9 tests passing', "9 of 12 hidden requirements found", "2 catches", 'data-subs="s1|sprint-acs" aria-expanded="false"', 'data-subs="s1|sprint-catches" aria-expanded="false"']) assert.ok(html.includes(t), `${name}: ${t}`);
    assert.doesNotMatch(html, /sp-list/);
    const open = opened(() => sprintHtml(sess(full()), leet, at(18)));
    assert.match(open, /aria-expanded="true"/);
    // The state is in words, not only in the class.
    assert.match(open, /AC-1<\/b><span>Adds a parcel<\/span><em class="sp-met">✓ met</);
    assert.match(open, /AC-2<\/b><span>Lists late parcels<\/span><em class="sp-warn">✗ not met</);
    assert.match(open, /<b>Wrong order<\/b><time>\d+:05 [AP]M<\/time><\/div><p>Sorted by time alone\.<\/p><dl><dt>Caught by<\/dt><dd>The history test<\/dd><dt>Fix<\/dt><dd>Sort by number\.<\/dd><dt>Guard<\/dt><dd>test_order</);
    assert.match(open, /<b>Late one<\/b><time>\d+:08 [AP]M<\/time><\/div><dl><dt>Caught by<\/dt><dd>not recorded<\/dd><\/dl>/, "a missing fix or guard has no line");
  }
  const hunt = sprintHtml(sess({kind: "bug-hunt", clock: 45, start, deadline: iso(45), acs: [], catches: [{at: iso(1), title: "One"}], tests: {passed: 3, total: 3}}), false, at(2));
  assert.match(hunt, /<h2>Bug hunt<\/h2>/);
  assert.match(hunt, /<span>1 catch</);
  assert.match(hunt, /<span>3 of 3 tests passing/);
  assert.doesNotMatch(hunt, /requirements|core complete|sp-warn/);
});

test("a hostile string in any text field comes out escaped", () => {
  const evil = '<img src=x onerror=1>"', c = {title: evil, detail: evil, caughtBy: evil, fix: evil, guard: evil, at: evil};
  // Date.parse skips a trailing (comment), so a hostile start can be a readable time and reach the data attribute.
  const start2 = `2026-11-15 10:00:00 (${evil})`;
  assert.ok(!isNaN(Date.parse(start2)));
  const s = {kind: evil, clock: 60, start: start2, deadline: evil, coreComplete: evil, acs: [{id: evil, text: evil, status: evil}], catches: [c]};
  for (const [name, leet] of skins){
    const id = evil, html = (() => { state.subOpen.set(id + "|sprint-acs", true); state.subOpen.set(id + "|sprint-catches", true); try { return sprintHtml({id, data: {sprint: s}}, leet, at(1)); } finally { state.subOpen.clear(); } })();
    assert.doesNotMatch(html, /<img/, name);
    // ac id, text, status; catch title, detail, caughtBy, fix, guard; the start attribute; two toggle keys
    assert.equal(html.split("&lt;img src=x onerror=1&gt;&quot;").length - 1, 11, name);
    assert.equal(html.split('"').length % 2, 1, "quotes stay paired");
  }
});

test("malformed parts neither throw nor hide the rest of the panel", () => {
  const cases = [
    [{acs: "x"}, /7 of 9 tests/, /requirements met/], [{acs: [null, 3, {}, {id: "AC-1", text: "a", status: "met"}]}, /1 of 1 requirements met/],
    [{acs: [{id: "AC-1", text: "a", status: {toString: 1}}]}, /0 of 1 requirements met/],
    [{start: "noon"}, /clock not recorded/, /data-sprint-start|sp-bar/], [{start: undefined}, /clock not recorded/], [{clock: "60"}, /clock not recorded/], [{clock: 0}, /clock not recorded/], [{coreComplete: "x"}, /42 left/, /core complete/],
    [{tests: {passed: 4}}, /9 of 12 hidden/, /tests passing/], [{tests: "all"}, /9 of 12 hidden/, /tests passing/], [{hidden: null}, /7 of 9 tests/, /hidden requirements/],
    [{catches: [5, null, {at: "x", title: "Kept"}]}, /1 catch</], [{catches: 5}, /7 of 9 tests/, /catch/], [{kind: 7}, /<h2>Sprint</]];
  for (const [name, leet] of skins) for (const [part, has, not] of cases){
    const html = opened(() => sprintHtml(sess({...full(), ...part}), leet, at(18))), why = `${name} ${JSON.stringify(part)}`;
    assert.match(html, has, why);
    if (not) assert.doesNotMatch(html, not, why);
    assert.match(html, /tests passing|hidden requirements/, why);
  }
  assert.match(opened(() => sprintHtml(sess({...full(), catches: [{at: "x", title: "Kept"}]}), false, at(18))), /<b>Kept<\/b><time>no time</);
  assert.equal(sprintOf(null), null);
});
