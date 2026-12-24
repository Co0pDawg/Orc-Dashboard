// The full-width session report page controller: renders into #report-view, preserves scroll/focus on live updates,
// and handles the Back link and [data-subs] toggles (notes and sprint lists). Read-only: nothing here writes the db.
import {state} from "./state.js";
import {pageHash} from "./util.js";
import {$, today} from "./board.js";
import {reportPageHtml} from "./render/report.js";

const view = $("report-view");
const R = {sid: "", html: ""};
const active = () => document.body.dataset.view === "report";

/** Renders the session report page from state.sessions and state.cards; skips unchanged HTML to keep scroll and focus. */
export function renderReport(){
  if (!active()) return;
  const sess = state.sessions.find(s => s.id === R.sid) || null;
  const cards = sess ? state.cards.filter(c => c.session === sess.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) : [];
  const backHash = pageHash("board", state.dayPicked && state.day, today());
  const html = reportPageHtml({sess, cards, loaded: state.sessionsLoaded, leet: state.skin === "leet", backHash});
  if (html === R.html) return;
  const sx = scrollX, sy = scrollY;
  const keepDetails = R.html !== "" && new Map([...view.querySelectorAll("details[data-rp-code]")].map(d => [d.dataset.rpCode, d.open]));
  const f = view.contains(document.activeElement) ? document.activeElement : null;
  const sub = f?.dataset?.subs, back = f?.hasAttribute?.("data-report-back"), h1 = f?.tagName === "H1";
  const sum = f?.tagName === "SUMMARY" ? f.parentElement?.dataset?.rpCode : null;
  R.html = html;
  view.innerHTML = html;
  if (keepDetails) view.querySelectorAll("details[data-rp-code]").forEach(d => { if (keepDetails.has(d.dataset.rpCode)) d.open = keepDetails.get(d.dataset.rpCode); });
  if (sub) view.querySelector(`[data-subs="${CSS.escape(sub)}"]`)?.focus({preventScroll: true});
  else if (sum != null) view.querySelector(`details[data-rp-code="${CSS.escape(sum)}"] > summary`)?.focus({preventScroll: true});
  else if (back) view.querySelector("[data-report-back]")?.focus({preventScroll: true});
  else if (h1) view.querySelector("h1")?.focus({preventScroll: true});
  if (scrollX !== sx || scrollY !== sy) scrollTo(sx, sy);
}

/** Shows the report page for sid; scrolls to top and focuses h1 when entering the view or switching sessions. */
export function showReport(sid, entered = false){
  const opening = entered || R.sid !== sid;
  R.sid = sid;
  if (opening) R.html = "";
  renderReport();
  if (opening){
    scrollTo(0, 0);
    view.querySelector("h1")?.focus({preventScroll: true});
  }
}

/** Binds the report page's Back link and [data-subs] toggles (notes and sprint lists). */
export function initReport(onBack){
  view.addEventListener("click", e => {
    const back = e.target.closest("[data-report-back]");
    if (back){
      e.preventDefault();
      try { location.hash = pageHash("board", state.dayPicked && state.day, today()); } catch {}
      onBack();
      return;
    }
    const m = e.target.closest("[data-subs]");
    if (m){
      const key = m.dataset.subs, open = m.getAttribute("aria-expanded") !== "true";
      state.subOpen.set(key, open);
      renderReport();
      view.querySelector(`[data-subs="${CSS.escape(key)}"]`)?.focus({preventScroll: true});
    }
  });
}
