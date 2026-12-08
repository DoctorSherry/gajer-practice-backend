/* Pure helpers over the Orders sheet rows. No clinic rules live here: every threshold
   (alert days, follow-up days, trend weeks, time zone) is passed in from the Settings tab. */

const DAY = 86400000;

export function parseDate(s) {
  if (!s) return null;
  const m = String(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const d = m ? new Date(+m[3], +m[1] - 1, +m[2]) : new Date(s);
  return isNaN(d) ? null : d;
}

export function todayIn(tz) {
  const parts = new Date().toLocaleDateString("en-US", { timeZone: tz }).split("/");
  return new Date(+parts[2], +parts[0] - 1, +parts[1]);
}
export function todayString(tz) {
  return new Date().toLocaleDateString("en-US", { timeZone: tz });
}
export function daysBetween(from, to) {
  if (!from || !to) return 0;
  return Math.round((to - from) / DAY);
}

const isPurchase = (o) => o.type === "purchase";
const isPaid = (o) => o.paymentStatus === "paid";

/** Purchases waiting on payment, grouped per patient+visit. */
export function pendingPayments(orders, tz, alertDays) {
  const today = todayIn(tz);
  const groups = new Map();
  orders.filter((o) => isPurchase(o) && !isPaid(o)).forEach((o) => {
    const key = `${o.patient}|${o.visitId}`;
    if (!groups.has(key)) groups.set(key, { key, patient: o.patient, visitId: o.visitId, date: o.date, doctor: o.doctor, lines: [] });
    groups.get(key).lines.push(o);
  });
  return [...groups.values()].map((g) => {
    const waiting = daysBetween(parseDate(g.date), today);
    return {
      ...g,
      total: g.lines.reduce((n, l) => n + (Number(l.patientPrice) || 0), 0),
      daysWaiting: waiting,
      overdue: waiting >= alertDays,
    };
  }).sort((a, b) => b.daysWaiting - a.daysWaiting);
}

export function paidToday(orders, tz) {
  const t = todayString(tz);
  return orders.filter((o) => isPurchase(o) && isPaid(o) && o.paymentDate === t);
}

export const bySupply = (orders, status) => orders.filter((o) => o.supplyStatus === status);
export const awaitingInstructions = (orders) => orders.filter((o) => o.status === "Awaiting Instructions");

/** Lines to place with the supplier, summed by peptide. */
export function shoppingList(orders) {
  const map = new Map();
  bySupply(orders, "To order").forEach((o) => {
    const k = o.peptide;
    if (!map.has(k)) map.set(k, { peptide: k, lines: 0, units: 0, patients: new Set() });
    const r = map.get(k);
    r.lines += 1;
    r.units += Number(o.units) || 0;
    r.patients.add(o.patient);
  });
  return [...map.values()].map((r) => ({ ...r, patients: r.patients.size })).sort((a, b) => b.lines - a.lines);
}

/** Visits that stayed consultation-only longer than `days`. */
export function quoteFollowUps(orders, tz, days) {
  const today = todayIn(tz);
  const groups = new Map();
  orders.filter((o) => o.type !== "purchase").forEach((o) => {
    if (!groups.has(o.visitId)) groups.set(o.visitId, { visitId: o.visitId, patient: o.patient, date: o.date, peptides: [], total: 0 });
    const g = groups.get(o.visitId);
    g.peptides.push(o.peptide);
    g.total += Number(o.patientPrice) || 0;
  });
  return [...groups.values()]
    .map((g) => ({ ...g, ageDays: daysBetween(parseDate(g.date), today) }))
    .filter((g) => g.ageDays >= days)
    .sort((a, b) => b.ageDays - a.ageDays);
}

function monthKey(d) { return `${d.getFullYear()}-${d.getMonth()}`; }

export function kpis(orders, tz) {
  const today = todayIn(tz);
  const paid = orders.filter((o) => isPurchase(o) && isPaid(o));
  const inMonth = paid.filter((o) => { const d = parseDate(o.paymentDate); return d && monthKey(d) === monthKey(today); });
  const lastMonthDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const inLast = paid.filter((o) => { const d = parseDate(o.paymentDate); return d && monthKey(d) === monthKey(lastMonthDate); });
  const sum = (rows) => rows.reduce((n, o) => n + (Number(o.patientPrice) || 0), 0);
  const unpaid = orders.filter((o) => isPurchase(o) && !isPaid(o));
  const visitsPurchased = new Set(orders.filter(isPurchase).map((o) => o.visitId)).size;
  const visitsQuoted = new Set(orders.filter((o) => !isPurchase(o)).map((o) => o.visitId)).size;
  return {
    monthRevenue: sum(inMonth),
    lastMonthRevenue: sum(inLast),
    awaitingPayment: sum(unpaid),
    awaitingPaymentCount: new Set(unpaid.map((o) => o.visitId)).size,
    toOrder: bySupply(orders, "To order").length,
    inTransit: bySupply(orders, "In transit").length,
    late: bySupply(orders, "Late").length,
    awaitingInstructions: awaitingInstructions(orders).length,
    visitsPurchased,
    visitsQuoted,
    conversion: visitsPurchased + visitsQuoted > 0 ? visitsPurchased / (visitsPurchased + visitsQuoted) : null,
  };
}

/** Paid revenue per week, oldest first, for the last `weeks` weeks (weeks start on Monday). */
export function weeklyRevenue(orders, tz, weeks) {
  const today = todayIn(tz);
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const buckets = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = new Date(monday); start.setDate(monday.getDate() - i * 7);
    buckets.push({ start, total: 0 });
  }
  orders.filter((o) => isPurchase(o) && isPaid(o)).forEach((o) => {
    const d = parseDate(o.paymentDate);
    if (!d) return;
    for (let i = buckets.length - 1; i >= 0; i--) {
      if (d >= buckets[i].start) { buckets[i].total += Number(o.patientPrice) || 0; break; }
    }
  });
  return buckets;
}

export function topPeptides(orders, n = 5) {
  const map = new Map();
  orders.filter((o) => isPurchase(o) && isPaid(o)).forEach((o) => {
    if (!map.has(o.peptide)) map.set(o.peptide, { peptide: o.peptide, revenue: 0, lines: 0 });
    const r = map.get(o.peptide); r.revenue += Number(o.patientPrice) || 0; r.lines += 1;
  });
  return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, n);
}

/** Pipeline counts, in the order a purchase moves through the office. */
export function funnel(orders) {
  const p = orders.filter(isPurchase);
  const visits = (rows) => new Set(rows.map((o) => o.visitId)).size;
  return [
    { label: "Quoted only", count: visits(orders.filter((o) => !isPurchase(o))) },
    { label: "Agreed to buy", count: visits(p) },
    { label: "Paid", count: visits(p.filter(isPaid)) },
    { label: "Ordered from supplier", count: visits(p.filter((o) => o.ordered === "Y")) },
    { label: "Received", count: visits(p.filter((o) => o.receivedDate)) },
    { label: "Instructions sent", count: visits(p.filter((o) => o.instructionsSent === "Y")) },
  ];
}

export function patientSummary(orders, patientId) {
  const rows = orders.filter((o) => o.patient.toLowerCase() === String(patientId).toLowerCase());
  return rows;
}
