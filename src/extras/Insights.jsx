import React, { useMemo, useState } from "react";
import { C, FONT_MONO, money } from "../theme";
import { Card, Kpi, Pill, Empty } from "./ui";
import {
  monthlyRevenue, monthLabel, revenueByMethod, salesSummary, doctorStats, supplyStats, patientStats,
  weeklyRevenue, topPeptides, kpis, waitingAges,
} from "./ordersLogic";

const pct = (n) => (n === null || n === undefined ? "—" : `${Math.round(n * 100)}%`);
const days = (n) => (n === null || n === undefined ? "—" : `${n.toFixed(1)} days`);

function Bars({ items, valueKey = "total", labelOf, fmt = (v) => Math.round(v).toLocaleString(), label }) {
  const max = Math.max(1, ...items.map((b) => b[valueKey]));
  const W = 560, H = 160, padL = 8, padB = 22, gap = 8;
  const bw = (W - padL) / Math.max(items.length, 1) - gap;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} style={{ width: "100%", height: "auto" }}>
      {items.map((b, i) => {
        const h = Math.round(((H - padB - 16) * b[valueKey]) / max);
        const x = padL + i * (bw + gap);
        const y = H - padB - h;
        return (
          <g key={i}>
            <rect x={x} y={y} width={bw} height={Math.max(h, b[valueKey] > 0 ? 2 : 0)} rx="3" fill={i === items.length - 1 ? C.amber : C.teal}>
              <title>{`${labelOf(b)}: ${fmt(b[valueKey])}`}</title>
            </rect>
            {b[valueKey] > 0 && <text x={x + bw / 2} y={y - 4} textAnchor="middle" fontSize="9" fill={C.inkSoft}>{fmt(b[valueKey])}</text>}
            <text x={x + bw / 2} y={H - 6} textAnchor="middle" fontSize="9" fill={C.inkSoft}>{labelOf(b)}</text>
          </g>
        );
      })}
    </svg>
  );
}

function HBar({ rows, nameKey, valueKey, fmt = money, sub }) {
  const max = Math.max(1, ...rows.map((r) => r[valueKey]));
  return (
    <div className="flex flex-col gap-1.5">
      {rows.map((r) => (
        <div key={r[nameKey]} className="flex items-center gap-2 text-xs">
          <div style={{ width: 150, color: C.ink }} className="truncate" title={r[nameKey]}>{r[nameKey]}</div>
          <div className="flex-1 rounded" style={{ background: C.tealSoft, height: 14 }}>
            <div className="rounded" style={{ width: `${(r[valueKey] / max) * 100}%`, background: C.teal, height: 14, minWidth: r[valueKey] ? 3 : 0 }} />
          </div>
          <div style={{ width: 96, textAlign: "right", fontFamily: FONT_MONO }}>{fmt(r[valueKey])}</div>
          {sub && <div style={{ width: 70, textAlign: "right", color: C.inkSoft }}>{sub(r)}</div>}
        </div>
      ))}
    </div>
  );
}

