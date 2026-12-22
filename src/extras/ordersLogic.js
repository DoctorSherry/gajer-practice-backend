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
/** Marked paid, but "No Charge" and "Not Collected" mean no money came in, so they never count as revenue. The order itself still moves on. */
const noCash = (o) => /^\s*(no charge|not collected)/i.test(String(o.collectionMethod || ""));
const isRevenue = (o) => isPaid(o) && !noCash(o);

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
  return orders.filter((o) => isPurchase(o) && isRevenue(o) && o.paymentDate === t);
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
  const paid = orders.filter((o) => isPurchase(o) && isRevenue(o));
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
  orders.filter((o) => isPurchase(o) && isRevenue(o)).forEach((o) => {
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
  orders.filter((o) => isPurchase(o) && isRevenue(o)).forEach((o) => {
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

/* ---------- Insights helpers (everything below is computed from the Orders rows) ---------- */

const sumPrice = (rows) => rows.reduce((n, o) => n + (Number(o.patientPrice) || 0), 0);
export const paidLines = (orders) => orders.filter((o) => isPurchase(o) && isRevenue(o));
const paidPurchases = (orders) => orders.filter((o) => isPurchase(o) && isRevenue(o));
export const monthLabel = (d) => d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });

/** Paid revenue per calendar month, oldest first, only months that have data between the first and last paid month. */
export function monthlyRevenue(orders) {
  const rows = paidPurchases(orders).map((o) => ({ d: parseDate(o.paymentDate), p: Number(o.patientPrice) || 0 })).filter((r) => r.d);
  if (!rows.length) return [];
  const min = new Date(Math.min(...rows.map((r) => r.d)));
  const max = new Date(Math.max(...rows.map((r) => r.d)));
  const out = [];
  for (let d = new Date(min.getFullYear(), min.getMonth(), 1); d <= max; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    out.push({ start: new Date(d), total: 0, visits: new Set() });
  }
  paidPurchases(orders).forEach((o) => {
    const d = parseDate(o.paymentDate);
    if (!d) return;
    const b = out.find((x) => x.start.getFullYear() === d.getFullYear() && x.start.getMonth() === d.getMonth());
    if (b) { b.total += Number(o.patientPrice) || 0; b.visits.add(o.visitId); }
  });
  return out.map((b) => ({ ...b, visits: b.visits.size }));
}

/** Everything paid in one calendar month (start = first day of that month): totals, best peptides and how patients paid. */
export function monthDetail(orders, start) {
  const rows = paidPurchases(orders).filter((o) => { const d = parseDate(o.paymentDate); return d && d.getFullYear() === start.getFullYear() && d.getMonth() === start.getMonth(); });
  const sum = (list) => list.reduce((n, o) => n + (Number(o.patientPrice) || 0), 0);
  const group = (keyOf) => {
    const map = new Map();
    rows.forEach((o) => { const k = keyOf(o); if (!map.has(k)) map.set(k, { key: k, revenue: 0, lines: 0 }); const r = map.get(k); r.revenue += Number(o.patientPrice) || 0; r.lines += 1; });
    return [...map.values()].sort((a, b) => b.revenue - a.revenue);
  };
  const visits = new Set(rows.map((o) => o.visitId));
  const patients = new Set(rows.map((o) => o.patient));
  const total = sum(rows);
  return { total, lines: rows.length, visits: visits.size, patients: patients.size, avgVisit: visits.size ? total / visits.size : null, peptides: group((o) => o.peptide), methods: group((o) => o.collectionMethod || "Not recorded") };
}

/** Paid revenue grouped by how the patient paid (labels come straight from the sheet). */
export function revenueByMethod(orders, since = null) {
  const map = new Map();
  paidPurchases(orders).forEach((o) => {
    if (since) { const d = parseDate(o.paymentDate); if (!d || d < since) return; }
    const k = o.collectionMethod || "Not recorded";
    if (!map.has(k)) map.set(k, { method: k, revenue: 0, lines: 0 });
    const r = map.get(k); r.revenue += Number(o.patientPrice) || 0; r.lines += 1;
  });
  return [...map.values()].sort((a, b) => b.revenue - a.revenue);
}

export function salesSummary(orders, tz) {
  const today = todayIn(tz);
  const paid = paidPurchases(orders);
  const inYear = paid.filter((o) => { const d = parseDate(o.paymentDate); return d && d.getFullYear() === today.getFullYear(); });
  const paidVisits = new Set(paid.map((o) => o.visitId)).size;
  const todayRows = paidToday(orders, tz);
  return {
    yearRevenue: sumPrice(inYear),
    allTimeRevenue: sumPrice(paid),
    paidVisits,
    avgVisit: paidVisits ? sumPrice(paid) / paidVisits : null,
    todayRevenue: sumPrice(todayRows),
    todayLines: todayRows.length,
  };
}

/** One row per doctor: quotes, purchases, conversion, revenue. */
export function doctorStats(orders) {
  const map = new Map();
  const get = (name) => {
    const k = name || "Unknown";
    if (!map.has(k)) map.set(k, { doctor: k, quoted: new Set(), bought: new Set(), paidVisits: new Set(), revenue: 0, waiting: 0 });
    return map.get(k);
  };
  orders.forEach((o) => {
    const d = get(o.doctor);
    if (isPurchase(o)) {
      d.bought.add(o.visitId);
      if (isRevenue(o)) { d.paidVisits.add(o.visitId); d.revenue += Number(o.patientPrice) || 0; }
      else d.waiting += Number(o.patientPrice) || 0;
    } else d.quoted.add(o.visitId);
  });
  return [...map.values()].map((d) => {
    const q = d.quoted.size, b = d.bought.size;
    return { doctor: d.doctor, openQuotes: q, purchases: b, paidVisits: d.paidVisits.size, conversion: q + b ? b / (q + b) : null, revenue: d.revenue, waiting: d.waiting, avgVisit: d.paidVisits.size ? d.revenue / d.paidVisits.size : null };
  }).sort((a, b) => b.revenue - a.revenue);
}

/** Where each order is stuck, per doctor: waiting for payment, yet to order from the supplier, on the way, late, waiting for instructions, and quotes nobody has said yes to. */
export const PIPELINE_STAGES = [
  ["pay", "Waiting for payment", (o) => isPurchase(o) && !isPaid(o)],
  ["toOrder", "Yet to order", (o) => o.supplyStatus === "To order"],
  ["transit", "On the way", (o) => o.supplyStatus === "In transit"],
  ["late", "Late", (o) => o.supplyStatus === "Late"],
  ["instr", "Waiting for instructions", (o) => o.status === "Awaiting Instructions"],
  ["quotes", "Open quotes", (o) => !isPurchase(o)],
];
export function doctorPipeline(orders) {
  const map = new Map();
  orders.forEach((o) => {
    const k = o.doctor || "Unknown";
    if (!map.has(k)) map.set(k, { doctor: k, counts: Object.fromEntries(PIPELINE_STAGES.map(([id]) => [id, 0])), total: 0 });
    const d = map.get(k);
    PIPELINE_STAGES.forEach(([id, , test]) => { if (test(o)) { d.counts[id] += 1; } });
  });
  const rows = [...map.values()].map((d) => ({ ...d, total: PIPELINE_STAGES.filter(([id]) => id !== "quotes").reduce((n, [id]) => n + d.counts[id], 0) }));
  return rows.sort((a, b) => b.total - a.total || a.doctor.localeCompare(b.doctor));
}
/** The order lines behind one number in the table above. */
export function pipelineLines(orders, doctor, stage) {
  const test = (PIPELINE_STAGES.find(([id]) => id === stage) || [])[2];
  if (!test) return [];
  return orders.filter((o) => (o.doctor || "Unknown") === doctor && test(o));
}

/** Supplier side: lead times, spend vs what patients paid (only lines where an actual cost was entered). */
export function supplyStats(orders, tz) {
  const today = todayIn(tz);
  const purchases = orders.filter((o) => isPurchase(o) && isRevenue(o));
  const received = purchases.filter((o) => o.receivedDate && o.orderDate);
  const leads = received.map((o) => daysBetween(parseDate(o.orderDate), parseDate(o.receivedDate))).filter((n) => n >= 0);
  const costed = purchases.filter((o) => o.actualCost !== "" && o.actualCost !== undefined && o.actualCost !== null);
  const cost = costed.reduce((n, o) => n + (Number(o.actualCost) || 0), 0);
  const revenue = sumPrice(costed);
  const transit = bySupply(orders, "In transit").concat(bySupply(orders, "Late")).map((o) => ({ ...o, daysOut: o.orderDate ? daysBetween(parseDate(o.orderDate), today) : null }));
  const oldest = transit.filter((o) => o.daysOut !== null).sort((a, b) => b.daysOut - a.daysOut)[0] || null;
  const onTime = received.filter((o) => o.expectedArrival && parseDate(o.receivedDate) && parseDate(o.expectedArrival));
  return {
    toOrder: bySupply(orders, "To order").length,
    inTransit: bySupply(orders, "In transit").length,
    late: bySupply(orders, "Late").length,
    received: bySupply(orders, "Received").length,
    avgLeadDays: leads.length ? leads.reduce((a, b) => a + b, 0) / leads.length : null,
    leadSamples: leads.length,
    spend: cost, costedRevenue: revenue, costedLines: costed.length,
    margin: revenue ? (revenue - cost) / revenue : null,
    oldestOut: oldest,
    onTimeRate: onTime.length ? onTime.filter((o) => parseDate(o.receivedDate) <= parseDate(o.expectedArrival)).length / onTime.length : null,
    onTimeSamples: onTime.length,
    withoutCost: purchases.filter((o) => o.ordered === "Y" && (o.actualCost === "" || o.actualCost === undefined)).length,
  };
}

/** Patients: repeat buyers, biggest patients, memberships and their shipments. */
export function patientStats(orders, tz, dueSoonDays) {
  const today = todayIn(tz);
  const byPatient = new Map();
  orders.forEach((o) => {
    const k = o.patient;
    if (!byPatient.has(k)) byPatient.set(k, { patient: k, visits: new Set(), revenue: 0, last: null });
    const p = byPatient.get(k);
    if (isPurchase(o)) {
      p.visits.add(o.visitId);
      if (isRevenue(o)) p.revenue += Number(o.patientPrice) || 0;
      const d = parseDate(o.date);
      if (d && (!p.last || d > p.last)) p.last = d;
    }
  });
  const buyers = [...byPatient.values()].filter((p) => p.visits.size > 0);
  const memberLines = orders.filter((o) => isPurchase(o) && o.isMembership === "Y" && o.shipmentStatus !== "Membership Complete");
  const dueSoon = memberLines.filter((o) => { const d = parseDate(o.nextShipDue); return d && daysBetween(today, d) <= dueSoonDays; });
  return {
    patientsWithOrders: byPatient.size,
    buyers: buyers.length,
    repeatBuyers: buyers.filter((p) => p.visits.size > 1).length,
    top: buyers.sort((a, b) => b.revenue - a.revenue).slice(0, 8).map((p) => ({ patient: p.patient, revenue: p.revenue, visits: p.visits.size })),
    membershipLines: memberLines.length,
    membershipPatients: new Set(memberLines.map((o) => o.patient)).size,
    shipmentsDueSoon: dueSoon.length,
    paused: memberLines.filter((o) => o.shipmentStatus === "Paused").length,
    memberRevenue: sumPrice(orders.filter((o) => isPurchase(o) && isRevenue(o) && o.isMembership === "Y")),
  };
}

/** How long unpaid purchases have been waiting, in groups of days (cut-offs come from the alert setting). */
export function waitingAges(orders, tz, alertDays) {
  const groups = pendingPayments(orders, tz, alertDays);
  const fresh = groups.filter((g) => g.daysWaiting < alertDays);
  const over = groups.filter((g) => g.daysWaiting >= alertDays);
  return { fresh: { n: fresh.length, total: fresh.reduce((n, g) => n + g.total, 0) }, over: { n: over.length, total: over.reduce((n, g) => n + g.total, 0) }, oldest: groups[0] || null };
}


/** Paid revenue per day for the last `weeks` calendar weeks (Monday first), for the "busy days" circles. */
export function dailyRevenue(orders, tz, weeks = 5) {
  const today = todayIn(tz);
  const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const first = new Date(monday); first.setDate(monday.getDate() - (weeks - 1) * 7);
  const byDay = new Map();
  paidPurchases(orders).forEach((o) => {
    const d = parseDate(o.paymentDate); if (!d) return;
    const k = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    byDay.set(k, (byDay.get(k) || 0) + (Number(o.patientPrice) || 0));
  });
  const out = [];
  for (let w = 0; w < weeks; w++) {
    const row = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(first); d.setDate(first.getDate() + w * 7 + i);
      const k = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      row.push({ date: d, total: byDay.get(k) || 0, today: d.getTime() === today.getTime(), future: d > today, label: d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) });
    }
    out.push(row);
  }
  return out;
}

