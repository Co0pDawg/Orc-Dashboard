// Preview fixture: a stub window.claude db plus the v14 preview data and prefs (see README "Preview"). Loaded as a classic script before the page.
const now = Date.now(), iso = m => new Date(now - m*60000).toISOString();
const st = (...s) => s.map(([label, state, m]) => ({label, state, ...(m ? {started: iso(m)} : {})}));
const S = {
 sessions: [
  {id:"2026-10-19-acmeapp-search", ado:"contoso/AcmeApp", title:"Header search card results", ticket:"17983", branch:"feature/17983-rework-the-top-search-bar-card-results", status:"building", started:iso(90), updated:iso(2), now:"Builder on Task 18001: employee and class results",
   events:[{at:iso(80),text:"Spec written for 3 tasks"},{at:iso(60),text:"Builder dispatched on Task 18000",sub:[{at:iso(55),text:"Spec read, 6 files in scope"},{at:iso(48),text:"Build green"},{at:iso(40),text:"Filtered tests 18/22 pass"},{at:iso(35),text:"All 22 filtered tests pass"}]},{at:iso(30),text:"Refuter ACCEPT on Task 18000"},{at:iso(50),text:"Committed 581a23a31"},{at:iso(72),text:"Builder dispatched on Task 18001",card:"c2"}]},
  {id:"2026-10-19-acmeapp-dashboard", ado:"contoso/AcmeApp", title:"Dashboard times", ticket:"17979", branch:"feature/17979-dashboard-times", status:"Done", completed:iso(15), pr:{id:6238, url:"https://dev.azure.com/contoso/AcmeApp/_git/AcmeApp/pullrequest/6238", status:"draft"}, started:iso(300), updated:iso(20), now:"Pre-PR review, light tier",
   events:[{at:iso(200),text:"Refuter REWORK: missing AM/PM on tooltip"},{at:iso(100),text:"Builder pushed fix"}]},
  // Absolute dates for the Time page: its dispatches make the agent spans on Oct 14 and Oct 19.
  {id:"2026-10-14-acmeapp-peer-review", ado:"contoso/AcmeApp", title:"Peer review: fee rounding", ticket:"18004", branch:"review/6250-fix", status:"Done", completed:"2026-10-19T15:00:00-04:00", started:"2026-10-14T09:30:00-04:00", updated:"2026-10-19T15:00:00-04:00", now:"Fixes pushed",
   events:[{at:"2026-10-14T09:40:00-04:00",text:"Builder dispatched on #18004 tests",card:"c7"},{at:"2026-10-14T11:05:00-04:00",text:"Refuter ACCEPT on #18004 tests",card:"c7"},
     {at:"2026-10-19T13:10:00-04:00",text:"Builder dispatched on #18004 fixes",card:"c6"},{at:"2026-10-19T14:50:00-04:00",text:"Refuter ACCEPT on #18004 fixes",card:"c6"},{at:"2026-10-19T15:00:00-04:00",text:"Committed 4be1c2a90"}]}
 ,
  // A session on another tracker: `links` builds its ticket links, `github` builds report file links, and its PR is on github.com.
  {id:"2026-10-19-widgets-export", title:"CSV export for widgets", ticket:"WID-42", github:"example/widgets", links:{ticket:"https://github.com/example/widgets/issues/{id}"}, branch:"feature/wid-42-csv-export", status:"review", started:iso(70), updated:iso(6), pr:{id:318, url:"https://github.com/example/widgets/pull/318", status:"open"},
   events:[{at:iso(65),text:"Spec written for 1 task"},{at:iso(50),text:"Builder dispatched on WID-42",card:"c8",sub:[{at:iso(38),text:"check-in: 5 of 12 tests written"},{at:iso(26),text:"check-in: streaming works, memory check next"}]},{at:iso(12),text:"PR opened"}],
   report:{at:iso(8), commit:"9c4e21b7a8034f1d2e6c90b1f7a3d5e2c8b4a109", base:"4b1d90e3f2a8c7b6d5e4f3a2b1c0d9e8f7a6b5c4",
    summary:"Added streaming CSV export for widget catalogs with spreadsheet formula neutralization and header validation.",
    items:[
     {title:"Add CSV column header order", ids:["WID-42"], risk:"low",
      why:"Column order only affects display layout in exported files.",
      happened:"The export endpoint needed a stable, documented set of columns rather than object key iteration order.",
      change:"Defined EXPORT_COLUMNS in formatHeader() so every export writes the same five columns.",
      code:[{file:"src/export/csv.js", lines:"4-10", method:"formatHeader()",
       after:"const EXPORT_COLUMNS = [\"sku\", \"name\", \"category\", \"price\", \"updatedAt\"];\nexport function formatHeader() {\n  return EXPORT_COLUMNS.join(\",\");\n}"}],
      tests:["test_csv_header_order"]},
     {title:"Neutralize spreadsheet formula prefixes in exported cells", ids:["WID-42"], risk:"high",
      why:"Untrusted widget names starting with =, +, - or @ execute as formulas when opened in spreadsheet software.",
      happened:"formatCell() quoted commas and quotes but passed leading formula characters through unchanged.",
      change:"Updated escapeCell() to prefix cells starting with =, +, -, @ or tab with a single quote before CSV quoting.",
      code:[{file:"src/export/csv.js", lines:"18-31", method:"escapeCell()",
       before:"export function escapeCell(value) {\n  const text = String(value ?? \"\");\n  return /[\",\\r\\n]/.test(text) ? `\"${text.replace(/\"/g, '\"\"')}\"` : text;\n}",
       after:"export function escapeCell(value) {\n  const raw = String(value ?? \"\");\n  const safe = /^[=+\\-@\\t\\r]/.test(raw) ? `'${raw}` : raw;\n  return /[\",\\r\\n]/.test(safe) ? `\"${safe.replace(/\"/g, '\"\"')}\"` : safe;\n}"}],
      tests:["test_escape_formula_prefixes", "test_escape_embedded_quotes_and_newlines"],
      open:"Existing scheduled exports created before this deploy are not retroactively rewritten."},
     {title:"Stream rows in batches to cap memory on large catalogs", ids:["WID-42"], risk:"medium",
      why:"Loading a full 100k-widget catalog into one string risked out-of-memory errors under concurrent exports.",
      happened:"exportCatalog() collected every row in an array before calling join().",
      change:"Changed exportCatalog() to fetch 500-row pages by cursor and write each chunk directly to the response stream.",
      code:[{file:"src/export/stream.js", lines:"22-40", method:"exportCatalog()",
       before:"const rows = await repo.listAll(tenantId);\nres.end([formatHeader(), ...rows.map(formatRow)].join(\"\\n\"));",
       after:"res.write(formatHeader() + \"\\n\");\nfor await (const page of repo.paginate(tenantId, 500)) {\n  res.write(page.map(formatRow).join(\"\\n\") + \"\\n\");\n}\nres.end();"}],
      tests:["test_stream_multiple_pages", "test_stream_empty_catalog"]}
    ],
    undescribed:["src/export/index.js", "docs/export.md", "docs/images/export-menu.png", "CHANGELOG.md", "tests/export/csv.test.js", "tests/export/stream.test.js", "tests/export/header.test.js", "tests/fixtures/widgets-small.json",
     "tests/fixtures/widgets-formulas.json", "tests/fixtures/widgets-quotes.json", "tests/fixtures/widgets-empty.json", "tests/helpers/read-csv.js", "tests/helpers/fake-repo.js", "package.json"],
    checked:["npm test: 12/12 export tests pass", "Manual check with 25,000 synthetic widgets stayed under 35 MB RSS"],
    notRun:["End-to-end download test against staging S3 archive"]}},
  // A build sprint with its clock running, and a finished bug hunt (no requirements to meet).
  {id:"2026-10-19-parcel-tracker-sprint", title:"Parcel tracker API", branch:"sprint/parcel-tracker", status:"building", started:iso(18.5), updated:iso(1), now:"S2: late parcel report",
   events:[{at:iso(17),text:"Requirements agreed"},{at:iso(9),text:"Core complete"},{at:iso(4),text:"A late parcel counted as delivered"}],
   sprint:{kind:"build", clock:60, start:iso(18.5), deadline:iso(-41.5), coreComplete:iso(9),
    acs:[{id:"AC-1",text:"Register a parcel with a sender and an address",status:"met"},{id:"AC-2",text:"Each scan adds a dated step to the parcel's history",status:"met"},{id:"AC-3",text:"List the parcels that are past their promised date",status:"not met"}],
    tests:{passed:21,total:23}, hidden:{found:3,total:5},
    catches:[{at:iso(12),title:"Two scans in one second were stored in the wrong order",detail:"The history sorted by time alone.",caughtBy:"The history test",fix:"Sort by time, then by scan number.",guard:"test_ac2_same_second_scans_keep_their_order"},
     {at:iso(4),title:"A late parcel counted as delivered",detail:"The report read the last step's date, not its kind."}]}},
  {id:"2026-10-19-ledger-bug-hunt", title:"Bug hunt in the ledger service", status:"Done", started:iso(130), updated:iso(78), completed:iso(78), now:"1 bug fixed",
   events:[{at:iso(110),text:"Rounding lost a cent on split payments"},{at:iso(78),text:"Hunt finished"}],
   sprint:{kind:"bug-hunt", clock:60, start:iso(130), deadline:iso(70), tests:{passed:44,total:44},
    catches:[{at:iso(110),title:"Rounding lost a cent on split payments",detail:"Each share was rounded down.",caughtBy:"A new test over 1,000 random splits",fix:"The last share takes the remainder.",guard:"test_split_shares_add_up"}]}}
 ],
 cards: [
  {id:"c1", session:"2026-10-19-acmeapp-search", order:1, ticket:"17983", task:"18000", kind:"Task", title:"Customer results as cards", agent:"builder (opus)", tokens:"182k", commit:"5a7f13d4b", stages:st(["Spec","done"],["Build","done"],["Refute","done"],["Commit","done"]), updated:iso(30)},
  {id:"c2", session:"2026-10-19-acmeapp-search", order:2, ticket:"17983", task:"18001", kind:"Task", title:"Reservations, invoices, employees and classes", agent:"builder (opus)", stages:st(["Spec","done"],["Build","active",72],["Refute","pending"],["Commit","pending"]), note:"Running filtered tests", updated:iso(2), progress:[{at:iso(70),text:"spec read, 7 files in scope"},{at:iso(41),text:"build green"},{at:iso(22),text:"filtered tests 31/40 pass"},{at:iso(6),text:"mutation check: InvoiceSearch tenant guard caught"}]},
  {id:"c3", session:"2026-10-19-acmeapp-dashboard", order:1, ticket:"17979", task:"17980", kind:"Task", title:"Show dashboard times in facility time zone", stages:st(["Spec","done"],["Build","done"],["Refute","rework"],["Commit","pending"]), note:"REWORK: tooltip shows 24-hour time", updated:iso(20)}
  ,{id:"c4", session:"2026-10-19-acmeapp-search", order:3, ticket:"17983", task:"18002", kind:"Task", title:"Docs map update", stages:st(["Spec","done"],["Build","pending"]), updated:iso(5)}
  ,{id:"c5", session:"2026-10-19-acmeapp-search", order:4, ticket:"17983", task:"18003", kind:"Bug", title:"Phone search misses extensions", stages:{spec:"done", build:"active", refute:"pending"}, updated:iso(4)}
  ,{id:"c6", session:"2026-10-14-acmeapp-peer-review", order:2, ticket:"18004", kind:"Task", title:"Fee rounding fixes", stages:st(["Build","done"],["Refute","done"]), updated:"2026-10-19T14:50:00-04:00", progress:[{at:"2026-10-19T13:25:00-04:00",text:"spec read, 3 files in scope"},{at:"2026-10-19T14:05:00-04:00",text:"filtered tests 12/12 pass"}]}
  ,{id:"c7", session:"2026-10-14-acmeapp-peer-review", order:1, ticket:"18004", kind:"Task", title:"Fee rounding tests", stages:st(["Build","done"],["Refute","done"]), updated:"2026-10-14T11:05:00-04:00"}
  ,{id:"c8", session:"2026-10-19-widgets-export", order:1, ticket:"WID-42", kind:"Task", title:"Export widgets as CSV", agent:"builder", stages:st(["Build","done"],["Refute","done"],["PR","active",12]), updated:iso(6), progress:[{at:iso(45),text:"Build green"},{at:iso(30),text:"Filtered tests 12/12 pass"}]}
  ,{id:"2026-10-19-parcel-tracker-sprint-s1", session:"2026-10-19-parcel-tracker-sprint", order:1, task:"S1", kind:"Slice", title:"Register and scan parcels", stages:st(["Build","done"],["Review","done"]), updated:iso(9)}
  ,{id:"2026-10-19-parcel-tracker-sprint-s2", session:"2026-10-19-parcel-tracker-sprint", order:2, task:"S2", kind:"Slice", title:"Late parcel report", stages:st(["Build","active",8],["Review","pending"]), updated:iso(1)}
  ,{id:"2026-10-19-ledger-bug-hunt-b1", session:"2026-10-19-ledger-bug-hunt", order:1, task:"B1", kind:"Bug", title:"Split payments lose a cent", stages:st(["Fix","done"]), updated:iso(80)}
 ]};
