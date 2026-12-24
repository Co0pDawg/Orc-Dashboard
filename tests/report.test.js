import {test} from "node:test";
import assert from "node:assert/strict";
import {ticketUrl, reportHash, hashReport, hashDay, hashTime, isReportHash, dayOf, rollHash, githubFileUrl} from "../js/util.js";
import {reportOf, renamedKeys} from "../js/model.js";
import {reportPageHtml, reportLinkInfo} from "../js/render/report.js";
import {timelineHtml} from "../js/render/timeline.js";
import {state} from "../js/state.js";
import {lint} from "../local/lint.js";

const AT = "2026-11-15T19:07:00-05:00";
const key = (title, ...ids) => JSON.stringify([title, ids, 1]); // an item's key, see js/model.js
const contractExample = () => ({
  at: AT,
  commit: "5a7f13d4b9c0123456789abcdef0123456789abc",
  base: "4be1c2a",
  summary: "Fixed save validation and added unit tests.",
  items: [{
    title: "Reject negative totals on save",
    ids: ["OPS-1"],
    risk: "high",
    why: "Negative totals corrupt invoice balances.",
    happened: "save() persisted whatever total arrived from the client.",
    change: "Guarded save() to throw on negative amounts before writing.",
    code: [{file: "src/a.py", lines: "12-20", method: "save()", before: "def save(n):\n    write(n)", after: "def save(n):\n    if n < 0: raise ValueError()\n    write(n)"}],
    tests: ["test_save_rejects_negative"],
    open: "Legacy rows already in storage are not backfilled."
  }],
  checked: ["pytest tests/test_a.py: 12 passed"],
  notRun: ["Full staging replay"]
});

test("reportHash and hashReport: round-trip ids with 'time', past dates, slashes and percents; reject malformed or unanchored hashes", () => {
  for (const id of [
    "2026-10-14-acme-time-zones",
    "2026-10-14-time-week/sub%20path",
    "2026-01-05-fix%25100%2Ftime",
    " spaced id "
  ]){
    const h = reportHash(id);
    assert.ok(h.startsWith("#report="), h);
    assert.equal(hashReport(h), id, id);
    assert.equal(hashReport(h.slice(1)), id, "without leading #");
    assert.equal(hashDay(h), "", "hashDay must never extract a date from a report hash");
  }
  assert.equal(reportHash(""), "");
  assert.equal(reportHash(null), "");
  for (const bad of ["", "#board", "#time-2026-10-14", "#board-report=abc", "#leet-report=abc", "##report=abc", "#report=", "#report=%20", "#report=%E0%A4%A", "#report=%ZZ", null, 42])
    assert.equal(hashReport(bad), "", JSON.stringify(bad));
  // A malformed report hash is still the report's, never a Time page or a day, so the router falls back to today's board.
  for (const bad of ["#report=", "report=", "#report=%20", "#report=%E0%A4%A", "#report=%ZZ-time-week-2026-10-14", "#report=2026-10-14%"]){
    assert.deepEqual([isReportHash(bad), hashReport(bad), hashTime(bad), hashDay(bad), rollHash(bad, "2026-10-20")], [true, "", "", "", ""], bad);
  }
  assert.deepEqual(["#time", "#time-week-2026-10-14", "#leet-time-month", "#board-2026-10-14", "#sometimes", "", null].map(hashTime), ["day", "week", "month", "", "", "", ""]);
  assert.equal(isReportHash("#board-report=abc"), false);
});

test("rollHash: leaves a report hash alone at midnight while still rolling Board and Time dates", () => {
  assert.equal(rollHash("#report=2026-10-14-time-fix", "2026-10-20"), "");
  assert.equal(rollHash("report=2026-10-14-time-fix", "2026-10-20"), "");
  assert.equal(rollHash("#report=2026-10-14-foo%2Fbar", "2026-10-20"), "");
  assert.equal(rollHash("#time-2026-10-14", "2026-10-20"), "time-2026-10-20");
  assert.equal(rollHash("#time-week-2026-10-14", "2026-10-20"), "time-week-2026-10-20");
  assert.equal(rollHash("#board-2026-10-14", "2026-10-20"), "board-2026-10-20");
  assert.equal(rollHash("#board", "2026-10-20"), "");
});

