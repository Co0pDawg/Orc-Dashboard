// The page's only entry: binds every controller, paints the empty state, then subscribes to the db (read-only).
// First: the partial fills the Settings menu before any module looks up its controls.
import "./partials/settings-menu.js";
import {state} from "./state.js";
import {saveSkin, saveShown} from "./prefs.js";
import {$, toggle, render, fitCols, startBoard, setDay, today, visible, doneOnDay, say} from "./board.js";
import {hashDay, hashReport, hashTime, isReportHash, rollHash, pageHash, t12} from "./util.js";
import {createConn, connText, showNotice} from "./conn.js";
import {snapDocs, prunedShown} from "./model.js";
import {renderChooser, renderTokens, initChooser, openSearch} from "./chooser.js";
import {keepOpened} from "./search.js";
import {initLayoutEdit} from "./layout-edit.js";
import {initSettings} from "./settings.js";
import {initTime, showTime, renderTime} from "./time/controller.js";
import {initReport, showReport, renderReport, leaveReport, reportSid} from "./report-view.js";
import {switchPage, switching} from "./report-motion.js";
import {initTour, autoTour} from "./tour-ui.js";

function applySkin(){
  const skin = state.skin;
  document.body.classList.toggle("leet", skin === "leet");
  document.body.classList.toggle("sleek", skin !== "leet");
  toggle.checked = skin === "leet";
  $("lbl-sleek").classList.toggle("on", skin !== "leet");
  $("lbl-leet").classList.toggle("on", skin === "leet");
  renderChooser(); render(); renderTime(); renderReport();
}

