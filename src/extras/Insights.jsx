import React, { useMemo, useState } from "react";
import { BarChart3, Stethoscope, Truck, Users, Wallet, CalendarDays, Receipt, CreditCard, Clock, Percent, Package } from "lucide-react";
import { C, FONT_MONO, money } from "../theme";
import { Card, Kpi, Pill, Empty, PageHeader, Help } from "./ui";
import { ColumnChart, RankBars, Stages, Sparkline, Meter, Initials, GOLD } from "./charts";
import {
  monthlyRevenue, monthLabel, revenueByMethod, salesSummary, doctorStats, supplyStats, patientStats,
  weeklyRevenue, topPeptides, kpis, waitingAges, funnel,
} from "./ordersLogic";

const pct = (n) => (n === null || n === undefined ? "—" : `${Math.round(n * 100)}%`);
const days = (n) => (n === null || n === undefined ? "—" : `${n.toFixed(1)} days`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;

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
  const methods = useMemo(() => revenueByMethod(orders), [orders]);
  const top = useMemo(() => topPeptides(orders, 8), [orders]);
  const k = useMemo(() => kpis(orders, tz), [orders, tz]);
  const docs = useMemo(() => doctorStats(orders), [orders]);
  const sup = useMemo(() => supplyStats(orders, tz), [orders, tz]);
  const pat = useMemo(() => patientStats(orders, tz, Number(s.shipment_due_soon_days) || 0), [orders, tz, s.shipment_due_soon_days]);
  const ages = useMemo(() => waitingAges(orders, tz, Number(s.pending_payment_alert_days) || 0), [orders, tz, s.pending_payment_alert_days]);
  const stages = useMemo(() => funnel(orders), [orders]);

  const delta = k.lastMonthRevenue > 0 ? Math.round(((k.monthRevenue - k.lastMonthRevenue) / k.lastMonthRevenue) * 100) : null;
  const current = VIEWS.find((v) => v[0] === view);
  const maxDocRevenue = Math.max(1, ...docs.map((d) => d.revenue));
  const waitingTotal = docs.reduce((n, d) => n + d.waiting, 0);

  return (
    <div className="flex flex-col gap-4 tgp-tab-content">
      <PageHeader eyebrow="Insights" title={current[1]} help={current[3]} right={<div className="text-xs" style={{ color: C.inkSoft }}>Calculated live from your Orders sheet</div>} />

      <div className="flex gap-1 p-1 rounded-xl flex-wrap self-start" style={{ background: "#EAE3D5" }}>
        {VIEWS.map(([key, label, Icon]) => (
          <button key={key} onClick={() => setView(key)} className="px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2" style={{ background: view === key ? C.teal : "transparent", color: view === key ? "white" : C.inkSoft }}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {orders.length === 0 && (loading ? <Empty>Loading…</Empty> : <Empty>No orders yet — these pages fill in as soon as the first patient order is saved.</Empty>)}

      {orders.length > 0 && view === "sales" && (
        <>
          <div className="grid md:grid-cols-2 gap-3">
            <div>
              <Kpi className="h-full" hero icon={Wallet} label="Paid this month" value={money(k.monthRevenue)}
                delta={delta === null ? undefined : { text: `${delta >= 0 ? "+" : ""}${delta}% vs last month`, tone: delta >= 0 ? "good" : "bad" }}
                hint={delta === null ? "no data for last month" : undefined}>
                <div className="mt-3">
                  <ColumnChart items={months.map((b, i) => ({ key: i, label: monthLabel(b.start), detail: b.start.toLocaleDateString("en-US", { month: "long", year: "numeric" }), value: b.total }))} fmt={money} ariaLabel="Paid revenue by month" height={170} />
                  <div className="text-xs mt-1" style={{ color: C.inkSoft }}>Paid per month</div>
                </div>
              </Kpi>
            </div>
            <div className="grid grid-cols-2 gap-3">
            <Kpi icon={CalendarDays} label="Paid today" value={money(sales.todayRevenue)} hint={plural(sales.todayLines, "line")} tone={sales.todayLines ? "good" : "ink"} />
            <Kpi icon={Receipt} label="Paid this year" value={money(sales.yearRevenue)} hint={`all time ${money(sales.allTimeRevenue)}`} />
            <Kpi icon={CreditCard} label="Average visit" value={sales.avgVisit === null ? "—" : money(sales.avgVisit)} hint={`across ${plural(sales.paidVisits, "paid visit")}`} />
            <Kpi icon={Clock} label="Still waiting to be paid" value={money(ages.over.total + ages.fresh.total)} hint={ages.over.n ? `${ages.over.n} overdue` : "none overdue"} tone={ages.over.n ? "bad" : "ink"} onClick={() => onGo("frontdesk")} />
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <Card eyebrow="Week by week" title={`Paid per week · last ${weeks.length} weeks`}>
              <Help>Each bar is one week, Monday to Sunday. The darker bar is this week.</Help>
              <ColumnChart items={weeks.map((b, i) => ({ key: i, label: `${b.start.getMonth() + 1}/${b.start.getDate()}`, detail: `Week of ${b.start.getMonth() + 1}/${b.start.getDate()}`, value: b.total }))} fmt={money} ariaLabel="Paid revenue by week" />
            </Card>
            <Card eyebrow="How patients pay" title="Paid by payment method">
              <Help>"Not recorded" means the payment was taken before methods were being tracked.</Help>
              <RankBars rows={methods.map((m) => ({ name: m.method, value: m.revenue, note: plural(m.lines, "line") }))} fmt={money} empty="No paid orders yet." />
            </Card>
          </div>
          <Card eyebrow="Best sellers" title="Top peptides by paid revenue">
            <RankBars rows={top.map((t) => ({ name: t.peptide, value: t.revenue, note: plural(t.lines, "line") }))} fmt={money} empty="No paid orders yet." />
          </Card>
        </>
      )}

      {orders.length > 0 && view === "doctors" && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Kpi icon={Stethoscope} label="Doctors with activity" value={docs.length} />
            <Kpi icon={Wallet} label="Top by paid revenue" value={docs[0] && docs[0].revenue > 0 ? docs[0].doctor : "—"} hint={docs[0] && docs[0].revenue > 0 ? money(docs[0].revenue) : "no paid orders yet"} tone="good" />
            <Kpi icon={Percent} label="Quotes that became purchases" value={k.conversion === null ? "—" : pct(k.conversion)} hint="whole practice">
              {k.conversion !== null && <div className="mt-2"><Meter value={k.conversion} width="100%" /></div>}
            </Kpi>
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
                    <th className="py-2 pl-3 pr-3 font-medium">Said yes</th>
                    <th className="py-2 pr-3 font-medium" style={{ minWidth: 180 }}>Paid revenue</th>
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
                      <td className="py-3 pl-3 pr-3"><div className="flex items-center gap-2"><Meter value={d.conversion || 0} width={64} /><span className="text-xs" style={{ fontFamily: FONT_MONO }}>{pct(d.conversion)}</span></div></td>
                      <td className="py-3 pr-3">
                        <div style={{ fontFamily: FONT_MONO, fontWeight: 600 }}>{money(d.revenue)}</div>
                        <div style={{ background: GOLD.track, height: 6, borderRadius: 3, marginTop: 4 }}><div style={{ width: `${(d.revenue / maxDocRevenue) * 100}%`, height: 6, borderRadius: 3, background: GOLD.strong, minWidth: d.revenue ? 3 : 0 }} /></div>
                      </td>
                      <td className="py-3 pr-3 text-right" style={{ fontFamily: FONT_MONO }}>{d.avgVisit === null ? "—" : money(d.avgVisit)}</td>
                      <td className="py-3 text-right" style={{ fontFamily: FONT_MONO }}>{money(d.waiting)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {orders.length > 0 && view === "supply" && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Kpi icon={Package} label="Ready to order" value={sup.toOrder} hint="paid, not yet ordered" tone={sup.toOrder ? "warn" : "ink"} onClick={() => onGo("ordering")} />
            <Kpi icon={Truck} label="On the way" value={sup.inTransit} hint={sup.oldestOut ? `oldest ordered ${plural(sup.oldestOut.daysOut, "day")} ago` : undefined} />
            <Kpi icon={Clock} label="Running late" value={sup.late} hint="past the expected date" tone={sup.late ? "bad" : "good"} onClick={() => onGo("ordering")} />
            <Kpi icon={Package} label="Delivered" value={sup.received} tone="good" />
          </div>
          <div className="grid md:grid-cols-3 gap-4">
            <Card eyebrow="Supplier" title="How reliable is delivery?">
              <div className="flex flex-col gap-4">
                <div>
                  <div className="text-xs" style={{ color: C.inkSoft }}>Average time from ordering to delivery</div>
                  <div className="text-2xl font-semibold" style={{ fontFamily: FONT_MONO }}>{days(sup.avgLeadDays)}</div>
                  <div className="text-xs" style={{ color: C.inkSoft }}>{sup.leadSamples ? `based on ${plural(sup.leadSamples, "delivered line")}` : "shows once an order has both an order date and a delivery date"}</div>
                </div>
                <div>
                  <div className="text-xs mb-1" style={{ color: C.inkSoft }}>Arrived on or before the expected date</div>
                  <div className="flex items-center gap-3"><div className="text-2xl font-semibold" style={{ fontFamily: FONT_MONO }}>{pct(sup.onTimeRate)}</div>{sup.onTimeRate !== null && <Meter value={sup.onTimeRate} tone={sup.onTimeRate >= 0.8 ? "good" : "bad"} width={100} />}</div>
                  <div className="text-xs mt-1" style={{ color: C.inkSoft }}>{sup.onTimeSamples ? `based on ${plural(sup.onTimeSamples, "delivery", "deliveries")}` : "shows once an expected date is entered"}</div>
                </div>
              </div>
            </Card>
            <Card eyebrow="Money" title="Cost and what is left over" className="md:col-span-2">
              <Help>Only orders where you typed the real cost in Ordering are counted, so the numbers stay honest.</Help>
              <div className="grid grid-cols-3 gap-3">
                <div><div className="text-xs" style={{ color: C.inkSoft }}>Paid by patients</div><div className="text-xl font-semibold" style={{ fontFamily: FONT_MONO }}>{money(sup.costedRevenue)}</div></div>
                <div><div className="text-xs" style={{ color: C.inkSoft }}>Paid to supplier</div><div className="text-xl font-semibold" style={{ fontFamily: FONT_MONO }}>{money(sup.spend)}</div></div>
                <div><div className="text-xs" style={{ color: C.inkSoft }}>Left over</div><div className="text-xl font-semibold" style={{ fontFamily: FONT_MONO, color: C.success }}>{money(sup.costedRevenue - sup.spend)}{sup.margin !== null && <span className="text-xs ml-1" style={{ color: C.inkSoft, fontWeight: 400 }}>({pct(sup.margin)})</span>}</div></div>
              </div>
              {sup.costedLines === 0 && <div className="text-sm mt-3" style={{ color: C.inkSoft }}>No costs entered yet. When you order, type the supplier's price in "Actual cost" and this fills in.</div>}
              {sup.withoutCost > 0 && <div className="flex items-center gap-2 text-sm mt-3"><Pill tone="amber">tip</Pill> {plural(sup.withoutCost, "ordered line")} {sup.withoutCost === 1 ? "has" : "have"} no cost entered yet.</div>}
            </Card>
          </div>
          <Card eyebrow="Pipeline" title="Where every purchase is"><Stages stages={stages} /></Card>
        </>
      )}

      {orders.length > 0 && view === "patients" && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Kpi icon={Users} label="Patients who bought" value={pat.buyers} hint={`${pat.patientsWithOrders} with any order`} />
            <Kpi icon={Percent} label="Came back to buy again" value={pat.repeatBuyers} hint={pat.buyers ? `${pct(pat.repeatBuyers / pat.buyers)} of buyers` : undefined} tone="good" />
            <Kpi icon={Clock} label="Owe a payment" value={ages.over.n + ages.fresh.n} hint={`${money(ages.over.total + ages.fresh.total)}${ages.over.n ? ` · ${ages.over.n} overdue` : ""}`} tone={ages.over.n ? "bad" : "warn"} onClick={() => onGo("frontdesk")} />
            <Kpi icon={Truck} label="Shipments due soon" value={pat.shipmentsDueSoon} hint={`${plural(pat.membershipPatients, "patient")} on a shipping plan`} tone={pat.shipmentsDueSoon ? "warn" : "ink"} onClick={() => onGo("orders")} />
          </div>
          <div className="grid md:grid-cols-2 gap-4">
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
                    <div className="text-xl font-semibold" style={{ fontFamily: FONT_MONO, color: tone === "warn" ? C.amber : C.ink }}>{value}</div>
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
