/* Pep's brain: works out what a question is about and answers it from the app's own data, using the
   same sums the pages use (sales come from the Journal, like Home and Insights; doctors and order
   stages come from the Orders sheet, like Orders > Reports). Nothing here talks to the internet. */
import { money } from "../theme";
import { collectedOf, uncollectedOf, revenueOf } from "./journalLogic";
import { doctorStats, doctorPipeline, PIPELINE_STAGES } from "./ordersLogic";

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_RE = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b\.?(?:\s*,?\s*('?\d{2,4}))?/i;
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const monthRange = (y, m) => ({ from: `${y}-${pad(m)}-01`, to: iso(new Date(y, m, 0)), ym: `${y}-${pad(m)}` });
const shiftMonth = (y, m, k) => { const d = new Date(y, m - 1 + k, 1); return [d.getFullYear(), d.getMonth() + 1]; };

function monthPeriod(y, m, label) {
  const r = monthRange(y, m); const [py, pm] = shiftMonth(y, m, -1); const p = monthRange(py, pm);
  return { kind: "month", ...r, label: label || `${MONTH_NAMES[m - 1]} ${y}`, prev: { ...p, label: `${MONTH_NAMES[pm - 1]} ${py}` } };
}
function yearPeriod(y, label, toISO) {
  return { kind: "year", year: y, from: `${y}-01-01`, to: toISO || `${y}-12-31`, label: label || String(y), prev: { from: `${y - 1}-01-01`, to: toISO ? `${y - 1}${toISO.slice(4)}` : `${y - 1}-12-31`, label: toISO ? `the same part of ${y - 1}` : String(y - 1) } };
}
function quarterPeriod(y, q, label) {
  const from = `${y}-${pad((q - 1) * 3 + 1)}-01`, to = iso(new Date(y, q * 3, 0));
  const [py, pq] = q === 1 ? [y - 1, 4] : [y, q - 1];
  return { kind: "quarter", from, to, label: label || `Q${q} ${y}`, prev: { from: `${py}-${pad((pq - 1) * 3 + 1)}-01`, to: iso(new Date(py, pq * 3, 0)), label: `Q${pq} ${py}` } };
}
function dayPeriod(d, label) {
  const p = new Date(d); p.setDate(d.getDate() - 1);
  return { kind: "day", from: iso(d), to: iso(d), label, prev: { from: iso(p), to: iso(p), label: "the day before" } };
}
function weekPeriod(t, back, label) {
  const mon = new Date(t); mon.setDate(t.getDate() - ((t.getDay() + 6) % 7) - back * 7);
  const end = new Date(mon); end.setDate(mon.getDate() + 6);
  const pm = new Date(mon); pm.setDate(mon.getDate() - 7); const pe = new Date(pm); pe.setDate(pm.getDate() + 6);
  return { kind: "week", from: iso(mon), to: iso(back ? end : t), label, prev: { from: iso(pm), to: iso(pe), label: "the week before" } };
}

/** Reads a time period out of plain words ("last month", "in October", "2026-10", "this year"...). null if there is none. */
export function parsePeriod(text, todayISO) {
  const q = ` ${String(text || "").toLowerCase()} `;
  const t = dateOf(todayISO), y = t.getFullYear(), m = t.getMonth() + 1;
  if (/\btoday\b/.test(q)) return dayPeriod(t, "Today");
  if (/\byesterday\b/.test(q)) { const d = new Date(t); d.setDate(t.getDate() - 1); return dayPeriod(d, "Yesterday"); }
  if (/\blast week\b|\bprevious week\b/.test(q)) return weekPeriod(t, 1, "Last week");
  if (/\b(this|current) week\b|\bweek so far\b/.test(q)) return weekPeriod(t, 0, "This week");
  if (/\blast month\b|\bprevious month\b/.test(q)) { const [ly, lm] = shiftMonth(y, m, -1); return monthPeriod(ly, lm, `Last month (${MONTH_NAMES[lm - 1]})`); }
  if (/\b(this|current) month\b|\bmonth to date\b|\bmtd\b|\bso far this month\b/.test(q)) return monthPeriod(y, m, `This month (${MONTH_NAMES[m - 1]})`);
  if (/\blast quarter\b|\bprevious quarter\b/.test(q)) { const cq = Math.ceil(m / 3); return cq === 1 ? quarterPeriod(y - 1, 4) : quarterPeriod(y, cq - 1); }
  const qm = q.match(/\bq([1-4])\b/);
  if (qm) return quarterPeriod(/\blast year\b/.test(q) ? y - 1 : y, +qm[1]);
  if (/\b(this|current) quarter\b|\bquarter to date\b/.test(q)) return quarterPeriod(y, Math.ceil(m / 3), "This quarter");
  if (/\blast year\b|\bprevious year\b/.test(q)) return yearPeriod(y - 1, `Last year (${y - 1})`);
  if (/\b(this|current) year\b|\bytd\b|\byear to date\b|\bso far this year\b/.test(q)) return yearPeriod(y, `This year (${y})`, todayISO);
  if (/\ball[- ]time\b|\bever\b|\bin total\b/.test(q)) return { kind: "all", from: "0000-01-01", to: "9999-12-31", label: "All time", prev: null };
  const a = q.match(/\b(20\d{2})[-/](\d{1,2})\b/) || null;
  if (a && +a[2] >= 1 && +a[2] <= 12) return monthPeriod(+a[1], +a[2]);
  const b = q.match(/\b(\d{1,2})\/(20\d{2})\b/);
  if (b && +b[1] >= 1 && +b[1] <= 12) return monthPeriod(+b[2], +b[1]);
  const mm = q.match(MONTH_RE);
  if (mm) {
    const word = mm[1].toLowerCase();
    // "may" is also an everyday word: only treat it as the month when it clearly is one.
    const isMonth = word !== "may" || mm[2] || /\b(in|for|of|during|since|from|month of)\s+may\b/.test(q);
    if (isMonth) {
      const mi = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(word.slice(0, 3)) + 1;
      let yy = mm[2] ? +String(mm[2]).replace("'", "") : (mi > m ? y - 1 : y);
      if (yy < 100) yy += 2000;
      return monthPeriod(yy, mi);
    }
  }
  const yr = q.match(/\b(20\d{2})\b/);
  if (yr) return +yr[1] === y ? yearPeriod(y, `This year (${y})`, todayISO) : yearPeriod(+yr[1]);
  return null;
}

/** The same thing, from the AI's structured answer ({ period: "last_month" } or { period: "month", month: "2026-10" }). */
export function periodFromSpec(spec, todayISO) {
  const p = String((spec && spec.period) || "").toLowerCase();
  const words = { today: "today", yesterday: "yesterday", this_week: "this week", last_week: "last week", this_month: "this month", last_month: "last month", this_quarter: "this quarter", last_quarter: "last quarter", this_year: "this year", last_year: "last year", all_time: "all time" };
  if (p === "month" && /^\d{4}-\d{2}$/.test(String(spec.month || ""))) return monthPeriod(+spec.month.slice(0, 4), +spec.month.slice(5, 7));
  if (p === "year" && /^\d{4}$/.test(String(spec.year || ""))) return parsePeriod(String(spec.year), todayISO);
  if (words[p]) return parsePeriod(words[p], todayISO);
  return parsePeriod("this month", todayISO);
}

function sumRange(txns, from, to) {
  let total = 0, collected = 0, uncollected = 0, count = 0; const who = new Set();
  txns.forEach((t) => { const d = t.date || ""; if (d.length < 10 || d < from || d > to) return; total += revenueOf(t); collected += collectedOf(t); uncollected += uncollectedOf(t); count += 1; who.add(t.customer); });
  return { total, collected, uncollected, count, customers: who.size };
}

/** Sales for a period, from the Journal: the answer text, a card, and where to open it. */
export function salesAnswer(txns, period) {
  const s = sumRange(txns, period.from, period.to);
  const prev = period.prev ? sumRange(txns, period.prev.from, period.prev.to) : null;
  let text = s.count
    ? `${period.label}: ${money(s.total)} in sales from ${s.count} sale line${s.count === 1 ? "" : "s"} (${s.customers} customer${s.customers === 1 ? "" : "s"}). Collected ${money(s.collected)}${s.uncollected ? `, ${money(s.uncollected)} still to collect` : ""}.`
    : `${period.label}: no sales recorded in the Journal.`;
  let sub = s.uncollected ? `collected ${money(s.collected)} · ${money(s.uncollected)} to collect` : `${s.count} sale line${s.count === 1 ? "" : "s"}`;
  if (prev && prev.total > 0 && s.count) {
    const pct = Math.round(((s.total - prev.total) / prev.total) * 100);
    text += ` That's ${pct === 0 ? "level with" : `${Math.abs(pct)}% ${pct > 0 ? "up on" : "down on"}`} ${period.prev.label} (${money(prev.total)}).`;
    sub = `${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct)}% vs ${period.prev.label}`;
  }
  let spark;
  if (period.kind === "month") {
    const y = +period.ym.slice(0, 4), m = +period.ym.slice(5, 7);
    spark = Array.from({ length: 8 }, (_, i) => { const [yy, mm] = shiftMonth(y, m, i - 7); const r = monthRange(yy, mm); return sumRange(txns, r.from, r.to).total; });
  }
  const link = { tab: "insights", view: "revenue", ...(period.ym ? { ym: period.ym } : {}), ...(period.kind === "year" ? { year: String(period.year) } : {}) };
  return { text, card: { big: money(s.total), label: `sales · ${period.label.toLowerCase()}`, sub, spark, tone: prev && s.total >= prev.total ? "ok" : "plain" }, link, go: "insights" };
}

/* ---------------- doctors ---------------- */
const cleanName = (n) => String(n || "").replace(/^\s*dr\.?\s+/i, "").trim();
export function doctorNames(orders) {
  return [...new Set(orders.map((o) => o.doctor).filter((d) => d && !/^unknown$/i.test(d)))].sort();
}
/** The doctor a question is about, by any part of their name ("Gajer", "Dr. Sherry"...). */
export function findDoctor(text, doctors) {
  const q = ` ${String(text || "").toLowerCase().replace(/[^a-z\s'-]/g, " ")} `;
  let best = null, bestHits = 0;
  doctors.forEach((d) => {
    const parts = cleanName(d).toLowerCase().split(/[\s.]+/).filter((p) => p.length >= 3);
    const hits = parts.filter((p) => q.includes(` ${p} `) || q.includes(` ${p}'s `) || q.includes(` ${p}s `)).length;
    if (hits > bestHits) { best = d; bestHits = hits; }
  });
  return best;
}
const STAGE_WORDS = [
  ["toOrder", /yet to (be )?order|not (yet )?ordered|to order\b|need(s)? ordering|still to order/],
  ["pay", /waiting for pay|unpaid|owe|not paid|payment/],
  ["transit", /on the way|in transit|shipped|arriving/],
  ["late", /\blate\b|overdue|delayed/],
  ["instr", /instruction/],
  ["quotes", /quote/],
];
export function stageOf(text) { const q = String(text || "").toLowerCase(); const hit = STAGE_WORDS.find(([, re]) => re.test(q)); return hit ? hit[0] : null; }
const stageLabel = (id) => (PIPELINE_STAGES.find(([s]) => s === id) || [])[1] || id;

/** One doctor (or every doctor): patients seen, orders, money, and where their orders are stuck. */
export function doctorAnswer(orders, doctor, stage) {
  const stats = doctorStats(orders), pipe = doctorPipeline(orders);
  if (!doctor) {
    const list = stats.filter((d) => !/^unknown$/i.test(d.doctor));
    if (!list.length) return { text: "I can't find any doctors on the orders yet." };
    const lines = list.map((d) => {
      const p = pipe.find((x) => x.doctor === d.doctor); const pts = new Set(orders.filter((o) => o.doctor === d.doctor).map((o) => o.patient)).size;
      return `• ${d.doctor} — ${pts} patient${pts === 1 ? "" : "s"}, ${d.purchases} purchase${d.purchases === 1 ? "" : "s"}, ${money(d.revenue)} paid${p && p.total ? `, ${p.total} order${p.total === 1 ? "" : "s"} in progress` : ""}`;
    });
    return { text: `${list.length} doctor${list.length === 1 ? "" : "s"} on the orders:\n${lines.join("\n")}`, card: { big: String(list.length), label: "doctors with activity", sub: `top: ${list[0].doctor} · ${money(list[0].revenue)} paid` }, link: { tab: "orderreports", view: "doctors" }, go: "orderreports" };
  }
  const d = stats.find((x) => x.doctor === doctor) || { purchases: 0, revenue: 0, waiting: 0, openQuotes: 0 };
  const p = pipe.find((x) => x.doctor === doctor) || { counts: {}, total: 0 };
  const mine = orders.filter((o) => o.doctor === doctor);
  const patients = new Set(mine.map((o) => o.patient)).size;
  if (stage) {
    const n = p.counts[stage] || 0, label = stageLabel(stage).toLowerCase();
    return { text: n ? `${doctor} has ${n} order line${n === 1 ? "" : "s"} ${label === "open quotes" ? "as open quotes" : `that ${n === 1 ? "is" : "are"} ${label}`}.` : `${doctor} has nothing ${label} right now.`, card: n ? { big: String(n), label: `${label} · ${doctor}`, tone: stage === "late" || stage === "pay" ? "warn" : "plain" } : undefined, link: { tab: "orderreports", view: "doctors", doctor, stage: n ? stage : undefined }, go: "orderreports" };
  }
  const stuck = PIPELINE_STAGES.filter(([id]) => (p.counts[id] || 0) > 0).map(([id, label]) => `${p.counts[id]} ${(p.counts[id] === 1 ? label.replace(/quotes$/i, "quote") : label).toLowerCase()}`);
  const text = `${doctor}: ${patients} patient${patients === 1 ? "" : "s"} seen, ${d.purchases} purchase${d.purchases === 1 ? "" : "s"} (${mine.length} order line${mine.length === 1 ? "" : "s"}), ${money(d.revenue)} paid so far${d.waiting ? ` and ${money(d.waiting)} waiting for payment` : ""}.\n${stuck.length ? `Right now: ${stuck.join(", ")}.` : "Nothing is stuck right now."}`;
  return { text, card: { big: String(patients), label: `patients seen · ${doctor}`, sub: `${d.purchases} purchase${d.purchases === 1 ? "" : "s"} · ${money(d.revenue)} paid`, tone: "ok" }, link: { tab: "orderreports", view: "doctors", doctor }, go: "orderreports" };
}

/* ---------------- understanding a question without the AI ---------------- */
const SALES_WORDS = /\b(sales?|sold|revenue|turnover|made|make|earn(?:ed|ings)?|income|takings|brought in|collected|how much (?:did|have) we)\b/;

/** Questions Pep can answer on his own (sales for any period, doctors). null = not one of these. */
export function localIntent(text, { todayISO, doctors, clinicName }) {
  let q = String(text || "").toLowerCase();
  if (clinicName) q = q.split(String(clinicName).toLowerCase()).join(" "); // "the Gajer Practice" is the clinic, not a doctor
  const doctor = findDoctor(q, doctors || []);
  const asksDoctors = /\bdoctors?\b|\bdr\b|\bproviders?\b|\bphysicians?\b/.test(q);
  if (doctor || (asksDoctors && !SALES_WORDS.test(q))) return { intent: "doctor", doctor, stage: doctor ? stageOf(q) : null };
  const paidWords = /\bpaid\b/.test(q) && !/owe|unpaid|waiting|pending|not paid|still/.test(q);
  if (SALES_WORDS.test(q) || paidWords) {
    const period = parsePeriod(q, todayISO);
    if (period || /\b(sales|revenue)\b/.test(q)) return { intent: "sales", period: period || parsePeriod("this month", todayISO) };
  }
  return null;
}