function Table({ head, rows }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr style={{ color: C.inkSoft }} className="text-xs text-left">
            {head.map((h, i) => <th key={h} className={`py-1.5 pr-3 font-medium ${i > 0 ? "text-right" : ""}`}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} style={{ borderTop: `1px solid ${C.line}` }}>
              {r.map((c, j) => <td key={j} className={`py-1.5 pr-3 ${j > 0 ? "text-right" : "font-medium"}`} style={j > 0 ? { fontFamily: FONT_MONO } : undefined}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const VIEWS = [["sales", "Sales"], ["doctors", "Doctors"], ["supply", "Supply & margin"], ["patients", "Patients & memberships"]];

export default function Insights({ orders, config, loading, onGo, onOpenPatient }) {
  const [view, setView] = useState("sales");
  const s = config?.settings || {};
  const tz = s.timezone;

  const sales = useMemo(() => salesSummary(orders, tz), [orders, tz]);
  const months = useMemo(() => monthlyRevenue(orders), [orders]);
  const weeks = useMemo(() => weeklyRevenue(orders, tz, Number(s.dashboard_trend_weeks) || 1), [orders, tz, s.dashboard_trend_weeks]);
  const methods = useMemo(() => revenueByMethod(orders), [orders]);
  const top = useMemo(() => topPeptides(orders, 10), [orders]);
  const k = useMemo(() => kpis(orders, tz), [orders, tz]);
  const docs = useMemo(() => doctorStats(orders), [orders]);
  const sup = useMemo(() => supplyStats(orders, tz), [orders, tz]);
  const pat = useMemo(() => patientStats(orders, tz, Number(s.shipment_due_soon_days) || 0), [orders, tz, s.shipment_due_soon_days]);
  const ages = useMemo(() => waitingAges(orders, tz, Number(s.pending_payment_alert_days) || 0), [orders, tz, s.pending_payment_alert_days]);

  const delta = k.lastMonthRevenue > 0 ? Math.round(((k.monthRevenue - k.lastMonthRevenue) / k.lastMonthRevenue) * 100) : null;

  return (
    <div className="flex flex-col gap-4 tgp-tab-content">
      <div className="flex gap-1 p-1 rounded-xl flex-wrap" style={{ background: "#EAE3D5" }}>
        {VIEWS.map(([key, label]) => (
          <button key={key} onClick={() => setView(key)} className="px-3 py-1.5 rounded-lg text-sm font-medium" style={{ background: view === key ? C.teal : "transparent", color: view === key ? "white" : C.inkSoft }}>
            {label}
          </button>
        ))}
      </div>

      {orders.length === 0 && (loading ? <Empty>Loading…</Empty> : <Empty>No orders yet — the dashboards fill in as soon as the first order is saved.</Empty>)}

      {orders.length > 0 && view === "sales" && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Kpi label="Paid today" value={money(sales.todayRevenue)} hint={`${sales.todayLines} line${sales.todayLines === 1 ? "" : "s"}`} tone="good" />
            <Kpi label="Paid this month" value={money(k.monthRevenue)} hint={delta === null ? "no data for last month" : `${delta >= 0 ? "+" : ""}${delta}% vs last month`} tone="good" />
            <Kpi label="Paid this year" value={money(sales.yearRevenue)} hint={`all time ${money(sales.allTimeRevenue)}`} />
            <Kpi label="Average visit" value={sales.avgVisit === null ? "—" : money(sales.avgVisit)} hint={`${sales.paidVisits} paid visit${sales.paidVisits === 1 ? "" : "s"}`} />
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <Card eyebrow="Revenue" title="Paid per month">
              {months.length === 0 ? <Empty>No paid orders yet.</Empty> : <Bars items={months} labelOf={(b) => monthLabel(b.start)} label="Paid revenue by month" />}
            </Card>
            <Card eyebrow="Revenue" title={`Paid per week · last ${weeks.length} weeks`}>
              <Bars items={weeks} labelOf={(b) => `${b.start.getMonth() + 1}/${b.start.getDate()}`} label="Paid revenue by week" />
            </Card>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <Card eyebrow="How patients pay" title="Paid revenue by payment method">
              {methods.length === 0 ? <Empty>No paid orders yet.</Empty> : <HBar rows={methods} nameKey="method" valueKey="revenue" sub={(r) => `${r.lines} line${r.lines === 1 ? "" : "s"}`} />}
            </Card>
            <Card eyebrow="Best sellers" title="Top peptides by paid revenue">
              {top.length === 0 ? <Empty>No paid orders yet.</Empty> : <HBar rows={top} nameKey="peptide" valueKey="revenue" sub={(r) => `${r.lines} line${r.lines === 1 ? "" : "s"}`} />}
            </Card>
          </div>
        </>
      )}

      {orders.length > 0 && view === "doctors" && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Kpi label="Doctors with activity" value={docs.length} />
            <Kpi label="Top by revenue" value={docs[0] && docs[0].revenue > 0 ? docs[0].doctor : "—"} hint={docs[0] && docs[0].revenue > 0 ? money(docs[0].revenue) : "no paid orders yet"} tone="good" />
            <Kpi label="Quote → purchase" value={k.conversion === null ? "—" : pct(k.conversion)} hint="whole practice" />
            <Kpi label="Waiting for payment" value={money(docs.reduce((n, d) => n + d.waiting, 0))} tone="warn" onClick={() => onGo("frontdesk")} />
          </div>
          <Card eyebrow="Doctors" title="Who is saving, selling and collecting">
            <Table
              head={["Doctor", "Open quotes", "Purchases", "Conversion", "Paid revenue", "Avg paid visit", "Waiting"]}
              rows={docs.map((d) => [d.doctor, d.openQuotes, d.purchases, pct(d.conversion), money(d.revenue), d.avgVisit === null ? "—" : money(d.avgVisit), money(d.waiting)])}
            />
            <div className="text-xs mt-3" style={{ color: C.inkSoft }}>A quote that becomes a purchase moves to "Purchases", so "Open quotes" counts only the ones still waiting.</div>
          </Card>
          <Card eyebrow="Revenue" title="Paid revenue by doctor">
            {docs.some((d) => d.revenue > 0) ? <HBar rows={docs.filter((d) => d.revenue > 0)} nameKey="doctor" valueKey="revenue" /> : <Empty>No paid orders yet.</Empty>}
          </Card>
        </>
      )}

      {orders.length > 0 && view === "supply" && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Kpi label="To order" value={sup.toOrder} tone={sup.toOrder ? "warn" : "ink"} onClick={() => onGo("ordering")} />
            <Kpi label="In transit" value={sup.inTransit} hint={sup.oldestOut ? `oldest ${sup.oldestOut.daysOut} days out` : undefined} />
            <Kpi label="Late" value={sup.late} tone={sup.late ? "bad" : "ink"} onClick={() => onGo("ordering")} />
            <Kpi label="Received" value={sup.received} tone="good" />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Kpi label="Average supplier time" value={days(sup.avgLeadDays)} hint={sup.leadSamples ? `from ${sup.leadSamples} received line${sup.leadSamples === 1 ? "" : "s"}` : "needs ordered + received dates"} />
            <Kpi label="Arrived on time" value={pct(sup.onTimeRate)} hint={sup.onTimeSamples ? `${sup.onTimeSamples} with an expected date` : "needs an expected arrival date"} />
            <Kpi label="Spend with supplier" value={money(sup.spend)} hint={`${sup.costedLines} line${sup.costedLines === 1 ? "" : "s"} with a cost`} />
            <Kpi label="Margin on costed lines" value={pct(sup.margin)} hint={sup.costedLines ? `${money(sup.costedRevenue)} paid by patients` : "enter Actual cost when ordering"} tone="good" />
          </div>
          {sup.withoutCost > 0 && (
            <Card><div className="flex items-center gap-2 text-sm"><Pill tone="amber">tip</Pill> {sup.withoutCost} ordered line{sup.withoutCost === 1 ? " has" : "s have"} no actual cost yet — add it in Ordering so margin stays accurate.</div></Card>
          )}
        </>
      )}

      {orders.length > 0 && view === "patients" && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Kpi label="Patients who bought" value={pat.buyers} hint={`${pat.patientsWithOrders} with any order`} />
            <Kpi label="Repeat buyers" value={pat.repeatBuyers} hint={pat.buyers ? `${pct(pat.repeatBuyers / pat.buyers)} of buyers` : undefined} tone="good" />
            <Kpi label="Waiting on payment" value={ages.over.n + ages.fresh.n} hint={`${ages.over.n} overdue · ${money(ages.over.total + ages.fresh.total)}`} tone={ages.over.n ? "bad" : "warn"} onClick={() => onGo("frontdesk")} />
            <Kpi label="Membership shipments due soon" value={pat.shipmentsDueSoon} hint={`${pat.membershipPatients} patient${pat.membershipPatients === 1 ? "" : "s"} on a shipping plan`} tone={pat.shipmentsDueSoon ? "warn" : "ink"} onClick={() => onGo("orders")} />
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <Card eyebrow="Biggest patients" title="By paid revenue">
              {pat.top.length === 0 ? <Empty>No paid orders yet.</Empty> : (
                <div className="flex flex-col gap-1">
                  {pat.top.map((p) => (
                    <div key={p.patient} className="flex items-center justify-between text-sm py-1.5" style={{ borderBottom: `1px solid ${C.line}` }}>
                      <button className="font-medium hover:underline" onClick={() => onOpenPatient(p.patient)}>{p.patient}</button>
                      <span className="text-xs" style={{ fontFamily: FONT_MONO, color: C.inkSoft }}>{money(p.revenue)} · {p.visits} visit{p.visits === 1 ? "" : "s"}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
            <Card eyebrow="Shipping plans" title="Membership overview">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><div className="text-xs" style={{ color: C.inkSoft }}>Active plan lines</div><div className="text-xl font-semibold" style={{ fontFamily: FONT_MONO }}>{pat.membershipLines}</div></div>
                <div><div className="text-xs" style={{ color: C.inkSoft }}>Paused</div><div className="text-xl font-semibold" style={{ fontFamily: FONT_MONO }}>{pat.paused}</div></div>
                <div><div className="text-xs" style={{ color: C.inkSoft }}>Paid on shipping plans</div><div className="text-xl font-semibold" style={{ fontFamily: FONT_MONO }}>{money(pat.memberRevenue)}</div></div>
                <div><div className="text-xs" style={{ color: C.inkSoft }}>Due soon</div><div className="text-xl font-semibold" style={{ fontFamily: FONT_MONO }}>{pat.shipmentsDueSoon}</div></div>
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
