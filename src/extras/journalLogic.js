/* Pure helpers for the Transaction Journal (no network, no React). Nothing about the practice is
   built in: discounts, extra fees, payment methods, locations and prices are passed in from the sheets. */

/** Kept only to flag these lines on screen. Like the Transaction Journal, every line's total counts in the reports (no-charge lines are saved with a $0 total). */
export const isNoCash = (payment) => /^\s*(no charge|not collected)/i.test(String(payment || ""));
export const money2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
/** What a journal line counts for in the reports: its total, exactly as the Transaction Journal did. Refunds are already negative. */
export const revenueOf = (t) => Number(t.total) || 0;
/** Money actually received: "Not Collected" and "No Charge" lines add nothing here. Estimated = revenueOf, Collected = collectedOf. */
export const isNotCollected = (payment) => /^\s*not collected/i.test(String(payment || ""));
/** Money still owed: only lines marked "Not Collected". "No Charge (tracking only)" lines are never money to collect. */
export const uncollectedOf = (t) => (isNotCollected(t.payment) ? Number(t.total) || 0 : 0);
export const collectedOf = (t) => (isNoCash(t.payment) ? 0 : Number(t.total) || 0);

/** Price x quantity, minus the discount, plus the extra fee, never below $0. Same rule the Transaction Journal always used.
 *  discount: { kind: "none" | "preset" | "percent" | "flat", preset?: {name,type,value}, value?: number }
 *  addendum: { on: boolean, label?: string, value?: number } */
export function computeTotal({ price, qty, discount = { kind: "none" }, addendum = { on: false } }) {
  const p = Number(price), q = Number(qty);
  if (!Number.isFinite(p) || !Number.isFinite(q)) return { total: null, discountLabel: "None", addendumLabel: "None" };
  let total = p * q;
  let discountLabel = "None";
  if (discount.kind === "preset" && discount.preset) {
    const d = discount.preset;
    total = d.type === "flat" ? total - d.value : total - total * (d.value / 100);
    discountLabel = d.name;
  } else if ((discount.kind === "percent" || discount.kind === "flat") && Number(discount.value) > 0) {
    const v = Number(discount.value);
    if (discount.kind === "percent") { total -= total * (v / 100); discountLabel = `${v}%`; }
    else { total -= v; discountLabel = `$${v.toFixed(2)}`; }
  }
  let addendumLabel = "None";
  if (addendum.on && Number(addendum.value) > 0) {
    total += Number(addendum.value);
    addendumLabel = `${addendum.label || "Custom Addendum"}: $${Number(addendum.value).toFixed(2)}`;
  }
  return { total: money2(Math.max(0, total)), discountLabel, addendumLabel };
}

/** A refund is a new line with a negative quantity and total, capped at the original amount. Returns { error } or { record }. */
export function refundRecord(original, amount, reason, todayISO) {
  if (original.isRefund) return { error: "A refund can't be refunded." };
  const max = Math.abs(Number(original.total) || 0);
  const a = Number(amount);
  if (!Number.isFinite(a) || a <= 0) return { error: "Enter a refund amount above $0." };
  if (a > max + 0.0001) return { error: `A refund can't be more than the original $${max.toFixed(2)}.` };
  const ratio = max ? a / max : 0;
  // Same as the Transaction Journal: the refund line keeps the original sale's date, so a month's report nets out the sale it belongs to.
  const rec = { ...original, id: undefined, isRefund: true, discount: "N/A", addendum: "N/A",
    qty: -Number((Math.abs(Number(original.qty) || 0) * ratio).toFixed(4)), total: -money2(a),
    notes: [original.notes, `Refunded $${a.toFixed(2)}${String(reason || "").trim() ? `: ${String(reason).trim()}` : ""}`].filter(Boolean).join(" | ") };
  return { record: rec };
}

const ymd = (iso) => ({ y: +iso.slice(0, 4), m: +iso.slice(5, 7), d: +iso.slice(8, 10) });
const quarterOf = (m) => Math.ceil(m / 3);
const daysIn = (y, m) => new Date(y, m, 0).getDate();

