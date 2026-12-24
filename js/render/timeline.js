// The Timeline view of a session's log, for both skins: one badge per moment, notes behind a button.
import {esc, fmtOr, t12Or, idText, dayOf} from "../util.js";
import {logId, sprintOf, eventsOf, progressOf} from "../model.js";
import {momentOf} from "../moments.js";
import {state} from "../state.js";

/** The log header's button that switches every session's log between its two views. */
export const viewBtn = (sid, leet) => `<button type="button" class="more lt-view" data-logview="${esc(logId(sid))}" aria-pressed="${state.timeline}">${leet ? "[timeline]" : "Timeline"}</button>`;
// The session page's record: every event with its check-ins, then every card's progress lines, in time order. Late writes
// are appended, so the stored order is not it. An entry without a readable time stays after the one it followed.
function fullLog(events, cards){
  let t = -Infinity;
  return [...events.flatMap(e => [{e}, ...(Array.isArray(e.sub) ? e.sub : []).filter(x => x && typeof x === "object").map(x => ({e: {at: x.at, text: x.text, card: e.card}, up: true}))]),
    ...cards.flatMap(c => progressOf(c).map(p => ({e: {at: p.at, text: p.text, card: c._id}, up: true})))]
    .map(x => { const at = Date.parse(x.e.at); if (!isNaN(at)) t = at; return {...x, t}; })
    .sort((a, b) => a.t < b.t ? -1 : a.t > b.t ? 1 : 0);
}
/**
 * The Timeline's list and notes toggle. full (the session page) is the whole record, check-ins and card progress included,
 * oldest first in both skins without clamping or inner scroll, on a rail whose line is complete as rendered, with a
 * heading per day when it covers several.
 */
export function timelineHtml(sess, cards, leet, {full = false} = {}){
  const events = eventsOf(sess), catches = sprintOf(sess)?.catches || [], key = sess.id + "|notes", open = state.subOpen.get(key) === true;
  const all = (full ? fullLog(events, cards) : events.map(e => ({e}))).map(x => ({...x, m: x.up ? null : momentOf(x.e, catches)})), notes = all.filter(x => !x.m).length;
  const days = full && new Set(all.map(x => dayOf(x.e.at)).filter(Boolean)).size > 1;
  let day = "";
  const rows = all.filter(x => x.m || open).map(({e, m, up}) => {
    const card = e.card && cards.find(c => c._id === e.card), id = card && cards.length > 1 ? idText(card.task || card.ticket) : "";
    const how = m?.found ? [["Caught by", m.found.caughtBy], ["Fix", m.found.fix]].filter(([, v]) => v).map(([k, v]) => `<small>${k}: ${esc(v)}</small>`).join("") : "";
    const d = days ? dayOf(e.at) : "", head = d && d !== day ? `<li class="lt-day">${esc(d)}</li>` : "";
    day = d || day;
    return `${head}<li class="lt-row ${m ? m.tone && "lt-" + m.tone : "lt-note"}"><time>${esc((leet || days ? t12Or : fmtOr)(e.at))}</time><div><b class="lt-tag">${esc(m ? m.label : up ? "Update" : "Note")}</b>${id ? `<i class="lt-card">${esc(id)}</i>` : ""}<span>${esc(e.text)}</span>${how}</div></li>`;
  });
  if (!leet && !full) rows.reverse();
  const words = `${notes} note${notes > 1 ? "s" : ""}`;
  const more = notes ? `<button type="button" class="more lt-notes" data-subs="${esc(key)}" aria-expanded="${open}">${leet ? `[${open ? "-" : "+"}${words}]` : `${open ? "▾ Hide" : "▸ Show"} ${words}`}</button>` : "";
  const list = `<ol class="lt${full ? " lt-full" : ""}${leet ? " feed" : ""}">${rows.join("")}</ol>`;
  return more + (rows.length ? full ? `<div class="lt-rail"><i class="lt-line" aria-hidden="true"></i>${list}</div>` : list : events.length ? "" : `<p class="${leet ? "lbl" : "kind"}">${leet ? "nothing logged yet" : "Nothing logged yet."}</p>`);
}