// timeline/<date> docs as the sync writes them (EDT all October). Oct 19 mirrors the real day: three APP tickets across
// parallel sessions, an UNKNOWN stretch, a turn with no stop (16:30), an evening turn (UTC next day) and a 23:54 fragment.
{ const at = (d, hm) => `${d}T${hm}:00-04:00`;
  const turns = (d, list) => list.flatMap(([s, t, a, b]) => [{at:at(d,a), kind:"prompt", session:s, ticket:t}, {at:at(d,b), kind:"stop", session:s, ticket:t}]);
  const day = (d, events, extra = {}) => ({id:d, date:d, synced:at(d,"23:59"), tz:"-04:00", events, sessions:{a:{project:"AcmeApp"}, b:{project:"AcmeApp"}, c:{project:"AcmeApp", review:true}}, notes:{}, flags:{}, ...extra});
  const T = [["a","APP-17896","09:10","10:05"],["b","APP-17901","10:20","11:40"],["a","APP-17896","13:00","14:30"]], U = [["b","APP-17979","08:40","10:10"],["a","APP-17983","10:30","12:00"],["c","APP-18004","13:30","15:10"],["a","APP-17983","15:30","16:20"]];
  const d19 = "2026-10-19", e19 = [["08:05","prompt","sA","APP-17983"],["08:20","tool","sA","APP-17983"],["08:40","stop","sA","APP-17983"],["08:50","prompt","sB","APP-17979*"],["09:30","stop","sB","APP-17979"],
    ["09:35","prompt","sA","17983"],["10:10","agent","sA","APP-17983"],["10:20","stop","sA","17983"],["10:35","prompt","sD","UNKNOWN"],["10:52","stop","sD","UNKNOWN"],
    ["11:10","prompt","sB","APP-17979"],["11:40","notify","sB","APP-17979"],["11:58","stop","sB","APP-17979"],["13:00","prompt","sC","APP-18004"],["13:50","stop","sC","APP-18004"],
    ["14:05","prompt","sB","APP-17979"],["14:12","agent","sB","APP-17979"],["14:45","stop","sB","APP-17979"],["16:30","prompt","sA","APP-17983"],["16:50","tool","sA","APP-17983"],
    ["20:30","prompt","sE","APP-17983"],["21:05","stop","sE","APP-17983"],["23:54","prompt","sD","-"],["23:55","stop","sD","-"]].map(([hm, kind, session, ticket]) => ({at:at(d19,hm), kind, session, ticket}));
  S.timeline = [
    ...["2026-10-01","2026-10-02","2026-10-06","2026-10-08","2026-10-12","2026-10-13","2026-10-15"].map((d, i) => day(d, turns(d, i % 2 ? U : T))),
    day("2026-10-14", turns("2026-10-14", [["c","APP-18004","09:00","09:35"],["b","APP-17979","09:45","11:30"],["a","APP-17983","13:10","15:40"]])),
    day("2026-10-16", turns("2026-10-16", [["a","APP-17983","09:30","11:15"]])),
    day(d19, e19, {sessions:{sA:{project:"AcmeApp"}, sB:{project:"AcmeApp"}, sC:{project:"AcmeApp", review:true}, sD:{project:"orchestration"}, sE:{project:"AcmeApp"}},
      notes:{"APP-17983":"Header search: customer results as cards", "APP-17979":"Dashboard times in the facility time zone", "APP-18004":"Peer review: fee rounding fixes"},
      flags:{"APP-17979":{unplanned:true}}})];
}
const ops = {"==":(a,b)=>a===b, ">=":(a,b)=>a>=b, "<=":(a,b)=>a<=b};
const q = name => ({ w:[], orderBy(){return this;}, where(f,o,v){return {...this, w:[...this.w,[f,o,v]]};},
  onSnapshot(cb){ const r=(S[name]||[]).filter(x=>this.w.every(([f,o,v])=>ops[o](x[f],v))); setTimeout(()=>cb({docs:r.map(x=>({id:x.id,data:()=>x}))}),50); return ()=>{}; }});