/** Start date for a "This month / Last 30 days / Last 90 days / All time" button (null = no limit). */
export function rangeStart(range, tz) {
  const today = todayIn(tz);
  if (range === "month") return new Date(today.getFullYear(), today.getMonth(), 1);
  if (range === "30" || range === "90") return new Date(today.getFullYear(), today.getMonth(), today.getDate() - Number(range));
  return null;
}
export const RANGES = [["month", "This month"], ["30", "30 days"], ["90", "90 days"], ["all", "All time"]];

/** Open orders counted by where they are in the supplier process. */
export function stageCounts(orders) {
  const n = (st) => bySupply(orders, st).length;
  return [
    { name: "Ready to order", value: n("To order") },
    { name: "On the way", value: n("In transit") },
    { name: "Late", value: n("Late") },
    { name: "Waiting for patient instructions", value: awaitingInstructions(orders).length },
  ];
}

/** Every purchase visit counted once, at the step where it is stuck right now (its least-finished item decides). */
export function purchaseStages(orders) {
  const byVisit = new Map();
  orders.filter(isPurchase).forEach((o) => { if (!byVisit.has(o.visitId)) byVisit.set(o.visitId, []); byVisit.get(o.visitId).push(o); });
  const out = { pay: 0, order: 0, way: 0, tell: 0, done: 0 };
  byVisit.forEach((rows) => {
    if (rows.some((o) => !isPaid(o))) out.pay++;
    else if (rows.some((o) => o.ordered !== "Y")) out.order++;
    else if (rows.some((o) => !o.receivedDate)) out.way++;
    else if (rows.some((o) => o.instructionsSent !== "Y")) out.tell++;
    else out.done++;
  });
  return out;
}

/** Show "Tirzepatide \\ Vial \\ 20mg" as "Tirzepatide · Vial · 20mg". Only for display; the stored text is unchanged. */
export const prettyPeptide = (p) => String(p == null ? "" : p).replace(/\s*\\\s*/g, " · ");

/** "Name \ Vendor Vial \ 22mg" -> { name: "Name", detail: "Vendor Vial · 22mg" } so lists can show the name big and the rest small. */
export const splitPeptide = (p) => {
  const parts = String(p == null ? "" : p).split(/\s*\\\s*/).map((x) => x.trim()).filter(Boolean);
  return { name: parts[0] || "", detail: parts.slice(1).join(" · ") };
};
