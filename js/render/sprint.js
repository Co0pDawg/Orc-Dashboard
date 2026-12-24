// The sprint panel in a session's header, for both skins. Strings only: nothing here touches the DOM.
import {esc, t12Or} from "../util.js";
import {sprintOf, sprintClock} from "../model.js";
import {state} from "../state.js";

/** The clock's words from sprintClock's numbers; null (no usable start or length) reads "clock not recorded". */
export function sprintClockText(c){
  if (!c) return "clock not recorded";
  if (c.minutes === null) return "finished, time not recorded";
  const of = `${c.minutes} of ${c.clock} min`, over = ` · ${c.over} over`;
  return c.finished ? `finished in ${of}${c.past ? over : ""}` : of + (c.past ? over : ` · ${c.left} left`);
}
// Lists start closed. The key joins state.subOpen, so the log's [data-subs] click handler opens and closes these too.
function listToggle(key, what, count, leet){
  const open = state.subOpen.get(key) === true, verb = open ? "Hide" : "Show";
  return {open, html: `<button type="button" class="more sp-more" data-subs="${esc(key)}" aria-expanded="${open}"${leet ? ` aria-label="${verb} ${what}">${open ? "[-]" : `[+${count}]`}` : `>${open ? "▾" : "▸"} ${verb} ${what}`}</button>`};
}
const fact = (text, warn = false, button = "") => `<div class="sp-fact"><span${warn ? ' class="sp-warn"' : ""}>${text}</span>${button}</div>`;
const acHtml = a => { const met = a.status === "met"; return `<li><b>${esc(a.id)}</b><span>${esc(a.text)}</span><em class="${met ? "sp-met" : "sp-warn"}">${met ? "✓" : "✗"} ${esc(a.status)}</em></li>`; };
const catchHtml = c => `<li><div class="sp-ct"><b>${esc(c.title)}</b><time>${esc(t12Or(c.at))}</time></div>${c.detail ? `<p>${esc(c.detail)}</p>` : ""}<dl>${
  [["Caught by", c.caughtBy || "not recorded"], ["Fix", c.fix], ["Guard", c.guard]].filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl></li>`;

/** The sprint panel for a session doc with a `sprint` object, else "". */
export function sprintHtml(sess, leet, now = Date.now()){
  const s = sprintOf(sess.data); if (!s) return "";
  const c = sprintClock(s, sess.data.completed, now), out = [];
  // Only a running clock carries data-sprint-start, so the 30 s tick (board.js) never moves a finished one.
  const live = c && !c.finished ? ` data-sprint-start="${esc(s.start)}" data-sprint-min="${s.clock}"` : "";
  const clock = `<div class="sp-clock${c && c.past ? " over" : ""}"${live}>
      <div class="sp-line"><b class="sp-time">${sprintClockText(c)}</b>${c && c.core !== null ? `<span>core complete at ${c.core} min</span>` : ""}</div>
      ${c && c.minutes !== null ? `<div class="sp-bar" aria-hidden="true"><i style="width:${c.pct}%"></i></div>` : ""}
    </div>`;
  if (s.acs.length){
    const t = listToggle(sess.id + "|sprint-acs", "requirements", s.acs.length, leet), met = s.acs.filter(a => a.status === "met").length;
    out.push(fact(`${met} of ${s.acs.length} requirements met`, false, t.html), t.open ? `<ul class="sp-list sp-acs">${s.acs.map(acHtml).join("")}</ul>` : "");
  }
  if (s.tests) out.push(fact(`${s.tests.passed} of ${s.tests.total} tests passing`, s.tests.passed < s.tests.total));
  if (s.hidden) out.push(fact(`${s.hidden.found} of ${s.hidden.total} hidden requirements found`));
  if (s.catches.length){
    const n = s.catches.length, t = listToggle(sess.id + "|sprint-catches", "catches", n, leet);
    out.push(fact(`${n} catch${n > 1 ? "es" : ""}`, false, t.html), t.open ? `<ul class="sp-list sp-catches">${s.catches.map(catchHtml).join("")}</ul>` : "");
  }
  return `<div class="sprint">
    <h2>${s.bugHunt ? "Bug hunt" : "Sprint"}</h2>
    ${clock}
    ${out.length ? `<div class="sp-facts">${out.join("")}</div>` : ""}
  </div>`;
}
