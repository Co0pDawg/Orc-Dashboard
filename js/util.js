// Pure helpers: no DOM, no storage.

// Ticket and task links: a session's `links` template ({ticket?, task?}, "{id}" replaced by the URL-encoded id; task falls
// back to ticket), else its `github` ("owner/repo"; GitHub redirects /issues/N to the PR when N is one), else its `ado`
// ("org/project"), else no link. Only https:// targets are ever returned.
/** An https:// URL string as given, else "". */
export const httpsUrl = u => typeof u === "string" && /^https:\/\/[^\s"'<>]+$/i.test(u.trim()) ? u.trim() : "";
/** GitHub issue URL for a well-formed "owner/repo", else "". */
const githubItemUrl = (id, repo) => typeof repo === "string" && /^[\w.-]+\/[\w.-]+$/.test(repo.trim())
  ? "https://github.com/" + repo.trim() + "/issues/" + encodeURIComponent(id) : "";
/** Azure DevOps work item URL for an "org/project", else "". */
const adoItemUrl = (id, project) => typeof project === "string" && /^[^/]+\/[^/]+$/.test(project.trim())
  ? "https://dev.azure.com/" + project.trim().split("/").map(encodeURIComponent).join("/") + "/_workitems/edit/" + encodeURIComponent(id) : "";
/** Link URL for a ticket or task id from its session (`links`, then `github`, then `ado`), or "" for no link; the only place a link URL is built. */
export function ticketUrl(id, sess, kind = "ticket"){
  if (id == null || String(id).trim() === "" || !sess || typeof sess !== "object") return "";
  const s = String(id).trim();
  const L = sess.links && typeof sess.links === "object" ? sess.links : {}, pick = k => typeof L[k] === "string" && L[k].trim() ? L[k] : "";
  const tpl = (kind === "task" && pick("task")) || pick("ticket");
  try { encodeURIComponent(s); } catch { return ""; } // half of a surrogate pair cannot be encoded
  if (tpl) return httpsUrl(tpl) && httpsUrl(tpl.replace(/\{id\}/g, encodeURIComponent(s)));
  return githubItemUrl(s, sess.github) || adoItemUrl(s, sess.ado);
}
/** How an id displays: "#" before an all-digit id, any other id as written. */
export const idText = id => /^\d+$/.test(String(id ?? "").trim()) ? "#" + String(id).trim() : String(id ?? "");
/** HTML-escapes any value (null/undefined become ""). */
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
/** Short date and 12-hour time, or "" for a missing or bad date. */
export const fmt = iso => { if (!iso) return ""; const d = new Date(iso); if (isNaN(d)) return ""; return d.toLocaleString([], {month:"short", day:"numeric", hour:"numeric", minute:"2-digit", hour12:true}); };
/** fmt, or "no time" for a missing or bad date. */
export const fmtOr = iso => fmt(iso) || "no time";
/** t12, or "no time" for a missing or bad date. */
export const t12Or = iso => (iso && t12(iso)) || "no time";
/** 12-hour time only, or "" for a bad date. */
export const t12 = iso => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString([], {hour:"numeric", minute:"2-digit", hour12:true}); };
/** Clamps n into [lo, hi]. */
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
/** Elapsed time since iso as "Nm", "Nh Nm" or "Nd Nh". */
/** Countdown to a future time: "starts 3:28 PM · in 1h 5m", or "starting now" once it has passed. */
export function untilText(iso, now = Date.now()){
  const t = new Date(iso); if (isNaN(t)) return "";
  const m = Math.ceil((t - now) / 60000), at = t.toLocaleTimeString([], {hour: "numeric", minute: "2-digit"});
  if (m <= 0) return `starting now (${at})`;
  return `starts ${at} · in ${m < 60 ? m + "m" : Math.floor(m / 60) + "h" + (m % 60 ? " " + (m % 60) + "m" : "")}`;
}
export function ago(iso){
  const m = Math.max(0, Math.floor((Date.now() - new Date(iso)) / 60000));
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 1440)}d ${Math.floor(m % 1440 / 60)}h`;
}
/** True when p is a repo-relative path with forward slashes (no drive, no leading "/", no "." or ".." segment). */
export function isRepoPath(p){
  if (typeof p !== "string" || !p || p.startsWith("/") || p.endsWith("/") || p.includes("\\") || /^[a-zA-Z]:/.test(p)) return false;
  return p.split("/").every(s => s && s !== "." && s !== "..");
}
/** GitHub blob URL with line anchor when repo ("owner/repo"), commit (sha), file and lines are all well formed, else "". */
export function githubFileUrl(repo, commit, file, lines){
  const r = typeof repo === "string" ? repo.trim() : "", c = typeof commit === "string" ? commit.trim() : "";
  if (!/^[\w.-]+\/[\w.-]+$/.test(r) || r.split("/").some(s => s === "." || s === "..")) return "";
  if (!/^[0-9a-f]{7,40}$/i.test(c) || !isRepoPath(file)) return "";
  const m = /^(\d+)(?:-(\d+))?$/.exec(String(lines ?? "").trim());
  if (!m) return "";
  const a = Number(m[1]), b = m[2] ? Number(m[2]) : null;
  if (a < 1 || (b !== null && b < a)) return "";
  let path;
  try { path = file.split("/").map(encodeURIComponent).join("/"); } catch { return ""; } // half of a surrogate pair cannot be encoded
  return `https://github.com/${r}/blob/${c}/${path}#L${a}${b !== null ? `-L${b}` : ""}`;
}
// Board is "#board" on today and "#board-yyyy-MM-dd" on another day; Time's tokens carry the same suffix.
// Report is "#report=<encoded session id>", parsed first and anchored at the start so dates or "time" in an id never match Board/Time.
/** The hash for a session's report page ("#report=<encoded id>"), or "" when id is empty. */
export const reportHash = id => id == null || String(id) === "" ? "" : "#report=" + encodeURIComponent(String(id));
/** The session id from a report hash ("#report=..." or "report=..."), anchored at the start; "" for anything malformed. */
export function hashReport(h){
  if (typeof h !== "string") return "";
  const m = /^#?report=(.+)$/.exec(h);
  if (!m) return "";
  try {
    const id = decodeURIComponent(m[1]);
    return id.trim() ? id : "";
  } catch { return ""; }
}
/** True for any hash that means the report page, a malformed one ("#report=", a bad escape) included, so it is never read as a Time page or a date. */
export const isReportHash = h => /^#?report=/.test(h || "");
/** The Time page a hash names ("day", "week" or "month"), or "" for the Board and any report hash. */
export function hashTime(h){
  const m = !isReportHash(h) && /\btime(?:-(week|month))?/.exec(h || "");
  return m ? m[1] || "day" : "";
}
// A date must round-trip: Date rolls 2026-02-30 over to Mar 2 instead of refusing it.
/** The yyyy-MM-dd a hash names, or "" when it names none, an impossible date, or a report hash. */
export const hashDay = h => {
  if (isReportHash(h)) return "";
  const d = /\d{4}-\d{2}-\d{2}/.exec(h || "")?.[0] || "", t = new Date(d + "T00:00:00");
  return d && t.getFullYear() === +d.slice(0, 4) && t.getMonth() + 1 === +d.slice(5, 7) && t.getDate() === +d.slice(8) ? d : "";
};
/** The hash with its date replaced by day for midnight rollover, or "" when it has none or is a report hash. */
export function rollHash(h, day){
  if (typeof h !== "string" || isReportHash(h)) return "";
  const s = h.startsWith("#") ? h.slice(1) : h, d = hashDay(s);
  return d ? s.replace(d, day) : "";
}
/** The hash for a page ("board" or "time") on day: the plain page on today, else the page plus "-yyyy-MM-dd". */
export const pageHash = (page, day, today) => !day || day === today ? page : `${page}-${day}`;
/** A yyyy-MM-dd day as "Mon, Oct 20". */
export const fmtDay = day => new Date(day + "T00:00:00").toLocaleDateString([], {weekday:"short", month:"short", day:"numeric"});
/** The local day of an ISO time as "Mon, Oct 20", or "" for a missing or bad time. */
export const dayOf = iso => { const d = new Date(iso || NaN); return isNaN(d) ? "" : d.toLocaleDateString([], {weekday:"short", month:"short", day:"numeric"}); };