/** Totals for today / this month / this quarter / this year, with straight-line projections and the number of active customers. */
export function periodTotals(txns, todayISO) {
  const t = ymd(todayISO), q = quarterOf(t.m);
  const out = { today: 0, month: 0, quarter: 0, year: 0, cToday: 0, cMonth: 0, cQuarter: 0, cYear: 0, uToday: 0, uMonth: 0, uQuarter: 0, uYear: 0, activeMonth: new Set(), activeQuarter: new Set(), activeYear: new Set() };
  txns.forEach((x) => {
    if (!x.date) return;
    const d = ymd(x.date), r = revenueOf(x), c = collectedOf(x), u = uncollectedOf(x);
    if (x.date === todayISO) { out.today += r; out.cToday += c; out.uToday += u; }
    if (d.y === t.y && d.m === t.m) { out.month += r; out.cMonth += c; out.uMonth += u; out.activeMonth.add(x.customer); }
    if (d.y === t.y && quarterOf(d.m) === q) { out.quarter += r; out.cQuarter += c; out.uQuarter += u; out.activeQuarter.add(x.customer); }
    if (d.y === t.y) { out.year += r; out.cYear += c; out.uYear += u; out.activeYear.add(x.customer); }
  });
  const qStart = new Date(t.y, (q - 1) * 3, 1), qEnd = new Date(t.y, (q - 1) * 3 + 3, 0);
  const qDays = Math.round((qEnd - qStart) / 86400000) + 1;
  const qElapsed = Math.round((new Date(t.y, t.m - 1, t.d) - qStart) / 86400000) + 1;
  return {
    today: money2(out.today), month: money2(out.month), quarter: money2(out.quarter), year: money2(out.year),
    cToday: money2(out.cToday), cMonth: money2(out.cMonth), cQuarter: money2(out.cQuarter), cYear: money2(out.cYear),
    uToday: money2(out.uToday), uMonth: money2(out.uMonth), uQuarter: money2(out.uQuarter), uYear: money2(out.uYear),
    projMonth: money2((out.month / Math.max(t.d, 1)) * daysIn(t.y, t.m)),
    projQuarter: money2((out.quarter / Math.max(qElapsed, 1)) * qDays),
    activeMonth: out.activeMonth.size, activeQuarter: out.activeQuarter.size, activeYear: out.activeYear.size,
    quarterNo: q, daysLeftInMonth: daysIn(t.y, t.m) - t.d,
  };
}

/** Revenue grouped by any key (location, payment method, month, ...), biggest first. */
export function groupRevenue(txns, keyFn) {
  const map = new Map();
  txns.forEach((x) => {
    const k = keyFn(x) || "Not recorded";
    const r = map.get(k) || { key: k, revenue: 0, lines: 0 };
    r.revenue += revenueOf(x); r.lines += 1; map.set(k, r);
  });
  return [...map.values()].map((r) => ({ ...r, revenue: money2(r.revenue) })).sort((a, b) => b.revenue - a.revenue);
}

/** Revenue per month, oldest first, for the given year (null = every month there is data for). */
export function monthlySeries(txns, year = null) {
  const map = new Map();
  txns.forEach((x) => {
    if (!x.date) return;
    const ym = x.date.slice(0, 7);
    if (year && !ym.startsWith(String(year))) return;
    map.set(ym, (map.get(ym) || 0) + revenueOf(x));
  });
  return [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([ym, total]) => ({ ym, total: money2(total) }));
}

/** Revenue per day of one month ("2026-12"): [{ day, total, count }] */
export function dailySeries(txns, ym) {
  const [y, m] = ym.split("-").map(Number);
  const out = Array.from({ length: daysIn(y, m) }, (_, i) => ({ day: i + 1, total: 0, count: 0 }));
  txns.forEach((x) => { if (x.date && x.date.startsWith(ym)) { const d = +x.date.slice(8, 10); out[d - 1].total += revenueOf(x); out[d - 1].count += 1; } });
  return out.map((d) => ({ ...d, total: money2(d.total) }));
}

/** Month report: category -> items with quantity and revenue; categories come from the price list. */
export function categoryReport(txns, inventory, ym) {
  const catOf = new Map(inventory.map((i) => [String(i.name).toLowerCase(), i.category]));
  const cats = new Map();
  txns.filter((x) => x.date && x.date.startsWith(ym)).forEach((x) => {
    const cat = catOf.get(String(x.productName).toLowerCase()) || "Uncategorized / removed from price list";
    const c = cats.get(cat) || { category: cat, revenue: 0, items: new Map() };
    const it = c.items.get(x.productName) || { name: x.productName, qty: 0, revenue: 0 };
    it.qty += Number(x.qty) || 0; it.revenue += revenueOf(x);
    c.revenue += revenueOf(x); c.items.set(x.productName, it); cats.set(cat, c);
  });
  return [...cats.values()].map((c) => ({ category: c.category, revenue: money2(c.revenue), items: [...c.items.values()].map((i) => ({ ...i, revenue: money2(i.revenue) })).sort((a, b) => b.revenue - a.revenue) })).sort((a, b) => b.revenue - a.revenue);
}

/** Does a journal line match a search box? (customer, product, notes, payment, location, id) */
export function txnMatches(t, q) {
  const s = String(q || "").trim().toLowerCase();
  if (!s) return true;
  return [t.customer, t.productName, t.notes, t.payment, t.location, t.id, t.discount, t.addendum].some((v) => String(v || "").toLowerCase().includes(s));
}

/** Parse a CSV text (quoted fields, commas, newlines) into an array of arrays. */
export function parseCsv(text) {
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((v) => String(v).trim() !== ""));
}
export const csvEscape = (v) => { const s = String(v ?? ""); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (header, rows) => [header, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
