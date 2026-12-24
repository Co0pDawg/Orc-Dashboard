// Motion for the session report page (js/report-view.js calls it; the skins' looks are in css/sleek.css and css/leet.css).
// The page is complete as rendered: only this module hides or dims anything, by data-rp-* attributes the CSS acts on, and
// stopMotion() takes every one of them off. Under prefers-reduced-motion none of it starts.
const MS = 280, LEAD = 200; // one move, and how long the items wait while the header grows into the page
const calm = matchMedia("(prefers-reduced-motion:reduce)");
const M = {view: null, off: null, sizes: null, raf: 0, last: 0, lead: 0, stepped: false, rows: [], tops: [], height: 0, stale: true, drawn: 0, done: false};
const skinVar = (el, name) => getComputedStyle(el).getPropertyValue(name).trim();
const queue = () => { if (M.view && !M.raf) M.raf = requestAnimationFrame(frame); };
const guard = fn => { try { fn(); } catch (err){ console.error("Orc-istrator: report motion", err); stopMotion(); } };

/** Starts the page's motion after its first render with content: the strip fills, items rise as they scroll in, the timeline draws. */
export function startMotion(view){
  stopMotion();
  if (calm.matches) return;
  guard(() => {
    Object.assign(M, {view, off: new AbortController(), last: 0, drawn: 0, done: false, rows: [], stepped: skinVar(view, "--rp-stepped") === "1"});
    const on = {signal: M.off.signal, passive: true};
    addEventListener("scroll", queue, on);
    addEventListener("resize", queue, on);
    view.addEventListener("animationend", settle, on);
    M.sizes = new ResizeObserver(() => { M.stale = true; queue(); });
    M.sizes.observe(view);
    view.style.setProperty("--rp-lead", M.lead + "ms");
    view.querySelectorAll(".rp-seg").forEach((el, i) => enter(el, i));
    view.querySelectorAll(".rp-item").forEach(el => { el.dataset.rpWait = ""; });
    refreshMotion();
    frame(performance.now());
  });
}

/** After a live update: nothing replays. New timeline moments past the drawn line wait for it, until it has reached the end once. */
export function refreshMotion(){
  if (!M.view) return;
  guard(() => {
    const known = new Set(M.rows), rows = [...M.view.querySelectorAll(".lt-full .lt-row")];
    const lit = rows.findLastIndex(r => known.has(r) && !r.hasAttribute("data-rp-dim"));
    rows.forEach((r, i) => { if (i > lit && !M.done) r.dataset.rpDim = ""; else r.removeAttribute("data-rp-dim"); });
    const rail = M.view.querySelector(".rp-prog");
    if (rail) rail.hidden = false;
    Object.assign(M, {rows, stale: true});
    M.stepped = skinVar(M.view, "--rp-stepped") === "1";
    queue();
  });
}

/** Stops all of it and shows everything: on leaving the page, on an error, and when reduced motion is switched on. */
export function stopMotion(){
  const {view, off, sizes, raf} = M;
  Object.assign(M, {view: null, off: null, sizes: null, raf: 0, rows: [], tops: []});
  off?.abort(); sizes?.disconnect(); cancelAnimationFrame(raf);
  if (!view) return;
  for (const a of ["data-rp-wait", "data-rp-in", "data-rp-dim"]) view.querySelectorAll(`[${a}]`).forEach(el => el.removeAttribute(a));
  view.querySelectorAll(".lt-line").forEach(el => { el.style.transform = ""; });
  view.querySelectorAll(".rp-prog").forEach(el => { el.hidden = true; });
}
calm.addEventListener("change", stopMotion);

function enter(el, order){ el.style.setProperty("--rp-i", order); el.dataset.rpIn = ""; }
// The attribute goes once its animations end, so a later skin switch or a moved node cannot play them again.
function settle(e){
  const el = e.target.closest?.("[data-rp-in]");
  if (el && el.getAnimations({subtree: true}).every(a => !(a instanceof CSSAnimation) || a.playState === "finished")) el.removeAttribute("data-rp-in");
}