test("githubFileUrl: links only when github, commit, repo-relative path and lines are all well formed, encoding each path segment", () => {
  assert.equal(
    githubFileUrl("Co0pDawg/Orc-Dashboard", "5a7f13d4b", "src/my folder/a%20b.py", "12-20"),
    "https://github.com/Co0pDawg/Orc-Dashboard/blob/5a7f13d4b/src/my%20folder/a%2520b.py#L12-L20"
  );
  assert.equal(
    githubFileUrl("owner/repo", "0123456789abcdef0123456789abcdef01234567", "a.js", "12"),
    "https://github.com/owner/repo/blob/0123456789abcdef0123456789abcdef01234567/a.js#L12"
  );
  assert.ok(githubFileUrl("o/r", "5a7f13d", "a.js", "12-12").endsWith("#L12-L12"), "a range of one line");
  assert.equal(githubFileUrl("o/r", "5a7f13d", "src/\ud800.js", "1"), "", "a name that cannot be encoded gets no link");
  assert.equal(ticketUrl("\ud800", {github: "o/r"}), "");
  for (const [repo, sha, file, lines, why] of [
    ["", "5a7f13d", "a.js", "1", "missing repo"],
    ["owner", "5a7f13d", "a.js", "1", "repo without slash"],
    ["owner/repo/extra", "5a7f13d", "a.js", "1", "extra slash in repo"],
    ["../repo", "5a7f13d", "a.js", "1", "dot-dot in repo"],
    ["https://github.com/o/r", "5a7f13d", "a.js", "1", "full URL in repo"],
    ["o/r", "", "a.js", "1", "missing commit"],
    ["o/r", "abc123", "a.js", "1", "sha under 7 chars"],
    ["o/r", "main", "a.js", "1", "branch name instead of sha"],
    ["o/r", "zzzzzzz", "a.js", "1", "non-hex sha"],
    ["o/r", "a".repeat(41), "a.js", "1", "sha over 40 chars"],
    ["o/r", "5a7f13d", "/src/a.js", "1", "leading slash"],
    ["o/r", "5a7f13d", "src/a.js/", "1", "trailing slash"],
    ["o/r", "5a7f13d", "../a.js", "1", "parent traversal"],
    ["o/r", "5a7f13d", "src/../a.js", "1", "inner parent traversal"],
    ["o/r", "5a7f13d", "./a.js", "1", "dot segment"],
    ["o/r", "5a7f13d", "src\\a.js", "1", "backslash"],
    ["o/r", "5a7f13d", "C:/src/a.js", "1", "drive letter"],
    ["o/r", "5a7f13d", "src//a.js", "1", "empty segment"],
    ["o/r", "5a7f13d", "a.js", "0", "line 0"],
    ["o/r", "5a7f13d", "a.js", "20-12", "reversed range"],
    ["o/r", "5a7f13d", "a.js", "12-x", "non-numeric range"]
  ]) assert.equal(githubFileUrl(repo, sha, file, lines), "", why);
});

test("reportOf: tolerant to bad entries, preserves code indentation, and sorts unknown risk with high", () => {
  for (const bad of [null, undefined, "x", 7, [], {}, {items: "x"}, {items: []}, {items: [null, 3, {}, []]}])
    assert.equal(reportOf({report: bad}), null, JSON.stringify(bad));
  assert.equal(reportOf(null), null);

  const messy = {
    at: AT,
    commit: "5a7f13d99",
    summary: "  Summary line.  ",
    items: [
      null, 42, {}, [],
      {title: "Low 1", risk: "low", why: "w", happened: "h", change: "c", code: [null, "bad", {file: "only.js"}, {file: "src/ok.js", lines: 7, method: 9, before: "  indented()\n", after: 5}], tests: [null, 5, {}, "t_low", ""]},
      {title: "Med 1", risk: "medium", why: "w", happened: "h", change: "c", code: "not-array", ids: [null, {}, 101, "OPS-2"]},
      {title: "Unrated 1", risk: "critical", why: "w", happened: "h", change: "c", code: [{file: "src/x.js", lines: "1-2"}]},
      {title: "High 1", risk: "HIGH", why: "w", happened: "h", change: "c", code: [{file: "src/h.js", lines: "3"}]},
      {title: "Low 2", risk: "low", code: []},
      {title: "Med 2", risk: "medium", code: []},
      {title: "High 2", risk: "high", code: []}
    ],
    checked: [null, 9, {}, "npm test ok", ""],
    notRun: "not-array"
  };
  const r = reportOf({report: messy});
  assert.ok(r);
  assert.equal(r.summary, "Summary line.");
  assert.deepEqual(r.items.map(i => [i.title, i.risk]), [
    ["Unrated 1", "unknown"],
    ["High 1", "high"],
    ["High 2", "high"],
    ["Med 1", "medium"],
    ["Med 2", "medium"],
    ["Low 1", "low"],
    ["Low 2", "low"]
  ]);
  const low1 = r.items.find(i => i.title === "Low 1");
  assert.deepEqual(low1.code, [{file: "src/ok.js", lines: "7", method: "9", before: "  indented()\n", after: ""}]);
  assert.deepEqual(low1.tests, ["t_low"]);
  assert.deepEqual(r.items.find(i => i.title === "Med 1").ids, ["101", "OPS-2"]);
  assert.deepEqual(r.checked, ["npm test ok"]);
  assert.deepEqual(r.notRun, []);
});

