// The full-width session report page controller: renders into #report-view, patches live updates in place so scroll, focus
// and running motion stay, and handles the Back link, the risk strip and [data-subs] toggles (items, notes and sprint
// lists). Read-only: nothing here writes the db.
import {state} from "./state.js";
import {pageHash} from "./util.js";
import {$, today} from "./board.js";
import {reportOf, renamedKeys} from "./model.js";
import {reportPageHtml} from "./render/report.js";
import {startMotion, refreshMotion, stopMotion, resizeBox, jumpTo} from "./report-motion.js";

const view = $("report-view");
// fresh: this visit has not shown the session itself yet, only "Loading". items: those of the last readable report.
const R = {sid: "", html: "", fresh: true, items: []};
const active = () => document.body.dataset.view === "report";

const parse = html => { const t = document.createElement("template"); t.innerHTML = html; return t.content; };
// What makes two nodes the same one: an item's key, a list row's words, a code place's or a code box's heading, else the tag and first class.
const keyOf = n => n.dataset?.rpKey ?? n.dataset?.rpJump;
const kind = n => n.nodeType === 1 ? `${n.localName}|${keyOf(n) ?? (n.localName === "li" ? n.textContent : n.matches(".rp-code-entry,.rp-pane") ? n.firstChild.textContent : n.classList[0] ?? "")}` : n.nodeName;
// Left-over nodes of one tag pair up in order, but an item only with itself renamed or given other ids.
const near = (a, b) => {
  if (a.nodeName !== b.nodeName || !keyOf(a) !== !keyOf(b)) return false;
  if (!keyOf(a)) return true;
  const [t, ids] = JSON.parse(keyOf(a)), [t2, ids2] = JSON.parse(keyOf(b));
  return t === t2 || ids.length > 0 && ids.join("\n") === ids2.join("\n");
};
// Brings live from the HTML it was rendered from (was) to the new HTML (now), touching only what differs between the two.
// So an unchanged node is never replaced, and what a reader has under it stays.
function patch(live, was, now){
  if (was.isEqualNode(now)) return;
  // The 30 s tick (board.js) has moved a clock on since it was rendered, so a clock is compared with what it shows.
  if (was.nodeType === 1 && was.matches("[data-since],[data-until],[data-sprint-start]")) was = live.cloneNode(true);
  if (now.nodeType === 3){ live.data = now.data; return; }
  if (now.nodeType === 1){
    for (const a of [...was.attributes]) if (!now.hasAttribute(a.name)) live.removeAttribute(a.name);
    for (const a of now.attributes) if (was.getAttribute(a.name) !== a.value) live.setAttribute(a.name, a.value);
  }
  const L = [...live.childNodes], W = [...was.childNodes], N = [...now.childNodes];
  if (L.length !== W.length){ live.replaceChildren(...N); return; }
  const free = new Set(W.keys()), pair = [], was1 = W.map(kind), now1 = N.map(kind);
  for (const same of [(j, i) => was1[j] === now1[i], (j, i) => near(W[j], N[i])])
    N.forEach((n, i) => {
      if (pair[i] !== undefined) return;
      for (const j of free) if (same(j, i)){ pair[i] = j; free.delete(j); break; }
    });
  for (const j of free) L[j].remove();
  N.forEach((n, i) => {
    const el = pair[i] === undefined ? n : L[pair[i]];
    if (el !== n) patch(el, W[pair[i]], n);
    if (live.childNodes[i] !== el) live.insertBefore(el, live.childNodes[i] || null);
  });
}