// Report is "#report=<encoded session id>", parsed first and anchored at the start (ids carry dates and can contain "time").
// Board is "#board" or no hash (today) or "#board-yyyy-MM-dd"; Time is "#time", "#time-week" or "#time-month", optionally
// followed by "-yyyy-MM-dd". A Time hash without a date keeps the shared day. Dev preview flags (leet, pal-<id>, stack, ...)
// may share the hash, so tokens are found anywhere in it.
let boardY = 0; // where the board was scrolled when a report opened
function route(){
  const h = location.hash, prev = document.body.dataset.view, rep = hashReport(h);
  // Kept per history entry. A report opens at its top: restoring its old place on Forward would scroll the board first, and boardY with it.
  history.scrollRestoration = rep ? "manual" : "auto";
  if (rep){
    // Opening a report keeps the viewer's day untouched; on a direct cold load, seed today so Back and tokens work.
    if (!state.day) setDay(today());
    if (prev === "board") boardY = scrollY;
    document.body.dataset.view = "report";
    document.querySelectorAll("[data-go]").forEach(b => b.removeAttribute("aria-current"));
    showReport(rep, prev !== "report");
    return;
  }
  const range = hashTime(h), time = !!range, left = prev === "report" ? leaveReport() : null;
  // A dated hash picks the day; plain "#board" is today; plain "#time" keeps the shared day (today on a fresh load).
  setDay(hashDay(h) || (time && state.day) || today());
  // An opened search result stays pinned only while the Board stays on its day (its own hash write lands here too).
  if (time || !keepOpened(state.opened, state.day, state.shown)) state.opened = null;
  document.body.dataset.view = time ? "time" : "board";
  document.querySelectorAll("[data-go]").forEach(b => { if ((b.dataset.go === "time") === time) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  // Time may have moved the day, and the stack's logs cannot be measured behind Time, so the board renders on the way back.
  if (time){ showTime(range, state.day); return; }
  renderChooser(); render();
  if (!left) return;
  // Back from a report: to the same place on the board, on the link that opened it.
  scrollTo(0, boardY); boardY = 0;
  if (left.focused) document.querySelector(`.sess[data-sid="${CSS.escape(left.sid)}"] [data-report-link]`)?.focus({preventScroll: true});
  // The first-visit tour never starts over a report, so it gets its chance here; before the sessions load, their snapshot starts it.
  if (state.sessionsLoaded) setTimeout(autoTour, 400);
}
// Every page change by the viewer comes here: between the Board and a report the session's header grows into the page, or
// the page shrinks back. While a switch waits for its frame, a second one is dropped: route() reads the address when it runs.
function go(){
  if (switching()) return;
  const h = location.hash, prev = document.body.dataset.view, rep = hashReport(h);
  if (prev === "board" && rep) switchPage(rep, true, route);
  else if (prev === "report" && !rep && !hashTime(h)) switchPage(reportSid(), false, route);
  else route();
}
// A viewer who never picked a day follows today: at midnight the hash's old date (Time writes one) moves to today too.
// A report hash is left alone, since rewriting the date in its session id would point the URL at another session.
function rollDay(){
  if (state.dayPicked || state.day === today()) return;
  if (isReportHash(location.hash) && document.body.dataset.view === "report"){ setDay(today()); renderTokens(); return; }
  const next = rollHash(location.hash, today());
  if (next) try { location.hash = next; } catch {}
  setDay(today()); route();
}

// Every subscription reports here: a failed load or dropped stream shows the notice (announced once), a good load hides it.
state.conn = createConn((down, lastOk) => {
  showNotice($("conn"), down, connText(lastOk, t12));
  say(down ? connText(lastOk, t12) : "Board server reachable again.");
});
// window.claude.use("db") resolves after first paint, so the empty state renders before any data arrives.
async function boot(){
  state.db = await (window.claude?.use?.("db") ?? null);
  if (!state.db){ state.sessionsLoaded = true; renderReport(); autoTour(); return; }
  state.db.collection("sessions").orderBy("updated", "desc").onSnapshot(snap => {
    state.sessionsLoaded = true;
    state.conn.ok("sessions");
    state.sessions = snapDocs(snap);
    const keep = prunedShown(state.shown, state.sessions);
    if (keep.length !== state.shown.length){ state.shown = keep; saveShown(state.shown); }
    renderChooser(); render(); renderTime(); renderReport();
  }, () => state.conn.fail("sessions"));
  // Progress lines arrive often: the chips re-render only when the day's chip set changes, so a focused chip keeps focus.
  const chipKey = () => visible().map(s => s.id).join() + "|" + doneOnDay();
  state.db.collection("cards").onSnapshot(snap => {
    state.conn.ok("cards");
    const before = chipKey();
    state.cards = snapDocs(snap).map(d => ({_id: d.id, ...d.data}));
    if (chipKey() !== before) renderChooser(); else renderTokens();
    render(); renderTime(); renderReport();
    // ponytail: a short wait lets the per-session card subscriptions paint before the first-visit tour looks for targets.
    setTimeout(autoTour, 400);
  }, () => state.conn.fail("cards"));
  try { route(); } catch (err){ console.error("Orc-istrator: route", err); }
}

initChooser();
startBoard();
toggle.addEventListener("change", () => { state.skin = toggle.checked ? "leet" : "sleek"; saveSkin(state.skin); applySkin(); });
initLayoutEdit();
initSettings();
initTime();
initReport(go);
initTour();
document.querySelector(".views").addEventListener("click", e => {
  const b = e.target.closest("[data-go]"); if (!b) return;
  try { location.hash = pageHash(b.dataset.go, state.dayPicked && state.day, today()); } catch {}
  go();
});
// A session's Report link sets the hash itself: followed natively it would resolve against a <base> and leave the page.
$("stack").addEventListener("click", e => {
  const a = e.target.closest("[data-report-link]"); if (!a || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  try { location.hash = a.getAttribute("href"); } catch {}
  go();
});
addEventListener("hashchange", go);
// "/" jumps to session search unless the viewer is typing somewhere already.
addEventListener("keydown", e => {
  if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || document.body.dataset.view !== "board" || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
  e.preventDefault(); openSearch();
});
setInterval(rollDay, 30000);
// A failed first route must not stop the skin, the columns or the db subscription.
try { route(); } catch (err){ console.error("Orc-istrator: route", err); }
applySkin();
fitCols();
boot();