test("reportPageHtml: risk order, count line, items open/closed, risk strip, commit 7 chars, GitHub links, and section order", () => {
  const rep = {
    at: AT,
    commit: "5a7f13d4b9c01234",
    summary: "Three changes across parser and export.",
    items: [
      {title: "Low change", risk: "low", why: "Safe", happened: "Needed helper", change: "Added helper()", code: [{file: "src/low.js", lines: "4-9", after: "const x = 1;"}]},
      {title: "Unrated change", risk: "urgent", why: "Unknown rating", happened: "Edge case", change: "Guarded edge()", code: [{file: "src/u.js", lines: "1"}]},
      {title: "Medium change", risk: "medium", why: "Moderate", happened: "Slow loop", change: "Batched run()", code: [{file: "src/m.js", lines: "10-15", before: "old()", after: "new()"}]},
      {title: "High change", ids: ["OPS-9"], risk: "high", why: "Data loss", happened: "Dropped rows", change: "Fixed flush()", code: [{file: "src/h.js", lines: "20-30", method: "flush()", before: "a()", after: "b()"}], tests: ["test_flush"], open: "Monitor prod queue."}
    ],
    checked: ["npm test: 20 pass"],
    notRun: ["Load test"]
  };
  const sess = {
    id: "2026-11-15-demo-report",
    data: {
      title: "Parser fixes", status: "Done", started: AT, completed: AT, branch: "fix/parser",
      github: "example/demo", pr: {id: 42, url: "https://github.com/example/demo/pull/42", status: "open"},
      sprint: {kind: "build", clock: 60, start: AT, deadline: AT, tests: {passed: 5, total: 5}},
      report: rep,
      events: [{at: AT, text: "builder dispatched"}, {at: AT, text: "refuter ACCEPT"}]
    }
  };
  const cards = [{_id: "c1", session: sess.id, tokens: 12500}];
  for (const leet of [false, true]){
    const html = reportPageHtml({sess, cards, loaded: true, leet, backHash: "board-2026-11-15"});
    // Order: back button, h1 (tabindex -1), facts, sprint panel, Change report, Timeline.
    const pos = s => html.indexOf(s);
    const marks = ['data-report-back', '<h1 class="rp-title" tabindex="-1">Parser fixes</h1>', 'class="facts"', 'class="sprint"', 'id="rp-h-report">Change report</h2>', 'id="rp-h-timeline">Timeline</h2>'];
    for (let i = 1; i < marks.length; i++) assert.ok(pos(marks[i - 1]) >= 0 && pos(marks[i - 1]) < pos(marks[i]), `${marks[i - 1]} before ${marks[i]}`);
    assert.ok(html.includes('href="#board-2026-11-15"'));
    assert.ok(html.includes("https://github.com/example/demo/pull/42"));
    assert.ok(html.includes("12.5k"));
    // Count line counts unknown as high: 2 high, 1 medium, 1 low.
    assert.ok(html.includes("2 high, 1 medium, 1 low"));
    // Commit shows first 7 characters only (the full sha appears only inside GitHub blob hrefs).
    assert.match(html, /class="rp-commit">[^<]*<code class="mono">5a7f13d<\/code>/);
    // Risk labels and article order: Unrated (high), High, Medium, Low.
    const titles = [...html.matchAll(/<article class="rp-item [^"]+" [^>]*>.*?<span class="rp-name">([^<]+)<\/span>/g)].map(m => m[1]);
    assert.deepEqual(titles, ["Unrated change", "High change", "Medium change", "Low change"]);
    assert.ok(html.includes("Risk not rated") && html.includes("High risk") && html.includes("Medium risk") && html.includes("Low risk"));
    // High, medium and unrated start open, low closed; the header button says so and names the body it controls.
    const articles = html.split("<article ").slice(1);
    assert.deepEqual(articles.map(a => [/^class="[^"]*rp-shut/.test(a), /class="rp-toggle"[^>]* aria-expanded="(\w+)"/.exec(a)[1]]), [[false, "true"], [false, "true"], [false, "true"], [true, "false"]]);
    articles.forEach((a, i) => assert.ok(a.includes(`aria-controls="rp-body-${i}"`) && a.includes(`id="rp-body-${i}"`)));
    // The code column only where there is code to show: a bare file:line stays under the text.
    assert.deepEqual(articles.map(a => a.includes("rp-split")), [false, true, true, true]);
    // The strip has one button per item in the same order, named with its risk, and each finds its item.
    const segs = [...html.matchAll(/data-rp-jump="([^"]*)" aria-label="([^"]*)"/g)].map(m => [m[1].replaceAll("&quot;", '"'), m[2]]);
    assert.deepEqual(segs, [[key("Unrated change"), "Go to Unrated change, risk not rated"], [key("High change", "OPS-9"), "Go to High change, high risk"], [key("Medium change"), "Go to Medium change, medium risk"], [key("Low change"), "Go to Low change, low risk"]]);
    assert.deepEqual([...html.matchAll(/data-rp-key="([^"]*)"/g)].map(m => m[1].replaceAll("&quot;", '"')), segs.map(x => x[0]));
    // As rendered, without motion, nothing waits, is dimmed or is hidden, except the scroll marker that motion turns on.
    assert.doesNotMatch(html, /data-rp-(wait|in|dim|size|hit)/);
    assert.deepEqual([...html.matchAll(/<(\w+) class="([^"]*)"[^>]* hidden/g)].map(m => m[2]), ["rp-prog"]);
    // Side-by-side class only when both before and after exist.
    assert.equal(html.split('class="rp-diff rp-both"').length - 1, 2);
    // GitHub blob link built when both github and commit are well formed.
    assert.ok(html.includes('href="https://github.com/example/demo/blob/5a7f13d4b9c01234/src/h.js#L20-L30"'));
    // Still open, Checked, Not run.
    assert.ok(html.includes("Still open") && html.includes("Monitor prod queue.") && html.includes("Checked") && html.includes("Not run"));
  }
  // Without well-formed github, file:lines is plain text (no blob link).
  const noGh = reportPageHtml({sess: {id: sess.id, data: {...sess.data, github: ""}}, cards, loaded: true, leet: false});
  assert.doesNotMatch(noGh, /\/blob\//);
  assert.ok(noGh.includes('<span class="rp-loc">src/h.js:20-30</span>'));
});

test("report items: a closed one still shows its change and open work, and the viewer's choice follows its item", () => {
  const item = (title, risk, more) => ({title, risk, why: "w", happened: "h", change: `${title} changed`, code: [], ...more});
  const page = items => reportPageHtml({sess: {id: "s-items", data: {title: "T", report: {at: AT, summary: "S", items}}}, loaded: true}).split("<article ").slice(1);
  const shut = a => /^class="[^"]*rp-shut/.test(a), a = item("A", "low", {ids: ["OPS-1"], open: "Old rows stay."}), b = item("B", "low"), sub = "s-items|item|";
  // The header holds title, risk and the open mark, and the change sits outside the hidden body.
  const head = page([a, b])[0].split('class="rp-body')[0];
  for (const s of ["Low risk", ">A<", "OPS-1", "A changed", ">Still open<"]) assert.ok(head.includes(s), s);
  assert.ok(!page([a, b])[1].includes("Still open"), "no mark without open work");
  try {
    state.subOpen.set(sub + key("A", "OPS-1"), true);
    assert.deepEqual(page([a, b]).map(shut), [false, true]);
    // Re-rated, moved below others and joined by an item with the same ids: A stays open and only A.
    assert.deepEqual(page([item("C", "low", {ids: ["OPS-1"]}), b, {...a, risk: "medium"}, item("A", "low")]).map(shut), [false, true, true, true]);
    state.subOpen.set(sub + key("B"), false);
    assert.deepEqual(page([a, {...b, risk: "high"}]).map(shut), [true, false]);
  } finally { state.subOpen.clear(); }
});

test("item keys: unique, and an item keeps its key whatever arrives, leaves, moves or is re-rated", () => {
  const it = (title, risk, ...ids) => ({title, risk, ids}), keys = items => reportOf({report: {items}}).items.map(i => i.key), of = (items, title) => reportOf({report: {items}}).items.find(i => i.title === title).key;
  // The review's two cases: a second item with the same ids, and titles that look like a numbered duplicate.
  const first = it("First", "high", "OPS-1"), third = it("Third", "low", "OPS-3");
  const more = [first, third, it("Fourth", "low", "OPS-3"), it("Fifth", "high", "OPS-1")];
  for (const t of ["First", "Third"]) assert.equal(of(more, t), of([first, third], t));
  assert.equal(of([third, {...first, risk: "low"}], "First"), of([first], "First"), "moved and re-rated");
  const tricky = [it("A (2)", "high"), it("A", "high"), it("A", "high"), it("A", "low", "B"), it("A B", "low"), it('A",["B"],1]', "low"), it("", "low"), it("OPS-1", "low"), it("x", "low", "OPS-1", "OPS-2"), it("x", "low", "OPS-1 OPS-2")];
  assert.equal(new Set(keys(tricky)).size, 9, "nine items with a title, nine keys");
  // Exact duplicates are counted in the stored order, before the sort by risk.
  assert.equal(of([it("E", "low", "OPS-1"), it("E", "low", "OPS-2")].slice(1), "E"), keys([it("E", "low", "OPS-1"), it("E", "low", "OPS-2")])[1], "the same title with other ids is no duplicate");
  assert.deepEqual(keys([it("D", "low"), it("D", "high")]), [JSON.stringify(["D", [], 2]), JSON.stringify(["D", [], 1])]);
});

test("renamedKeys: a rewritten title or ids is the same item, unless it could be more than one", () => {
  const a = key("A", "OPS-1"), c = key("C", "OPS-3"), plain = key("Plain");
  assert.deepEqual(renamedKeys([a, c, plain], [key("C now", "OPS-3"), key("A now", "OPS-1"), plain]), [[a, key("A now", "OPS-1")], [c, key("C now", "OPS-3")]]);
  assert.deepEqual(renamedKeys([plain], [key("Plain", "OPS-7")]), [[plain, key("Plain", "OPS-7")]], "ids added");
  for (const [before, after, why] of [
    [[a], [a, key("B", "OPS-1")], "the item itself is still there"],
    [[a], [key("B", "OPS-1"), key("D", "OPS-1")], "two could be it"],
    [[a, key("B", "OPS-1")], [key("D", "OPS-1")], "it could be either"],
    [[plain], [key("Other")], "no ids is not a shared id"],
    [[], [a], "nothing shown yet"]
  ]) assert.deepEqual(renamedKeys(before, after), [], why);
});

test("report page: files no item describes, counted, the first 12 and the rest on request, before Checked", () => {
  const files = n => Array.from({length: n}, (_, i) => `docs/f${i + 1}.md`);
  const page = undescribed => reportPageHtml({sess: {id: "s-un", data: {title: "T", report: {...contractExample(), undescribed}}}, loaded: true});
  for (const none of [undefined, [], "x", {}, [null, 4, " "]]) assert.ok(!page(none).includes("Changed but not described"), JSON.stringify(none));
  const some = page([null, ...files(12), 7]);
  assert.ok(some.includes("Changed but not described (12)") && some.includes("product code should not be") && !some.includes("|undescribed"));
  assert.ok(some.indexOf('class="rp-item') < some.indexOf("rp-undesc") && some.indexOf("rp-undesc") < some.indexOf(">Checked<"));
  try {
    const many = page(files(15));
    assert.ok(many.includes("not described (15)") && many.includes("docs/f12.md") && !many.includes("docs/f13.md") && many.includes("Show 3 more"));
    state.subOpen.set("s-un|undescribed", true);
    assert.ok(page(files(15)).includes("docs/f15.md") && page(files(15)).includes("Hide 3 more"));
  } finally { state.subOpen.clear(); }
  assert.ok(page(["a<b>.md"]).includes("a&lt;b&gt;.md"));
});

test("reportPageHtml: loading, unknown session, no report, unreadable report, and link labels", () => {
  const loading = reportPageHtml({sess: null, loaded: false, leet: false, backHash: "board"});
  assert.ok(loading.includes("Loading") && loading.includes("data-report-back"));
  const missing = reportPageHtml({sess: null, loaded: true, leet: false, backHash: "board-2026-10-14"});
  assert.ok(missing.includes("This session is not on the board.") && missing.includes('href="#board-2026-10-14"'));

  const baseSess = {id: "s1", data: {title: "My session", events: [{at: AT, text: "builder dispatched"}]}};
  const noRep = reportPageHtml({sess: baseSess, cards: [], loaded: true, leet: false});
  assert.ok(noRep.includes("No change report yet.") && noRep.includes("Builder started"), "timeline still shows with no report");

  for (const bad of ["broken", [], 5, {items: [{}]}]){
    const html = reportPageHtml({sess: {id: "s1", data: {...baseSess.data, report: bad}}, cards: [], loaded: true, leet: false});
    assert.ok(html.includes("This session's change report could not be read.") && html.includes("Builder started"), `unreadable ${JSON.stringify(bad)} still shows timeline`);
  }

  // Link labels and accessible names in both skins.
  const withRep = {id: "2026-11-15-x", data: {title: "Fix <x>", report: contractExample()}};
  const withoutRep = {id: "2026-11-15-y", data: {title: "Old run"}};
  assert.deepEqual(reportLinkInfo(withRep, false), {href: "#report=2026-11-15-x", text: "Report", label: "Report for Fix <x>", title: "Open change report and timeline"});
  assert.deepEqual(reportLinkInfo(withRep, true), {href: "#report=2026-11-15-x", text: "[report]", label: "Report for Fix <x>", title: "Open change report and timeline"});
  assert.deepEqual(reportLinkInfo(withoutRep, false), {href: "#report=2026-11-15-y", text: "Full page", label: "Full page for Old run", title: "Open full session page and timeline"});
  assert.deepEqual(reportLinkInfo(withoutRep, true), {href: "#report=2026-11-15-y", text: "[full page]", label: "Full page for Old run", title: "Open full session page and timeline"});
});

test("reportPageHtml: every field including code is HTML-escaped against <script> and quotes", () => {
  const evil = '<script>alert("x")</script>\'&';
  const escEvil = "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&#39;&amp;";
  const sess = {
    id: evil,
    data: {
      title: evil, status: evil, branch: evil, github: evil,
      events: [{at: AT, text: "builder dispatched " + evil}],
      report: {
        at: AT, commit: evil, summary: evil,
        items: [{
          title: evil, ids: [evil], risk: "high",
          why: evil, happened: evil, change: evil,
          code: [{file: evil, lines: evil, method: evil, before: evil, after: evil}],
          tests: [evil], open: evil
        }],
        checked: [evil], notRun: [evil]
      }
    }
  };
  for (const leet of [false, true]){
    const html = reportPageHtml({sess, cards: [], loaded: true, leet});
    assert.doesNotMatch(html, /<script>/i, "no unescaped script tag");
    assert.equal(html.split('"').length % 2, 1, "attribute quotes stay balanced");
    // title, status, branch, summary, item title, id, why, happened, change, method, file, lines, before, after, test, open, checked, notRun, event text (plus commit prefix "&lt;scrip")
    assert.ok(html.split(escEvil).length - 1 >= 18, `expected >=18 escaped occurrences, got ${html.split(escEvil).length - 1}`);
    assert.ok(html.includes("&lt;script</code>"), "commit 7-char slice is escaped");
    // With a real repo and commit the file is a GitHub link, and the Back link carries a hash: both escaped too.
    const linked = reportPageHtml({sess: {id: "s", data: {...sess.data, github: "o/r", report: {...sess.data.report, commit: "5a7f13d", items: [{...sess.data.report.items[0], code: [{file: `src/<i>'".py`, lines: "3"}]}]}}}, loaded: true, leet, backHash: '"><script>'});
    assert.match(linked, /href="https:\/\/github\.com\/o\/r\/blob\/5a7f13d\/src\/%3Ci%3E(?:'|%27|&#39;)%22\.py#L3"/);
    assert.ok(linked.includes("src/&lt;i&gt;&#39;&quot;.py:3</a>") && linked.includes('href="#&quot;&gt;&lt;script&gt;"') && !/<i>'|<script/i.test(linked));
  }
});

test("timelineHtml {full: true}: oldest first in both skins, lt-full class, notes toggle, independent of board Timeline toggle", () => {
  const events = [
    {at: "2026-11-15T10:00:00-05:00", text: "builder dispatched", card: "c1"},
    {at: "2026-11-15T10:15:00-05:00", text: "plain remark"},
    {at: "2026-11-15T10:30:00-05:00", text: "refuter ACCEPT", card: "c2"}
  ];
  const cards = [{_id: "c1", task: "1"}, {_id: "c2", task: "2"}];
  const sess = {id: "s-full", events};
  const tags = h => [...h.matchAll(/lt-tag">([^<]*)/g)].map(m => m[1]);
  try {
    for (const leet of [false, true]){
      const html = timelineHtml(sess, cards, leet, {full: true});
      assert.deepEqual(tags(html), ["Builder started", "Refuter passed"], "oldest first in both skins");
      assert.ok(html.includes('class="lt lt-full'), "carries lt-full so CSS unclamps and removes inner scroll");
      assert.ok(!html.includes("plain remark") && html.includes('data-subs="s-full|notes"'));
      state.subOpen.set("s-full|notes", true);
      assert.deepEqual(tags(timelineHtml(sess, cards, leet, {full: true})), ["Builder started", "Note", "Refuter passed"]);
      state.subOpen.clear();
      // One day needs no heading. Several get one each, hidden notes included in the count, a bad time in none; the board's Timeline never does.
      assert.ok(!html.includes("lt-day"));
      const more = {...sess, events: [...events.slice(0, 1), {at: "2026-11-16T10:00:00-05:00", text: "refuter dispatched"}, {at: "soon", text: "builder resumed"}, {at: "2026-11-16T10:05:00-05:00", text: "refuter ACCEPT"}]};
      const days = timelineHtml(more, cards, leet, {full: true});
      assert.deepEqual([...days.matchAll(/lt-day">([^<]*)|lt-tag">([^<]*)/g)].map(m => m[1] || m[2]), [dayOf(events[0].at), "Builder started", dayOf("2026-11-16T10:05:00-05:00"), "Refuter started", "Builder started", "Refuter passed"]);
      assert.ok(timelineHtml({...sess, events: [...events, {at: "2026-11-17T09:00:00-05:00", text: "a later remark"}]}, cards, leet, {full: true}).includes("lt-day"));
      assert.ok(!timelineHtml(more, cards, leet).includes("lt-day"));
    }
    // Board default (full omitted) keeps sleek newest first and omits lt-full.
    const boardSleek = timelineHtml(sess, cards, false);
    assert.deepEqual(tags(boardSleek), ["Refuter passed", "Builder started"]);
    assert.ok(!boardSleek.includes("lt-full"));
    // Report page renders timeline even when board's state.timeline is false.
    state.timeline = false;
    const page = reportPageHtml({sess: {id: "s-full", data: {title: "T", events}}, cards, loaded: true, leet: false});
    assert.deepEqual(tags(page), ["Builder started", "Refuter passed"]);
    assert.ok(page.includes("lt-full"));
  } finally { state.subOpen.clear(); state.timeline = false; }
});

test("timelineHtml {full: true}: time order whatever the stored order, with check-ins and card progress as counted updates", () => {
  const t = m => `2026-11-15T10:${m}:00-05:00`, texts = h => [...h.matchAll(/<span>([^<]*)<\/span>/g)].map(m => m[1]);
  // "bad" follows the late write it was stored after; two entries at one time keep their stored order.
  const events = [{at: t("00"), text: "builder dispatched one", card: "c1", sub: [{at: t("20"), text: "check-in"}, {at: "soon", text: "undated check-in"}]}, {at: t("30"), text: "refuter ACCEPT two"}, {at: t("10"), text: "builder dispatched late"}, {at: "bad", text: "builder done undated"}, {at: t("30"), text: "committed three"}];
  const cards = [{_id: "c1", task: "1", progress: [{at: t("15"), text: "tests 5/9"}]}, {_id: "c2", task: "2", progress: [{at: t("05"), text: "started <b>"}, null]}], sess = {id: "s-log", events}, stored = JSON.stringify(sess);
  try {
    for (const leet of [false, true]){
      const shut = timelineHtml(sess, cards, leet, {full: true});
      assert.deepEqual(texts(shut), ["builder dispatched one", "builder dispatched late", "builder done undated", "refuter ACCEPT two", "committed three"]);
      assert.ok(shut.includes("4 notes") && !shut.includes("tests 5/9"));
      state.subOpen.set("s-log|notes", true);
      const open = timelineHtml(sess, cards, leet, {full: true});
      assert.deepEqual(texts(open), ["builder dispatched one", "started &lt;b&gt;", "builder dispatched late", "builder done undated", "tests 5/9", "check-in", "undated check-in", "refuter ACCEPT two", "committed three"]);
      assert.deepEqual([...open.matchAll(/lt-tag">Update<\/b>(?:<i class="lt-card">([^<]*)<\/i>)?/g)].map(m => m[1]), ["#2", "#1", "#1", "#1"]);
      assert.ok(!timelineHtml(sess, cards.slice(0, 1), leet, {full: true}).includes("lt-card"), "one card needs no id");
      // The board's own Timeline keeps the stored order and shows no updates.
      const board = texts(timelineHtml(sess, cards, leet));
      assert.deepEqual(leet ? board : board.reverse(), events.map(e => e.text));
      state.subOpen.clear();
    }
    assert.equal(JSON.stringify(sess), stored, "the session itself is not reordered");
    // Updates alone: they are the log, can cover several days, never read as a moment, and a malformed sub is skipped.
    const only = [{_id: "c1", progress: [{at: "2026-11-14T09:00:00-05:00", text: "builder dispatched"}, {at: t("00"), text: "tests 9/9"}]}];
    assert.ok(!timelineHtml({id: "s-only", events: []}, only, false, {full: true}).includes("Nothing logged yet"));
    state.subOpen.set("s-only|notes", true);
    for (const sub of [undefined, "x", [null, 4]]){
      const h = timelineHtml({id: "s-only", events: [{at: "", text: "undated first", sub}]}, only, false, {full: true});
      assert.deepEqual(texts(h), ["undated first", "builder dispatched", "tests 9/9"]);
      assert.ok(h.split("lt-day").length === 3 && h.split(">Update<").length === 3, String(sub));
    }
  } finally { state.subOpen.clear(); }
});

test("lint: reportLint accepts the contract example and refuses each broken field", () => {
  const ok = {title: "t", updated: AT};
  const full = contractExample();
  const min = {
    at: AT, summary: "One sentence.",
    items: [{title: "T", risk: "low", why: "W", happened: "H", change: "C", code: [{file: "a.py", lines: "12"}]}]
  };
  assert.deepEqual(lint("sessions", {...ok, report: full}), []);
  assert.deepEqual(lint("sessions", {...ok, report: min}), []);
  assert.deepEqual(lint("sessions", {...ok, report: {...min, checked: [], notRun: [], undescribed: [], items: [{...min.items[0], ids: [], tests: [], open: ""}]}}), []);

  for (const bad of [null, [], "x", 5])
    assert.deepEqual(lint("sessions", {...ok, report: bad}), ["report is not an object"]);

  const one = (patch, re) => {
    const w = lint("sessions", {...ok, report: {...full, ...patch}});
    assert.equal(w.length, 1, JSON.stringify([patch, w]));
    assert.match(w[0], re);
  };
  const itemOne = (patch, re) => one({items: [{...full.items[0], ...patch}]}, re);
  const codeOne = (patch, re) => itemOne({code: [{...full.items[0].code[0], ...patch}]}, re);

  one({at: undefined}, /report\.at/);
  one({at: "2026-11-15T19:07:00"}, /report\.at/);
  one({commit: "abc"}, /report\.commit/);
  one({commit: "zzzzzzz"}, /report\.commit/);
  for (const n of [4, 6, 41, 64]) one({commit: "a".repeat(n)}, /report\.commit/);
  for (const n of [7, 40]) assert.deepEqual(lint("sessions", {...ok, report: {...full, commit: "a".repeat(n)}}), []);
  one({notrun: ["x"]}, /^report has an unknown key "notrun"/);
  itemOne({Tests: []}, /^report\.items\[0\] has an unknown key "Tests"/);
  codeOne({line: "4"}, /code\[0\] has an unknown key "line"/);
  assert.deepEqual(lint("sessions", {...ok, report: {...full, undescribed: ["docs/a b.md", "package.json"]}}), []);
  one({undescribed: "a.md"}, /report\.undescribed is not an array/);
  one({undescribed: null}, /report\.undescribed is not an array/);
  for (const f of ["", " ", "/a.md", "C:/a.md", "a\\b.md", "../a.md", 5, null]) one({undescribed: ["ok.md", f]}, /report\.undescribed\[1\]/);
  one({base: "main"}, /report\.base/);
  one({summary: ""}, /report\.summary/);
  one({summary: 5}, /report\.summary/);
  one({items: []}, /report\.items/);
  one({items: "x"}, /report\.items/);
  one({items: [null]}, /report\.items\[0\] is not an object/);
  itemOne({title: ""}, /items\[0\]\.title/);
  itemOne({why: ""}, /items\[0\]\.why/);
  itemOne({happened: "   "}, /items\[0\]\.happened/);
  itemOne({change: undefined}, /items\[0\]\.change/);
  itemOne({risk: "critical"}, /items\[0\]\.risk/);
  itemOne({risk: undefined}, /items\[0\]\.risk/);
  itemOne({ids: "OPS-1"}, /items\[0\]\.ids is not an array/);
  itemOne({ids: [""]}, /items\[0\]\.ids\[0\]/);
  itemOne({tests: 5}, /items\[0\]\.tests is not an array/);
  itemOne({tests: [7]}, /items\[0\]\.tests\[0\]/);
  itemOne({open: 42}, /items\[0\]\.open/);
  itemOne({code: []}, /items\[0\]\.code/);
  itemOne({code: "src/a.py"}, /items\[0\]\.code/);
  itemOne({code: [null]}, /items\[0\]\.code\[0\] is not an object/);
  for (const file of ["", " ", "src/ /a.py", "/src/a.py", "src/a.py/", "../a.py", "src/../a.py", "./a.py", "C:/a.py", "src\\a.py", "src//a.py", 12])
    codeOne({file}, /code\[0\]\.file/);
  for (const lines of ["", "0", "20-12", "12-x", 12])
    codeOne({lines}, /code\[0\]\.lines/);
  assert.deepEqual(lint("sessions", {...ok, report: {...full, items: [{...full.items[0], code: [{...full.items[0].code[0], lines: "12-12"}]}]}}), []);
  codeOne({method: 7}, /code\[0\]\.method/);
  codeOne({before: 7}, /code\[0\]\.before/);
  codeOne({after: []}, /code\[0\]\.after/);
  one({checked: "ok"}, /report\.checked is not an array/);
  one({checked: [""]}, /report\.checked\[0\]/);
  one({notRun: 7}, /report\.notRun is not an array/);
  one({notRun: [null]}, /report\.notRun\[0\]/);
});
