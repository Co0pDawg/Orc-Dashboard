// The full-width session report page controller: renders into #report-view, patches live updates in place so scroll, focus
// and running motion stay, and handles the Back link, the risk strip and [data-subs] toggles (items, notes and sprint
// lists). Read-only: nothing here writes the db.
import {state} from "./state.js";
import {pageHash} from "./util.js";
import {$, today} from "./board.js";
import {reportPageHtml} from "./render/report.js";
import {startMotion, refreshMotion, stopMotion, resizeBox, jumpTo} from "./report-motion.js";

const view = $("report-view");
const R = {sid: "", html: "", fresh: true}; // fresh: this visit has not shown the session itself yet, only "Loading"
const active = () => document.body.dataset.view === "report";

const parse = html => { const t = document.createElement("template"); t.innerHTML = html; return t.content; };
const kind = n => n.nodeType === 1 ? `${n.localName}|${n.dataset.rpKey ?? n.classList[0] ?? ""}` : n.nodeName;
// Brings live from the HTML it was rendered from (was) to the new HTML (now), touching only what differs between the two.
// Children pair up by item key or class first, then by tag in order; so an unchanged node is never replaced.
function patch(live, was, now){
  if (was.isEqualNode(now)) return;
  if (now.nodeType === 3){ live.data = now.data; return; }
  if (now.nodeType === 1){
    for (const a of [...was.attributes]) if (!now.hasAttribute(a.name)) live.removeAttribute(a.name);
    for (const a of now.attributes) if (was.getAttribute(a.name) !== a.value) live.setAttribute(a.name, a.value);
  }
  const L = [...live.childNodes], W = [...was.childNodes], N = [...now.childNodes];
  if (L.length !== W.length){ live.replaceChildren(...N); return; }
  const free = new Set(W.keys()), pair = [];
  for (const same of [(a, b) => kind(a) === kind(b), (a, b) => a.nodeName === b.nodeName])
    N.forEach((n, i) => {
      if (pair[i] !== undefined) return;
      for (const j of free) if (same(W[j], n)){ pair[i] = j; free.delete(j); break; }
    });
  for (const j of free) L[j].remove();
  N.forEach((n, i) => {
    const el = pair[i] === undefined ? n : L[pair[i]];
    if (el !== n) patch(el, W[pair[i]], n);
    if (live.childNodes[i] !== el) live.insertBefore(el, live.childNodes[i] || null);
  });
}

/** Renders the session report page from state.sessions and state.cards; an update changes only the nodes that differ. */
export function renderReport(){
  if (!active()) return;
  const sess = state.sessions.find(s => s.id === R.sid) || null;
  const cards = sess ? state.cards.filter(c => c.session === sess.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) : [];
  const backHash = pageHash("board", state.dayPicked && state.day, today());
  const html = reportPageHtml({sess, cards, loaded: state.sessionsLoaded, leet: state.skin === "leet", backHash});
  if (html === R.html) return;
  const f = view.contains(document.activeElement) ? document.activeElement : null;
  if (R.fresh){
    view.innerHTML = html;
    if (f) view.querySelector(f.hasAttribute("data-report-back") ? "[data-report-back]" : "h1")?.focus({preventScroll: true});
  } else {
    // A node that had to move (an item whose risk changed) loses its focus and sideways scroll, so both are put back.
    const scrolled = [...view.querySelectorAll("pre")].filter(p => p.scrollLeft).map(p => [p, p.scrollLeft]);
    patch(view, parse(R.html), parse(html));
    for (const [p, x] of scrolled) if (p.scrollLeft !== x) p.scrollLeft = x;
    if (f?.isConnected && document.activeElement !== f) f.focus({preventScroll: true});
  }
  R.html = html;
  if (R.fresh && sess){ R.fresh = false; startMotion(view); } else refreshMotion();
}

/** Shows the report page for sid; scrolls to top and focuses h1 when entering the view or switching sessions. */
export function showReport(sid, entered = false){
  const opening = entered || R.sid !== sid;
  R.sid = sid;
  if (opening){ Object.assign(R, {html: "", fresh: true}); scrollTo(0, 0); }
  renderReport();
  if (opening) view.querySelector("h1")?.focus({preventScroll: true});
}

/** Ends the page's motion as it is left; returns its session id and whether focus was in the page. */
export function leaveReport(){
  stopMotion();
  return {sid: R.sid, focused: view.contains(document.activeElement)};
}
/** The session id of the report on screen. */
export const reportSid = () => R.sid;

/** Binds the report page's Back link, risk strip and [data-subs] toggles (items, notes and sprint lists). */
export function initReport(onBack){
  view.addEventListener("click", e => {
    const back = e.target.closest("[data-report-back]");
    if (back){
      e.preventDefault();
      try { location.hash = pageHash("board", state.dayPicked && state.day, today()); } catch {}
      onBack();
      return;
    }
    const jump = e.target.closest("[data-rp-jump]");
    if (jump){
      const item = view.querySelector(`.rp-item[data-rp-key="${CSS.escape(jump.dataset.rpJump)}"]`);
      if (item) jumpTo(item);
      return;
    }
    const m = e.target.closest("[data-subs]");
    if (m){
      state.subOpen.set(m.dataset.subs, m.getAttribute("aria-expanded") !== "true");
      const item = m.closest(".rp-item");
      if (item) resizeBox(item, renderReport); else renderReport();
    }
  });
}
