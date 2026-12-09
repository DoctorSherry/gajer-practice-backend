import React, { useMemo, useState } from "react";
import { BarChart3, Stethoscope, Truck, Users, Wallet, CalendarDays, Receipt, CreditCard, Clock, Package } from "lucide-react";
import { C, FONT_DISPLAY, FONT_MONO, money } from "../theme";
import { Card, Kpi, Pill, Empty, PageHeader, Help, RingKpi, Chips } from "./ui";
import { AreaChart, DonutLegend, RankBars, Funnel, Ring, Sparkline, Initials } from "./charts";
import {
  monthlyRevenue, monthLabel, revenueByMethod, salesSummary, doctorStats, supplyStats, patientStats,
  weeklyRevenue, topPeptides, kpis, waitingAges, funnel, rangeStart, RANGES, stageCounts,
} from "./ordersLogic";

const pct = (n) => (n === null || n === undefined ? "—" : `${Math.round(n * 100)}%`);
const days = (n) => (n === null || n === undefined ? "—" : `${n.toFixed(1)} days`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
const SHORT = { "Agreed to buy": "Agreed", Paid: "Paid", "Ordered from supplier": "Ordered", Received: "Received", "Instructions sent": "Patient told" };

const VIEWS = [
  ["sales", "Sales", BarChart3, "How much has been paid, when, and how."],
  ["doctors", "Doctors", Stethoscope, "How each doctor's quotes turn into purchases."],
  ["supply", "Ordering & profit", Truck, "How fast the supplier delivers, what it costs, and what is left over."],
  ["patients", "Patients & memberships", Users, "Who your best patients are and which shipping plans need attention."],
];

export default function Insights({ orders, config, loading, onGo, onOpenPatient }) {
  const [view, setView] = useState("sales");
  const s = config?.settings || {};
  const tz = s.timezone;

  const sales = useMemo(() => salesSummary(orders, tz), [orders, tz]);
  const months = useMemo(() => monthlyRevenue(orders), [orders]);
  const weeks = useMemo(() => weeklyRevenue(orders, tz, Number(s.dashboard_trend_weeks) || 1), [orders, tz, s.dashboard_trend_weeks]);
  const [range, setRange] = useState("all");
  const methods = useMemo(() => revenueByMethod(orders, rangeStart(range, tz)), [orders, tz, range]);
  const stagesNow = useMemo(() => stageCounts(orders), [orders]);
  const top = useMemo(() => topPeptides(orders, 8), [orders]);
  const k = useMemo(() => kpis(orders, tz), [orders, tz]);
  const docs = useMemo(() => doctorStats(orders), [orders]);
  const sup = useMemo(() => supplyStats(orders, tz), [orders, tz]);
  const pat = useMemo(() => patientStats(orders, tz, Number(s.shipment_due_soon_days) || 0), [orders, tz, s.shipment_due_soon_days]);
  const ages = useMemo(() => waitingAges(orders, tz, Number(s.pending_payment_alert_days) || 0), [orders, tz, s.pending_payment_alert_days]);
  const stages = useMemo(() => funnel(orders), [orders]);

  const delta = k.lastMonthRevenue > 0 ? Math.round(((k.monthRevenue - k.lastMonthRevenue) / k.lastMonthRevenue) * 100) : null;
  const current = VIEWS.find((v) => v[0] === view);
  const waitingTotal = docs.reduce((n, d) => n + d.waiting, 0);
  const owed = ages.over.total + ages.fresh.total;

  return (
    <div className="flex flex-col gap-4 tgp-tab-content">
      <PageHeader eyebrow="Insights" title={current[1]} help={current[3]} right={<div className="text-xs" style={{ color: C.inkSoft }}>Calculated live from your Orders sheet</div>} />

      <div className="flex gap-1 p-1 rounded-xl flex-wrap self-start" style={{ background: "#EAE3D5" }}>
        {VIEWS.map(([key, label, Icon]) => (
          <button key={key} onClick={() => setView(key)} className="px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2" style={{ background: view === key ? C.forest : "transparent", color: view === key ? "white" : C.inkSoft }}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {orders.length === 0 && (loading ? <Empty>Loading…</Empty> : <Empty>No orders yet — these pages fill in as soon as the first patient order is saved.</Empty>)}

      {orders.length > 0 && view === "sales" && (
        <>
          <div className="gp-grid-4">
            <Kpi icon={Wallet} label="Paid this month" value={money(k.monthRevenue)} delta={delta === null ? undefined : { text: `${delta >= 0 ? "+" : ""}${delta}% vs last month`, tone: delta >= 0 ? "good" : "bad" }} spark={<Sparkline values={weeks.map((w) => w.total)} />} />
            <Kpi icon={CalendarDays} label="Paid today" value={money(sales.todayRevenue)} hint={plural(sales.todayLines, "line")} tone={sales.todayLines ? "good" : "ink"} />
            <Kpi icon={Receipt} label="Paid this year" value={money(sales.yearRevenue)} hint={`all time ${money(sales.allTimeRevenue)}`} />
            <Kpi icon={CreditCard} label="Average visit" value={sales.avgVisit === null ? "—" : money(sales.avgVisit)} hint={`across ${plural(sales.paidVisits, "paid visit")}`} />
          </div>
          <div className="gp-grid-3">
            <Card className="gp-span-2" eyebrow="Month by month" title="Money collected">
              <Help>Each point is one calendar month. The dot on the right is the latest month.</Help>
              <AreaChart items={months.map((b, i) => ({ label: monthLabel(b.start), detail: b.start.toLocaleDateString("en-US", { month: "long", year: "numeric" }), value: b.total }))} fmt={money} ariaLabel="Paid revenue by month" />
            </Card>
            <Card eyebrow="How patients pay" title="By payment method">
              <div className="mb-3"><Chips options={RANGES} value={range} onChange={setRange} label="Date range" /></div>
              <RankBars rows={methods.map((m) => ({ name: m.method, value: m.revenue, note: plural(m.lines, "item") }))} fmt={money} empty="No payments in this time." />
              <Help>"Not recorded" means the payment was taken before methods were tracked.</Help>
            </Card>
          </div>
          <div className="gp-grid-2">
            <Card eyebrow="Best sellers" title="Top peptides by paid revenue">
              <RankBars rows={top.map((t) => ({ name: t.peptide, value: t.revenue }))} fmt={money} empty="No paid orders yet." />
            </Card>
            <Card eyebrow="Where orders are now" title="Open orders by stage">
              <Help>How many items are waiting at each step of the supplier process.</Help>
              <RankBars rows={stagesNow} fmt={(n) => String(n)} empty="Nothing open." />
            </Card>
          </div>
        </>
      )}

      {orders.length > 0 && view === "doctors" && (
        <>
          <div className="gp-grid-4">
            <Kpi icon={Stethoscope} label="Doctors with activity" value={docs.length} />
            <Kpi icon={Wallet} label="Top by paid revenue" value={docs[0] && docs[0].revenue > 0 ? docs[0].doctor : "—"} hint={docs[0] && docs[0].revenue > 0 ? money(docs[0].revenue) : "no paid orders yet"} tone="good" />
            <RingKpi label="Quotes that became purchases" tone="good" segs={[{ frac: k.conversion || 0, color: C.success }]} center={k.conversion === null ? "—" : pct(k.conversion)} font={15} hint="whole practice" />
            <Kpi icon={Clock} label="Waiting to be paid" value={money(waitingTotal)} tone={waitingTotal ? "warn" : "ink"} onClick={() => onGo("frontdesk")} />
          </div>
          <Card eyebrow="Doctors" title="Who is quoting, selling and collecting">
            <Help>"Open quotes" are quotes still waiting for a decision. Once a patient says yes, the visit moves to "Purchases".</Help>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-left" style={{ color: C.inkSoft }}>
                    <th className="py-2 pr-3 font-medium">Doctor</th>
                    <th className="py-2 pr-3 font-medium text-right">Open quotes</th>
                    <th className="py-2 pr-3 font-medium text-right">Purchases</th>
                    <th className="py-2 px-3 font-medium">Said yes</th>
                    <th className="py-2 pr-3 font-medium text-right">Paid revenue</th>
                    <th className="py-2 pr-3 font-medium text-right">Avg paid visit</th>
                    <th className="py-2 font-medium text-right">Waiting</th>
                  </tr>
                </thead>
                <tbody>
                  {docs.map((d) => (
                    <tr key={d.doctor} style={{ borderTop: `1px solid ${C.line}` }}>
                      <td className="py-3 pr-3"><div className="flex items-center gap-2.5"><Initials name={d.doctor} /><span className="font-medium">{d.doctor}</span></div></td>
                      <td className="py-3 pr-3 text-right" style={{ fontFamily: FONT_MONO }}>{d.openQuotes}</td>
                      <td className="py-3 pr-3 text-right" style={{ fontFamily: FONT_MONO }}>{d.purchases}</td>
                      <td className="py-3 px-3"><Ring segs={[{ frac: d.conversion || 0, color: C.success }]} center={pct(d.conversion)} size={46} stroke={6} font={11} /></td>
                      <td className="py-3 pr-3 text-right" style={{ fontFamily: FONT_MONO, fontWeight: 600 }}>{money(d.revenue)}</td>
                      <td className="py-3 pr-3 text-right" style={{ fontFamily: FONT_MONO }}>{d.avgVisit === null ? "—" : money(d.avgVisit)}</td>
                      <td className="py-3 text-right" style={{ fontFamily: FONT_MONO }}>{money(d.waiting)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Card eyebrow="Share of sales" title="Paid revenue by doctor">
            <DonutLegend rows={docs.map((d) => ({ name: d.doctor, value: d.revenue }))} fmt={money} empty="No paid orders yet." />
          </Card>
        </>
      )}

      {orders.length > 0 && view === "supply" && (
        <>
          <div className="gp-grid-4">
            <Kpi icon={Package} label="Ready to order" value={sup.toOrder} hint="paid, not yet ordered" tone={sup.toOrder ? "warn" : "ink"} onClick={() => onGo("ordering")} />
            <Kpi icon={Truck} label="On the way" value={sup.inTransit} hint={sup.oldestOut ? `oldest ordered ${plural(sup.oldestOut.daysOut, "day")} ago` : undefined} />
            <Kpi icon={Clock} label="Running late" value={sup.late} hint="past the expected date" tone={sup.late ? "bad" : "good"} onClick={() => onGo("ordering")} />
            <Kpi icon={Package} label="Delivered" value={sup.received} tone="good" />
          </div>
          <div className="gp-grid-3">
            <Card eyebrow="Supplier" title="How reliable is delivery?">
              <div className="flex flex-col gap-4">
                <div>
                  <div className="text-xs" style={{ color: C.inkSoft }}>Average time from ordering to delivery</div>
                  <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 26 }}>{days(sup.avgLeadDays)}</div>
                  <div className="text-xs" style={{ color: C.inkSoft }}>{sup.leadSamples ? `based on ${plural(sup.leadSamples, "delivered line")}` : "shows once an order has both an order date and a delivery date"}</div>
                </div>
                <div className="flex items-center gap-3">
                  <Ring segs={[{ frac: sup.onTimeRate || 0, color: sup.onTimeRate !== null && sup.onTimeRate < 0.8 ? C.clay : C.success }]} center={pct(sup.onTimeRate)} size={72} font={15} />
                  <div className="text-sm"><b>Arrived on time</b><div className="text-xs" style={{ color: C.inkSoft }}>{sup.onTimeSamples ? `${plural(sup.onTimeSamples, "delivery", "deliveries")}, on or before the expected date` : "shows once an expected date is entered"}</div></div>
                </div>
              </div>
            </Card>
            <Card className="gp-span-2" eyebrow="Money" title="Cost and what is left over">
              <Help>Only orders where you typed the real cost in Ordering are counted, so the numbers stay honest.</Help>
              <div className="flex items-center gap-6 flex-wrap">
                <Ring segs={[{ frac: sup.margin === null ? 0 : Math.max(sup.margin, 0), color: C.success }]} center={sup.margin === null ? "—" : pct(sup.margin)} sub="left over" size={112} stroke={12} font={22} />
                <div className="grid grid-cols-3 gap-4 flex-1" style={{ minWidth: 260 }}>
                  <div><div className="text-xs" style={{ color: C.inkSoft }}>Paid by patients</div><div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 20 }}>{money(sup.costedRevenue)}</div></div>
                  <div><div className="text-xs" style={{ color: C.inkSoft }}>Paid to supplier</div><div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 20 }}>{money(sup.spend)}</div></div>
                  <div><div className="text-xs" style={{ color: C.inkSoft }}>Left over</div><div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 20, color: C.success }}>{money(sup.costedRevenue - sup.spend)}</div></div>
                </div>
              </div>
              {sup.costedLines === 0 && <div className="text-sm mt-3" style={{ color: C.inkSoft }}>No costs entered yet. When you order, type the supplier's price in "Actual cost" and this fills in.</div>}
              {sup.withoutCost > 0 && <div className="flex items-center gap-2 text-sm mt-3"><Pill tone="amber">tip</Pill> {plural(sup.withoutCost, "ordered line")} {sup.withoutCost === 1 ? "has" : "have"} no cost entered yet.</div>}
            </Card>
          </div>
          <Card eyebrow="Pipeline" title="Where every purchase is"><Funnel stages={stages.slice(1).map((x) => ({ ...x, label: SHORT[x.label] || x.label }))} /></Card>
        </>
      )}

      {orders.length > 0 && view === "patients" && (
        <>
          <div className="gp-grid-4">
            <Kpi icon={Users} label="Patients who bought" value={pat.buyers} hint={`${pat.patientsWithOrders} with any order`} />
            <RingKpi label="Came back to buy again" tone="good" segs={[{ frac: pat.buyers ? pat.repeatBuyers / pat.buyers : 0, color: C.success }]} center={pat.repeatBuyers} hint={pat.buyers ? `${pct(pat.repeatBuyers / pat.buyers)} of buyers` : undefined} />
            <Kpi icon={Clock} label="Owe a payment" value={ages.over.n + ages.fresh.n} hint={`${money(owed)}${ages.over.n ? ` · ${ages.over.n} overdue` : ""}`} tone={ages.over.n ? "bad" : "warn"} onClick={() => onGo("frontdesk")} />
            <Kpi icon={Truck} label="Shipments due soon" value={pat.shipmentsDueSoon} hint={`${plural(pat.membershipPatients, "patient")} on a shipping plan`} tone={pat.shipmentsDueSoon ? "warn" : "ink"} onClick={() => onGo("orders")} />
          </div>
          <div className="gp-grid-2">
            <Card eyebrow="Best patients" title="Who has paid the most">
              {pat.top.length === 0 ? <Empty>No paid orders yet.</Empty> : (
                <div className="flex flex-col">
                  {pat.top.map((p, i) => (
                    <div key={p.patient} className="flex items-center justify-between gap-3 py-2.5" style={{ borderBottom: i < pat.top.length - 1 ? `1px solid ${C.line}` : "none" }}>
                      <div className="flex items-center gap-2.5 min-w-0"><Initials name={p.patient} /><button className="font-medium text-sm hover:underline truncate" onClick={() => onOpenPatient(p.patient)}>{p.patient}</button></div>
                      <div className="text-right shrink-0"><div style={{ fontFamily: FONT_MONO, fontWeight: 600, fontSize: 14 }}>{money(p.revenue)}</div><div className="text-xs" style={{ color: C.inkSoft }}>{plural(p.visits, "visit")}</div></div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
            <Card eyebrow="Shipping plans" title="Memberships at a glance">
              <Help>Patients who receive their peptides in monthly shipments instead of all at once.</Help>
              <div className="grid grid-cols-2 gap-3">
                {[
                  ["Plans running", pat.membershipLines, ""],
                  ["Paused", pat.paused, pat.paused ? "warn" : ""],
                  ["Paid on shipping plans", money(pat.memberRevenue), ""],
                  ["Shipments due soon", pat.shipmentsDueSoon, pat.shipmentsDueSoon ? "warn" : ""],
                ].map(([label, value, tone]) => (
                  <div key={label} className="rounded-xl p-3" style={{ background: "#FAF6EC" }}>
                    <div className="text-xs" style={{ color: C.inkSoft }}>{label}</div>
                    <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 22, color: tone === "warn" ? C.amber : C.ink }}>{value}</div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