const visible = el => !!el && el.getClientRects().length > 0; // false for a removed element and for one in a closed item
const SPOTS = ".rp-head,.rp-sec > h2,.rp-summary,.rp-item-head,.rp-part,.rp-code-entry,.rp-undesc h3,.rp-list > li,.lt-row";
// Notes what is being read (the block at the reading marker's line, then what follows it) and returns a function that
// scrolls it back to the same place on screen, so an item re-rated or text grown above it never carries the page away.
// The browser's own anchoring, which keeps the place when the window is resized, is off meanwhile: only one may move the page.
function holdPlace(){
  if (!scrollY) return () => {};
  // By height on the screen, not document order: text and code sit side by side.
  const spots = [...view.querySelectorAll(SPOTS)].filter(visible).map(el => [el, el.getBoundingClientRect().top]).sort((a, b) => a[1] - b[1]);
  const at = Math.max(0, spots.findLastIndex(([, top]) => top <= innerHeight * .4)), order = [...spots.slice(at), ...spots.slice(0, at).reverse()];
  view.style.overflowAnchor = "none";
  return () => {
    const [el, top] = order.find(([el]) => visible(el)) || [], by = el ? el.getBoundingClientRect().top - top : 0;
    if (Math.abs(by) >= 1) scrollBy({top: by, behavior: "instant"});
    requestAnimationFrame(() => { view.style.overflowAnchor = ""; });
  };
}

/** Renders the session report page from state.sessions and state.cards; an update changes only the nodes that differ, and hold keeps what is being read in place. */
export function renderReport(hold = true){
  if (!active()) return;
  const sess = state.sessions.find(s => s.id === R.sid) || null;
  const cards = sess ? state.cards.filter(c => c.session === sess.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) : [];
  const backHash = pageHash("board", state.dayPicked && state.day, today());
  const items = reportOf(sess?.data)?.items, sub = k => `${R.sid}|item|${k}`;
  if (items){
    // Low starts closed, but an item re-rated to low while it is on screen open stays open.
    const open = new Set(R.items.filter(it => it.risk !== "low").map(it => it.key));
    const moved = renamedKeys(R.items.map(it => it.key), items.map(it => it.key));
    // An item given another title or other ids has a new key; what the viewer opened or closed goes with it.
    for (const [a, b] of moved){
      if (state.subOpen.has(sub(a))){ state.subOpen.set(sub(b), state.subOpen.get(sub(a))); state.subOpen.delete(sub(a)); }
      if (open.has(a)) open.add(b);
    }
    for (const it of items) if (it.risk === "low" && open.has(it.key) && !state.subOpen.has(sub(it.key))) state.subOpen.set(sub(it.key), true);
    R.items = items;
  }
  const html = reportPageHtml({sess, cards, loaded: state.sessionsLoaded, leet: state.skin === "leet", backHash});
  if (html === R.html) return;
  const f = view.contains(document.activeElement) ? document.activeElement : null, item = f?.closest(".rp-item");
  if (R.fresh){
    view.innerHTML = html;
    if (f) view.querySelector(f.hasAttribute("data-report-back") ? "[data-report-back]" : "h1")?.focus({preventScroll: true});
  } else {
    // A node that had to move (an item whose risk changed) loses its focus and sideways scroll, so both are put back.
    const back = hold ? holdPlace() : null;
    const scrolled = [...view.querySelectorAll("pre")].filter(p => p.scrollLeft).map(p => [p, p.scrollLeft]);
    patch(view, parse(R.html), parse(html));
    for (const [p, x] of scrolled) if (p.scrollLeft !== x) p.scrollLeft = x;
    back?.();
    // When what had focus is hidden or gone, its item's header takes it, else the title, so a keyboard keeps its place in the page.
    const to = f && [f, item?.querySelector(".rp-toggle"), view.querySelector("h1")].find(visible);
    if (to && document.activeElement !== to) to.focus({preventScroll: true});
  }
  R.html = html;
  if (R.fresh && sess){ R.fresh = false; startMotion(view); } else refreshMotion();
}

/** Shows the report page for sid; scrolls to top and focuses h1 when entering the view or switching sessions. */
export function showReport(sid, entered = false){
  const opening = entered || R.sid !== sid;
  R.sid = sid;
  if (opening){ Object.assign(R, {html: "", fresh: true, items: []}); scrollTo(0, 0); }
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
      // The clicked control is what must stay put here, and it does: everything it changes is below it.
      if (item) resizeBox(item, () => renderReport(false)); else renderReport(false);
    }
  });
}