window.claude = {use: async n => n==="db" ? {collection: q} : null};
// Hash flags (dev only): "leet" picks the 1337 skin, "stack" shows both sessions, "edit" turns on the first card's edit (pencil) button.
// The page itself reads "time", "time-week" or "time-month" plus an optional date, e.g. #leet-time-week-2026-10-14.
if (location.hash.includes("stack")) localStorage.setItem("board.shown", JSON.stringify(S.sessions.map(s => s.id))); else localStorage.removeItem("board.shown");
localStorage.setItem("board.skin", location.hash.includes("leet") ? "leet" : "sleek");
localStorage.setItem("board.layout", JSON.stringify({order:[], size:{}}));
localStorage.setItem("board.cardFold", JSON.stringify({c1:true, c4:true}));
localStorage.setItem("board.folded", JSON.stringify([]));
localStorage.setItem("board.barColor","#4fc3f7"); // custom, not the #79e36a default
{ const m = location.hash.match(/pal-([a-z]+)/); if (m) { localStorage.setItem("board.palette", m[1]); localStorage.removeItem("board.barColor"); } else localStorage.removeItem("board.palette"); }
localStorage.setItem("board.showDone","1");
if (location.hash.includes("prmode")) localStorage.setItem("board.doneWhen", "pr"); else localStorage.removeItem("board.doneWhen");
