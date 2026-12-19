// Plain-language questions about the Peptide Ops orders ("flagged orders", "workload", "completion rate",
// "missing dosage this week", "orders assigned to Kelly"). Rule-based and fully in the browser: it reads the
// orders already loaded from the Peptide Ops sheet and never sends anything anywhere. Which statuses count
// as "open" or "flagged" comes from the sheet's own status list, not from this file.
const dateOf = (s) => { const m = String(s || "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? new Date(+m[3], +m[1] - 1, +m[2]) : null; };
const dayDiff = (d, now) => Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);

const DATES = [
  [/\btoday'?s?\b/, "today", "today"],
  [/\byesterday'?s?\b/, "yesterday", "yesterday"],
  [/\b(last|past)\s*30\s*days\b|\blast\s*month\b/, "30", "in the last 30 days"],
  [/\bmonth(ly)?\b/, "month", "this month"],
  [/\b(last|past)\s*7\s*days\b|\bweek(ly)?\b/, "7", "this week"],
];
function inRange(o, range, now) {
  const d = dateOf(o.dateInitialized); if (!d) return false;
  const n = dayDiff(d, now);
  if (range === "today") return n === 0;
  if (range === "yesterday") return n === 1;
  if (range === "month") return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  return n >= 0 && n < Number(range);
}

const isDone = (s) => /^complete/i.test(String(s || "").trim());
const STATUS_WORDS = [
  [/missing\s*dos(e|age)|no\s*dos(e|age)/, "Missing Dosage"],
  [/missing\s*pay|unpaid|no\s*payment/, "Missing Payment"],
  [/missing\s*(pt|patient)/, "Missing PT Information"],
  [/not\s*yet\s*ordered/, "Not Yet Ordered"],
];

/** Does this question belong to the Peptide Ops orders (rather than quotes or patient payments)? */
export function isOpsQuestion(text) {
  const q = String(text || "").toLowerCase();
  return /peptide\s*ops|\bops\b|flagged|needs?\s*attention|workload|completion\s*rate|missing\s*(dos|pay|pt|patient)|not\s*yet\s*ordered|peptide\s*orders?|assigned\s*to/.test(q);
}

/**
 * @param {string} text what was typed
 * @param {{orders: object[], statuses?: string[], owners?: string[], ownerName?: (raw:string)=>string, now?: Date}} ctx
 * @returns {{text: string, status?: string, go?: string}}
 */
export function opsAnswer(text, ctx) {
  const orders = ctx.orders || [];
  const now = ctx.now || new Date();
  const ownerName = ctx.ownerName || ((r) => String(r || "").trim() || "Unassigned");
  const q = String(text || "").toLowerCase();
  const open = (o) => !isDone(o.status) && String(o.status || "").trim() !== "";
  const flaggedSet = (ctx.flagged && ctx.flagged.length ? ctx.flagged : (ctx.statuses || []).filter((s) => !isDone(s))).map((s) => s.toLowerCase());
  const isFlagged = (o) => flaggedSet.includes(String(o.status || "").trim().toLowerCase());
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (!orders.length) return { text: "There are no Peptide Ops orders to look at yet.", go: "ordersoverview" };

  if (/completion\s*rate/.test(q)) {
    const done = orders.filter((o) => isDone(o.status)).length;
    return { text: `Completion rate is ${Math.round((done / orders.length) * 100)}% — ${done} of ${plural(orders.length, "order")} are completed.`, go: "ordersoverview" };
  }
  if (/workload/.test(q)) {
    const by = {};
    orders.filter(open).forEach((o) => { const n = ownerName(o.owner); by[n] = (by[n] || 0) + 1; });
    const ranked = Object.entries(by).sort((a, b) => b[1] - a[1]);
    if (!ranked.length) return { text: "No open Peptide Ops orders are assigned to anyone right now.", go: "ordersoverview" };
    return { text: `Open Peptide Ops orders by person: ${ranked.map(([n, c]) => `${n} ${c}`).join(" · ")}.`, go: "ordersoverview" };
  }

  const date = DATES.find(([re]) => re.test(q));
  const statusHit = STATUS_WORDS.find(([re]) => re.test(q));
  const wantFlagged = /flagged|needs?\s*attention/.test(q);
  const wantOpen = /pending|\bopen\b|incomplete|in[\s-]*progress|outstanding/.test(q);
  const wantDone = /\bcomplete(d)?\b|\bfinished\b|\bdone\b/.test(q);
  const owner = (ctx.owners || []).find((o) => { const f = String(o).trim().split(/\s+/)[0]; return f && new RegExp(`\\b${f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(q); });

  let list = orders; const parts = [];
  if (date) { list = list.filter((o) => inRange(o, date[1], now)); parts.push(date[2]); }
  let status;
  if (statusHit) { list = list.filter((o) => String(o.status || "").trim() === statusHit[1]); status = statusHit[1]; parts.push(statusHit[1].toLowerCase()); }
  else if (wantFlagged) { list = list.filter(isFlagged); parts.push("flagged"); }
  else if (wantDone) { list = list.filter((o) => isDone(o.status)); parts.push("completed"); }
  else if (wantOpen) { list = list.filter(open); parts.push("still open"); }
  if (owner) { list = list.filter((o) => ownerName(o.owner).toLowerCase() === String(owner).trim().toLowerCase() || ownerName(o.owner).toLowerCase().split(/\s+/)[0] === String(owner).trim().toLowerCase().split(/\s+/)[0]); parts.push(`assigned to ${owner}`); }

  if (!parts.length) return { text: "I can answer things like: flagged orders, how many are still open, completion rate, workload, missing dosage / missing payment this week, or orders assigned to a team member." };

  let reply = `${plural(list.length, "Peptide Ops order")} ${parts.join(", ")}.`;
  if ((wantFlagged || (wantOpen && !statusHit)) && !owner && !date) {
    const c = {}; list.forEach((o) => { const s = String(o.status || "").trim() || "(no status)"; c[s] = (c[s] || 0) + 1; });
    const split = Object.entries(c).sort((a, b) => b[1] - a[1]);
    if (split.length) { reply += ` ${split.map(([s, n]) => `${n} ${s.toLowerCase()}`).join(", ")}.`; if (!status && split.length) status = wantFlagged || wantOpen ? split[0][0] : status; }
  }
  return { text: reply, status, go: status ? "peptideops" : "ordersoverview" };
}
