// The full-width session report page (change report + unclamped timeline), for both skins. Strings only: no DOM.
import {esc, fmt, fmtOr, ticketUrl, reportHash, githubFileUrl} from "../util.js";
import {reportOf, eventsOf} from "../model.js";
import {state} from "../state.js";
import {prHtml, tokensFact, schedHtml, idLink} from "./shared.js";
import {sprintHtml} from "./sprint.js";
import {timelineHtml} from "./timeline.js";

const RISK_LABEL = {high: "High risk", unknown: "Risk not rated", medium: "Medium risk", low: "Low risk"};
const riskClass = r => r === "unknown" ? "high" : r;

/** Link metadata for a session header's Report / Full page link, in either skin. */
export function reportLinkInfo(sess, leet){
  const has = !!reportOf(sess && sess.data), t = (sess && sess.data && sess.data.title) || (sess && sess.id) || "";
  return {
    href: reportHash(sess && sess.id),
    text: leet ? (has ? "[report]" : "[full page]") : (has ? "Report" : "Full page"),
    label: `${has ? "Report" : "Full page"} for ${t}`,
    title: has ? "Open change report and timeline" : "Open full session page and timeline"
  };
}

function countsText(items){
  let high = 0, medium = 0, low = 0;
  for (const it of items){
    if (it.risk === "medium") medium++;
    else if (it.risk === "low") low++;
    else high++; // unknown risk counts as high
  }
  return [["high", high], ["medium", medium], ["low", low]].filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`).join(", ");
}

function codeEntryHtml(c, repo, commit){
  const loc = `${c.file}:${c.lines}`, url = githubFileUrl(repo, commit, c.file, c.lines);
  const locHtml = url ? `<a class="rp-loc" href="${esc(url)}" target="_blank" rel="noopener">${esc(loc)}</a>` : `<span class="rp-loc">${esc(loc)}</span>`;
  const panes = [c.before ? ["Before", c.before] : null, c.after ? ["After", c.after] : null].filter(Boolean);
  // The code boxes take focus: a keyboard can scroll them, and a focused side widens as a hovered one does.
  const diff = panes.length
    ? `<div class="rp-diff${panes.length === 2 ? " rp-both" : ""}">${panes.map(([lbl, src]) =>
        `<div class="rp-pane"><div class="rp-pane-lbl">${lbl}</div><pre tabindex="0" role="group" aria-label="${esc(`${lbl}, ${c.method || loc}`)}"><code>${esc(src)}</code></pre></div>`).join("")}</div>`
    : "";
  return `<div class="rp-code-entry"><div class="rp-code-head">${c.method ? `<code class="rp-method">${esc(c.method)}</code>` : ""}${locHtml}</div>${diff}</div>`;
}

function itemHtml(it, idx, sess, commit, leet){
  const s = sess.data || {}, cls = riskClass(it.risk), part = (lbl, text) => text ? `<div class="rp-part"><div class="rp-lbl">${lbl}</div><p>${esc(text)}</p></div>` : "";
  const ids = it.ids.length ? `<span class="rp-ids">${it.ids.map(id => idLink(id, ticketUrl(id, s), leet ? "rp-id" : "tid")).join(" ")}</span>` : "";
  // The choice joins state.subOpen, so the page's [data-subs] click handler opens and closes items too.
  const sub = `${sess.id}|item|${it.key}`, open = state.subOpen.get(sub) ?? it.risk !== "low";
  const code = it.code.length
    ? `<div class="rp-code"><div class="rp-lbl">Where to look</div><div class="rp-code-list">${it.code.map(c => codeEntryHtml(c, s.github, commit)).join("")}</div></div>`
    : "";
  const tests = it.tests.length
    ? `<div class="rp-part"><div class="rp-lbl">Tests</div><ul class="rp-list rp-tests">${it.tests.map(t => `<li><code>${esc(t)}</code></li>`).join("")}</ul></div>`
    : "";
  const still = it.open ? `<div class="rp-part rp-open"><div class="rp-lbl">Still open</div><p>${esc(it.open)}</p></div>` : "";
  // The second column is for code; places without any would leave it nearly empty beside the text.
  const split = it.code.some(c => c.before || c.after);
  return `<article class="rp-item rp-risk-${cls}${open ? "" : " rp-shut"}" data-rp-key="${esc(it.key)}"><div class="rp-item-head"><h3><button type="button" class="rp-toggle" data-subs="${esc(sub)}" aria-expanded="${open}" aria-controls="rp-body-${idx}"><i class="rp-chev" aria-hidden="true"></i><span class="rp-risk rp-risk-${cls}">${RISK_LABEL[it.risk]}</span> <span class="rp-name">${esc(it.title)}</span>${it.open ? ` <span class="rp-still">Still open</span>` : ""}</button></h3>${ids}</div>${it.change ? `<p class="rp-brief">${esc(it.change)}</p>` : ""}<div class="rp-body${split ? " rp-split" : ""}" id="rp-body-${idx}"><div class="rp-text">${part("Why this risk", it.why)}${part("What happened", it.happened)}${part("The change", it.change)}${tests}${still}</div>${code}</div></article>`;
}

// The risk strip's segments are buttons, not "#" links: any hash change would leave this page.
const stripHtml = items => `<div class="rp-strip" role="group" aria-label="Go to an item, highest risk first">${items.map(it =>
  `<button type="button" class="rp-seg rp-risk-${riskClass(it.risk)}" data-rp-jump="${esc(it.key)}" aria-label="${esc(`Go to ${it.title}, ${RISK_LABEL[it.risk].toLowerCase()}`)}" title="${esc(it.title)}"><i aria-hidden="true"></i><span aria-hidden="true">${esc(it.title)}</span></button>`).join("")}</div>`;
// Shown by js/report-motion.js only: it means nothing without scrolling.
const railHtml = items => `<div class="rp-prog" aria-hidden="true" hidden>${items.map(it => `<i class="rp-risk-${riskClass(it.risk)}"><b></b></i>`).join("")}</div>`;

// Files the checker found changed that no item describes: worth a look, not an alarm. The first 12, the rest on request.
function undescribedHtml(files, sess){
  if (!files.length) return "";
  const list = fs => `<ul class="rp-list rp-files">${fs.map(f => `<li><code>${esc(f)}</code></li>`).join("")}</ul>`;
  const rest = files.slice(12), key = sess.id + "|undescribed", open = state.subOpen.get(key) === true;
  const more = rest.length ? `<button type="button" class="more rp-more" data-subs="${esc(key)}" aria-expanded="${open}">${open ? "▾ Hide" : "▸ Show"} ${rest.length} more</button>${open ? list(rest) : ""}` : "";
  return `<div class="rp-undesc"><h3>Changed but not described (${files.length})</h3><p>These files changed, but no item above describes them. Tests and docs are often here; product code should not be.</p>${list(files.slice(0, 12))}${more}</div>`;
}

function reportBodyHtml(sess, leet){
  const s = sess.data || {};
  if (s.report === undefined || s.report === null) return `<p class="rp-msg">No change report yet.</p>`;
  const rep = reportOf(s);
  if (!rep) return `<p class="rp-msg rp-err">This session's change report could not be read.</p>`;
  const meta = [
    `<span class="rp-counts">${countsText(rep.items)}</span>`,
    rep.commit ? `<span class="rp-commit">${leet ? "commit" : "Commit"} <code class="mono">${esc(rep.commit.slice(0, 7))}</code></span>` : "",
    rep.at && fmt(rep.at) ? `<span>${leet ? "written" : "Written"} <b>${esc(fmt(rep.at))}</b></span>` : ""
  ].filter(Boolean).join("");
  const foot = [
    rep.checked.length ? `<div class="rp-foot-sec"><h3>Checked</h3><ul class="rp-list rp-checked">${rep.checked.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : "",
    rep.notRun.length ? `<div class="rp-foot-sec"><h3>Not run</h3><ul class="rp-list rp-notrun">${rep.notRun.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""
  ].filter(Boolean).join("");
  return `${rep.summary ? `<p class="rp-summary">${esc(rep.summary)}</p>` : ""}${stripHtml(rep.items)}<div class="rp-meta">${meta}</div>${railHtml(rep.items)}<div class="rp-items">${rep.items.map((it, i) => itemHtml(it, i, sess, rep.commit, leet)).join("")}</div>${undescribedHtml(rep.undescribed, sess)}${foot ? `<div class="rp-foot">${foot}</div>` : ""}`;
}

function factsHtml(s, cards, leet){
  const parts = [
    s.scheduledAt && !s.completed ? schedHtml(s.scheduledAt, leet) : s.status ? `<span>${leet ? "status" : "Status"} <b>${esc(s.status)}</b></span>` : "",
    s.started ? `<span>${leet ? "started" : "Started"} <b>${esc(fmtOr(s.started))}</b></span>` : "",
    s.completed ? `<span>${leet ? "finished" : "Finished"} <b>${esc(fmtOr(s.completed))}</b></span>` : "",
    s.branch ? `<span>${leet ? "branch" : "Branch"} <b${leet ? "" : ' class="mono"'}>${esc(s.branch)}</b></span>` : "",
    prHtml(s.pr, leet),
    tokensFact(cards, leet)
  ].filter(Boolean);
  return parts.length ? `<div class="facts">${parts.join("")}</div>` : "";
}

/** Full HTML for the session report page: back link, title, facts, sprint panel, Change report, and full Timeline. */
export function reportPageHtml({sess, cards = [], loaded = false, leet = false, backHash = "board", now = Date.now()}){
  const back = `<div class="rp-top"><a class="btn rp-back" href="#${esc(backHash)}" data-report-back>${leet ? "[← back to board]" : "← Back to board"}</a></div>`;
  if (!sess){
    return loaded
      ? `${back}<h1 class="rp-title" tabindex="-1">Session not found</h1><p class="rp-msg">This session is not on the board.</p>`
      : `${back}<h1 class="rp-title" tabindex="-1">Loading</h1><p class="rp-msg">Loading…</p>`;
  }
  const s = sess.data || {};
  return `${back}<header class="rp-head"><h1 class="rp-title" tabindex="-1">${esc(s.title || sess.id)}</h1>${factsHtml(s, cards, leet)}${sprintHtml(sess, leet, now)}</header><section class="rp-sec rp-report" aria-labelledby="rp-h-report"><h2 id="rp-h-report">Change report</h2>${reportBodyHtml(sess, leet)}</section><section class="rp-sec rp-timeline" aria-labelledby="rp-h-timeline"><h2 id="rp-h-timeline">Timeline</h2>${timelineHtml({...s, id: sess.id, events: eventsOf(s)}, cards, leet, {full: true})}</section>`;
}