// One pass per animation frame while the page scrolls or the line is still drawing; it reads the layout first, then writes.
function frame(now){
  M.raf = 0;
  if (M.view) guard(() => {
    const view = M.view, h = innerHeight, left = Math.max(0, document.documentElement.scrollHeight - h - scrollY);
    // A height on the screen that slides to its bottom edge over the last stretch of scroll, so the end is always reached.
    const reach = share => h * share + Math.max(0, h * (1 - share) - left);
    const items = [...view.querySelectorAll(".rp-item")], boxes = items.map(el => el.getBoundingClientRect());
    const rail = view.querySelector(".lt-rail"), railTop = rail ? rail.getBoundingClientRect().top : 0;
    if (rail && M.stale) measure(rail, railTop);
    M.stale = false;

    const shown = items.filter((el, i) => el.hasAttribute("data-rp-wait") && boxes[i].top < reach(.92));
    let order = 0;
    for (const el of shown){
      el.removeAttribute("data-rp-wait");
      if (boxes[items.indexOf(el)].bottom > 0) enter(el, order++);
    }
    const read = reach(.4);
    view.querySelectorAll(".rp-prog > i").forEach((el, i) => {
      const b = boxes[i]; if (!b) return;
      const part = Math.min(1, Math.max(0, (read - b.top) / b.height)), next = boxes[i + 1];
      el.firstElementChild.style.transform = `scaleY(${part})`;
      el.toggleAttribute("data-on", part > 0 && (next ? read < next.top : part < 1));
    });
    if (rail) draw(rail, Math.min(M.height, reach(.75) - railTop), now);
  });
}
function measure(rail, railTop){
  M.tops = M.rows.map(r => r.getBoundingClientRect().top - railTop);
  M.height = rail.offsetHeight;
  // Lit moments stay under the line when rows above them grow or notes open.
  const lit = M.rows.findLastIndex(r => !r.hasAttribute("data-rp-dim"));
  if (lit >= 0) M.drawn = Math.max(M.drawn, M.tops[lit]);
}
// The line eases toward its target and never goes back up; each marker lights as the line passes it.
function draw(rail, target, now){
  const dt = Math.min(50, Math.max(8, now - M.last || 0)), gap = target - M.drawn;
  M.last = now;
  if (gap > 0) M.drawn = gap < 1 ? target : M.drawn + gap * (1 - Math.exp(-dt / 70));
  let at = 0;
  M.rows.forEach((r, i) => { if (M.tops[i] <= M.drawn){ at = M.tops[i]; r.removeAttribute("data-rp-dim"); } });
  M.done ||= M.drawn >= M.height;
  rail.querySelector(".lt-line").style.transform = `scaleY(${M.done ? 1 : (M.stepped ? at : M.drawn) / M.height})`;
  if (gap >= 1 && !M.done) queue();
}

const sizing = new WeakMap(); // box -> its running height animation
/** Runs change (which opens or closes box) and animates box from its height on screen to its new one. */
export function resizeBox(box, change){
  if (calm.matches) return change();
  const from = box.getBoundingClientRect().height;
  sizing.get(box)?.cancel();
  delete box.dataset.rpSize;
  change();
  const to = box.getBoundingClientRect().height;
  box.dataset.rpSize = "";
  const a = box.animate({height: [from + "px", to + "px"]}, {duration: MS - 40, easing: skinVar(box, "--rp-ease") || "ease"});
  sizing.set(box, a);
  a.onfinish = a.oncancel = () => { if (sizing.get(box) === a) delete box.dataset.rpSize; };
}

let hit = 0;
/** Scrolls to an item, moves focus to its header and marks it briefly. */
export function jumpTo(item){
  const by = item.getBoundingClientRect().top - 16, near = 260, jump = calm.matches || skinVar(item, "--rp-stepped") === "1";
  // Far away it cuts to just short of the item and glides the rest, so a long report never scrolls for seconds.
  if (!jump && Math.abs(by) > near) scrollBy({top: by - Math.sign(by) * near, behavior: "instant"});
  scrollTo({top: scrollY + item.getBoundingClientRect().top - 16, behavior: jump ? "instant" : "smooth"});
  item.querySelector(".rp-toggle")?.focus({preventScroll: true});
  clearTimeout(hit);
  document.querySelectorAll("[data-rp-hit]").forEach(el => el.removeAttribute("data-rp-hit"));
  item.dataset.rpHit = "";
  hit = setTimeout(() => item.removeAttribute("data-rp-hit"), 1200);
}

let pending = false, moving = null, named = [];
/** True between a page switch being asked for and its new page being drawn. */
export const switching = () => pending;
// The box and title a view transition carries from one page to the other; one scrolled off screen is left out.
function nameEnds(box){
  for (const el of named) el.style.viewTransitionName = "";
  named = [];
  [[box, "rp-page"], [box?.querySelector("h1"), "rp-title"]].forEach(([el, name]) => {
    const r = el?.getBoundingClientRect();
    if (r && r.width && r.bottom > 0 && r.top < innerHeight){ el.style.viewTransitionName = name; named.push(el); }
  });
  return named.length > 0;
}
/**
 * Runs run (the page switch) while session sid's header on the board grows into the report page, or the page shrinks back.
 * run must read the current address itself: it runs a frame later, and a second click until then is dropped by switching().
 */
export function switchPage(sid, opens, run){
  const page = document.getElementById("report-view"), root = document.documentElement;
  const head = () => document.querySelector(`.sess[data-sid="${CSS.escape(sid)}"] .shead`);
  moving?.skipTransition();
  if (calm.matches || document.hidden || !document.startViewTransition || !nameEnds(opens ? head() : page)) return run();
  // The transition's layers hang off <html>, above the skin class, so they get the skin's timings from here. Going back,
  // the page stays in view while it shrinks and gives way to the header late.
  const timing = {"--rp-ease": "--rp-ease", "--rp-fade": "--rp-fade", "--rp-swap": opens ? "--rp-fade" : "--rp-fade-late"};
  for (const [v, from] of Object.entries(timing)) root.style.setProperty(v, skinVar(page, from));
  const swap = () => {
    pending = false; M.lead = LEAD;
    try { run(); nameEnds(opens ? page : head()); } catch (err){ console.error("Orc-istrator: page switch", err); }
    M.lead = 0;
  };
  pending = true;
  let t;
  try { t = moving = document.startViewTransition(swap); } catch { swap(); nameEnds(null); return; }
  // A skipped transition rejects these; the switch itself has still run.
  for (const p of [t.ready, t.updateCallbackDone]) p.catch(() => {});
  t.finished.catch(() => {}).finally(() => { if (moving === t){ moving = null; nameEnds(null); for (const v in timing) root.style.removeProperty(v); } });
}
