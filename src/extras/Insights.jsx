import React, { useMemo, useState } from "react";
import { usePepLink } from "./pepLink";
import { BarChart3, Stethoscope, Truck, Users, Wallet, CalendarDays, Receipt, CreditCard, Clock, Package } from "lucide-react";
import { C, FONT_DISPLAY, FONT_MONO, money } from "../theme";
import { Card, Kpi, Pill, Empty, PageHeader, Help, RingKpi, Chips } from "./ui";
import PracticeRevenue from "./JournalInsights";
import { AreaChart, ColumnChart, Ring, Initials } from "./charts";
import {
  monthlyRevenue, monthDetail, paidLines, parseDate, monthLabel, revenueByMethod, salesSummary, doctorStats, doctorPipeline, pipelineLines, PIPELINE_STAGES, supplyStats, patientStats,
  topPeptides, rangeStart, RANGES, prettyPeptide,
} from "./ordersLogic";

const pct = (n) => (n === null || n === undefined ? "—" : `${Math.round(n * 100)}%`);
const days = (n) => (n === null || n === undefined ? "—" : `${n.toFixed(1)} days`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;

const VIEWS = [
  ["revenue", "Practice revenue", Wallet, "Everything the practice sold, from the sales journal: peptides, visits and services together."],
  ["sales", "Sales", BarChart3, "How much has been paid, when, and how."],
  ["doctors", "Doctors", Stethoscope, "How each doctor's quotes turn into purchases."],
  ["supply", "Ordering & profit", Truck, "How fast the supplier delivers, what it costs, and what is left over."],
  ["patients", "Patients & memberships", Users, "Who your best patients are and which shipping plans need attention."],
];

/** "GLOW (BPC-157/TB-500/GHK-Cu) \ Pen \ 70mg" -> "GLOW 70mg": short enough to read under a bar. The full name shows on hover. */
function shortPeptide(full) {
  const parts = String(full || "").split("\\").map((p) => p.trim());
  const name = (parts[0] || "").replace(/\s*\(.*?\)\s*/g, " ").trim();
  const strength = parts.find((p, i) => i > 0 && /\d\s*(mg|mcg|iu|ml)/i.test(p)) || "";
  const st = strength.split(",")[0].replace(/\s+/g, "");
  return st ? `${name}\n${st}` : name || String(full || "");
}

export default function Insights({ orders, config, loading, onGo, onOpenPatient, journal, journalError, views, eyebrow = "Insights" }) {
  // `views` picks which pages this screen shows (Insights shows the money and patient pages; Orders > Reports shows the ordering pages).
  const shownViews = useMemo(() => (views ? VIEWS.filter((v) => views.includes(v[0])) : VIEWS), [views]);
  const [view, setView] = useState(shownViews[0][0]);
  const s = config?.settings || {};
  const tz = s.timezone;

  const sales = useMemo(() => salesSummary(orders, tz), [orders, tz]);
  const months = useMemo(() => monthlyRevenue(orders), [orders]);
  const [range, setRange] = useState("all");
  const [drill, setDrill] = useState(null); // { id, title, test }
  const showPaid = (title, test, id) => { setDrill((d) => (d && d.id === id ? null : { id, title, test })); setTimeout(() => { const el = document.getElementById("paid-drill"); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, 80); };
  const [pickedMonth, setPickedMonth] = useState(null); // index into `months`; null = latest month
  const monthIdx = pickedMonth !== null && months[pickedMonth] ? pickedMonth : months.length - 1;
  const mDetail = useMemo(() => (months[monthIdx] ? monthDetail(orders, months[monthIdx].start) : null), [orders, months, monthIdx]);
  const pickSalesMonth = (i) => { setPickedMonth(i); setTimeout(() => { const el = document.getElementById("sales-month-detail"); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 60); };
  const methods = useMemo(() => revenueByMethod(orders, rangeStart(range, tz)), [orders, tz, range]);
  const top = useMemo(() => topPeptides(orders, 8), [orders]);
  const docs = useMemo(() => doctorStats(orders), [orders]);
  const pipe = useMemo(() => doctorPipeline(orders), [orders]);
  const [pipeDrill, setPipeDrill] = useState(null); // { doctor, stage }
  const pickPipe = (doctor, stage) => { setPipeDrill((d) => (d && d.doctor === doctor && d.stage === stage ? null : { doctor, stage })); setTimeout(() => { const el = document.getElementById("pipe-drill"); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 50); };
  const sup = useMemo(() => supplyStats(orders, tz), [orders, tz]);
  const pat = useMemo(() => patientStats(orders, tz, Number(s.shipment_due_soon_days) || 0), [orders, tz, s.shipment_due_soon_days]);

  // When Pep opens this page for a question, jump to the view (and doctor) he answered about.
  const [flash, setFlash] = useState(null);
  usePepLink((l) => {
    if (!l || !shownViews.some((v) => v[0] === l.view)) return;
    setView(l.view);
    if (l.doctor && l.stage) { setPipeDrill({ doctor: l.doctor, stage: l.stage }); setTimeout(() => { const el = document.getElementById("pipe-drill"); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 250); }
    else if (l.doctor) { setFlash(l.doctor); setTimeout(() => { const el = document.querySelector(`[data-doctor-row="${CSS.escape(l.doctor)}"]`); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" }); }, 250); setTimeout(() => setFlash(null), 3200); }
  });
  const current = shownViews.find((v) => v[0] === view) || shownViews[0];

  return (
    <div className="flex flex-col gap-4 tgp-tab-content">
      <PageHeader eyebrow={eyebrow} title={current[1]} help={current[3]} right={<div className="text-xs" style={{ color: C.inkSoft }}>{view === "revenue" ? "Calculated live from the Journal sheet" : "Calculated live from your Orders sheet"}</div>} />

      <div className="flex gap-1 p-1 rounded-2xl flex-wrap self-start max-w-full" role="group" aria-label="Pages" style={{ background: C.card, border: `1px solid ${C.line}`, boxShadow: "0 1px 2px rgba(30,27,23,0.06)" }}>
        {shownViews.map(([key, label, Icon]) => (
          <button key={key} onClick={() => setView(key)} aria-pressed={view === key} className="px-3.5 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2" style={{ background: view === key ? C.forest : "transparent", color: view === key ? "white" : C.ink, boxShadow: view === key ? "0 1px 3px rgba(21,57,47,0.35)" : "none" }}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {view === "revenue" && (journal ? <PracticeRevenue journal={journal} tz={tz} /> : <Empty>{journalError || "Loading the journal…"}</Empty>)}

      {view !== "revenue" && orders.length === 0 && (loading ? <Empty>Loading…</Empty> : <Empty>No orders yet — these pages fill in as soon as the first patient order is saved.</Empty>)}

      {orders.length > 0 && view === "sales" && (
        <>
          <div className="gp-grid-4">
            <Kpi icon={Receipt} label="Paid this year" value={money(sales.yearRevenue)} hint="since January 1 · click to see the lines" onClick={() => { const y = new Date().getFullYear(); showPaid(`Paid in ${y}`, (o) => { const d = parseDate(o.paymentDate); return d && d.getFullYear() === y; }, "k:year"); }} />
            <Kpi icon={Wallet} label="Paid, all time" value={money(sales.allTimeRevenue)} hint={`across ${plural(sales.paidVisits, "paid visit")}`} onClick={() => showPaid("Everything ever paid", () => true, "k:all")} />
            <Kpi icon={CreditCard} label="Average visit" value={sales.avgVisit === null ? "—" : money(sales.avgVisit)} hint="what a paid visit is worth" />
            <Kpi icon={CalendarDays} label="Paid today" value={money(sales.todayRevenue)} hint={plural(sales.todayLines, "line")} tone={sales.todayLines ? "good" : "ink"} onClick={() => { const n = new Date().toLocaleDateString("en-US", { timeZone: tz }); showPaid("Paid today", (o) => { const d = parseDate(o.paymentDate); return d && d.toLocaleDateString("en-US") === n; }, "k:today"); }} />
          </div>
          <Card eyebrow="Month by month" title="Money collected">
            <Help>Each point is one calendar month. Click a month to see everything that was paid in it.</Help>
            <AreaChart items={months.map((b, i) => ({ key: i, label: monthLabel(b.start), detail: b.start.toLocaleDateString("en-US", { month: "long", year: "numeric" }), value: b.total }))} fmt={money} ariaLabel="Paid revenue by month" onPick={(it) => pickSalesMonth(it.key)} />
            <div className="flex gap-2 flex-wrap mt-3">
              {months.map((b, i) => (
                <button key={i} type="button" onClick={() => pickSalesMonth(i)} aria-pressed={i === monthIdx} className="px-3 py-1.5 rounded-lg text-sm font-medium" style={{ background: i === monthIdx ? C.forest : C.card, color: i === monthIdx ? "white" : C.ink, border: `1px solid ${i === monthIdx ? C.forest : C.line}` }}>
                  {monthLabel(b.start)} <span style={{ fontFamily: FONT_MONO, opacity: 0.85 }}>{money(b.total)}</span>
                </button>
              ))}
            </div>
          </Card>
          {mDetail && months[monthIdx] && (
            <div id="sales-month-detail" style={{ scrollMarginTop: 80 }}>
              <Card eyebrow="Month report" title={months[monthIdx].start.toLocaleDateString("en-US", { month: "long", year: "numeric" })}>
                <div className="flex gap-8 flex-wrap mb-4">
                  <div><div className="text-xs" style={{ color: C.inkSoft }}>Collected</div><div style={{ fontFamily: FONT_MONO, fontSize: 26, fontWeight: 700, color: C.success }}>{money(mDetail.total)}</div></div>
                  <div><div className="text-xs" style={{ color: C.inkSoft }}>Paid visits</div><div style={{ fontFamily: FONT_MONO, fontSize: 26, fontWeight: 700 }}>{mDetail.visits}</div></div>
                  <div><div className="text-xs" style={{ color: C.inkSoft }}>Patients</div><div style={{ fontFamily: FONT_MONO, fontSize: 26, fontWeight: 700 }}>{mDetail.patients}</div></div>
                  <div><div className="text-xs" style={{ color: C.inkSoft }}>Average visit</div><div style={{ fontFamily: FONT_MONO, fontSize: 26, fontWeight: 700 }}>{mDetail.avgVisit === null ? "—" : money(mDetail.avgVisit)}</div></div>
                </div>
                {mDetail.lines === 0 ? <Empty>Nothing was paid in this month.</Empty> : (
                  <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
                    <div className="rounded-xl p-4" style={{ background: C.card, border: `1px solid ${C.line}` }}>
                      <div className="text-sm font-semibold mb-2">What was paid for</div>
                      {mDetail.peptides.slice(0, 10).map((r) => <div key={r.key} className="flex justify-between gap-3 text-sm py-1.5" style={{ borderTop: `1px solid ${C.line}` }}><span className="truncate">{prettyPeptide(r.key)} <span className="text-xs" style={{ color: C.inkSoft }}>× {r.lines}</span></span><span style={{ fontFamily: FONT_MONO }}>{money(r.revenue)}</span></div>)}
                    </div>
                    <div className="rounded-xl p-4" style={{ background: C.card, border: `1px solid ${C.line}` }}>
                      <div className="text-sm font-semibold mb-2">How patients paid</div>
                      {mDetail.methods.map((r) => <div key={r.key} className="flex justify-between gap-3 text-sm py-1.5" style={{ borderTop: `1px solid ${C.line}` }}><span>{r.key} <span className="text-xs" style={{ color: C.inkSoft }}>× {r.lines}</span></span><span style={{ fontFamily: FONT_MONO }}>{money(r.revenue)}</span></div>)}
                    </div>
                  </div>
                )}
              </Card>
            </div>
          )}
          <div className="gp-grid-2">
            <Card eyebrow="Best sellers" title="Top peptides by paid revenue">
              {top.length === 0 ? <Empty>No paid orders yet.</Empty> : <ColumnChart cats height={230} items={top.slice(0, 7).map((t) => ({ key: t.peptide, full: t.peptide, label: shortPeptide(t.peptide), detail: prettyPeptide(t.peptide), value: t.revenue }))} fmt={money} ariaLabel="Paid revenue by peptide" onPick={(it) => showPaid(it.detail, (o) => o.peptide === it.full, "pep:" + it.full)} />}
            </Card>
            <Card eyebrow="How patients pay" title="By payment method">
              <div className="mb-3"><Chips options={RANGES} value={range} onChange={setRange} label="Date range" /></div>
              {methods.length === 0 ? <Empty>No payments in this time.</Empty> : <ColumnChart cats height={198} strong={C.success} soft="#8DBBA8" items={methods.slice(0, 7).map((m) => ({ key: m.method, full: m.method, label: m.method, detail: `${m.method} · ${plural(m.lines, "item")}`, value: m.revenue }))} fmt={money} ariaLabel="Paid revenue by payment method" onPick={(it) => showPaid(`Paid by ${it.full}`, (o) => (o.collectionMethod || "Not recorded") === it.full, "m:" + it.full)} />}
              <Help>"Not recorded" means the payment was taken before methods were tracked.</Help>
            </Card>
          </div>
          {drill && (() => {
            const list = paidLines(orders).filter(drill.test).sort((a, b) => ((parseDate(b.paymentDate) || 0) - (parseDate(a.paymentDate) || 0)));
            return (
              <div id="paid-drill" style={{ scrollMarginTop: 80 }}>
                <Card eyebrow="The paid lines behind it" title={drill.title} right={<button className="text-sm px-3 py-1.5 rounded-lg" style={{ border: `1px solid ${C.line}`, background: C.card }} onClick={() => setDrill(null)}>Close</button>}>
                  <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-xs text-left" style={{ color: C.inkSoft }}><th className="py-1.5 pr-3">Paid on</th><th className="pr-3">Patient</th><th className="pr-3">Peptide</th><th className="pr-3">How paid</th><th className="text-right">Amount</th></tr></thead>
                    <tbody>{list.slice(0, 200).map((o, i) => <tr key={i} style={{ borderTop: `1px solid ${C.line}` }}><td className="py-1.5 pr-3 whitespace-nowrap">{o.paymentDate}</td><td className="pr-3"><button className="hover:underline" onClick={() => onOpenPatient && onOpenPatient(o.patient)}>{o.patient}</button></td><td className="pr-3">{prettyPeptide(o.peptide)}</td><td className="pr-3">{o.collectionMethod || "Not recorded"}</td><td className="text-right" style={{ fontFamily: FONT_MONO }}>{money(Number(o.patientPrice) || 0)}</td></tr>)}</tbody></table></div>
                  <Help>{plural(list.length, "paid line")}, {money(list.reduce((n, o) => n + (Number(o.patientPrice) || 0), 0))} in total. Click a patient's name to open them.</Help>
                </Card>
              </div>
            );
          })()}
        </>
      )}

      {orders.length > 0 && view === "doctors" && (
        <>
          <div className="gp-grid-4">
            <Kpi icon={Stethoscope} label="Doctors with activity" value={docs.length} />
            <Kpi icon={Wallet} label="Top by paid revenue" value={docs[0] && docs[0].revenue > 0 ? docs[0].doctor : "—"} hint={docs[0] && docs[0].revenue > 0 ? money(docs[0].revenue) : "no paid orders yet"} tone="good" />
            <Kpi icon={Receipt} label="Quotes waiting for a decision" value={docs.reduce((n, d) => n + d.openQuotes, 0)} hint="see Home for who to call" />
            <Kpi icon={Package} label="Yet to order from the supplier" value={pipe.reduce((n, d) => n + d.counts.toOrder, 0)} hint="across all doctors · click a doctor's number below" tone={pipe.some((d) => d.counts.toOrder) ? "warn" : "good"} />
          </div>
          <Card eyebrow="Doctors" title="Where each doctor's orders are stuck right now">
            <Help>One row per doctor. Click any number to see exactly which orders it is.</Help>
            <div className="overflow-x-auto" data-testid="doctor-pipeline">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-left" style={{ color: C.inkSoft }}>
                    <th className="py-2 pr-3 font-medium">Doctor</th>
                    {PIPELINE_STAGES.map(([id, label]) => <th key={id} className="py-2 pr-3 font-medium text-right">{label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {pipe.map((d) => (
                    <tr key={d.doctor} data-doctor-row={d.doctor} style={{ borderTop: `1px solid ${C.line}`, background: flash === d.doctor ? C.amberSoft : "transparent", transition: "background .6s ease" }}>
                      <td className="py-3 pr-3"><div className="flex items-center gap-2.5"><Initials name={d.doctor} /><span className="font-medium">{d.doctor}</span></div></td>
                      {PIPELINE_STAGES.map(([id, label]) => {
                        const n = d.counts[id]; const on = !!(pipeDrill && pipeDrill.doctor === d.doctor && pipeDrill.stage === id);
                        return (
                          <td key={id} className="py-2 pr-3 text-right">
                            {n === 0 ? <span style={{ color: C.inkSoft, fontFamily: FONT_MONO }}>0</span> : (
                              <button type="button" onClick={() => pickPipe(d.doctor, id)} aria-pressed={on} aria-label={`${n} ${label} for ${d.doctor}`} className="px-2.5 py-1 rounded-lg font-semibold" style={{ fontFamily: FONT_MONO, background: on ? C.teal : id === "late" || id === "pay" ? C.amberSoft : C.tealSoft, color: on ? "white" : C.ink }}>{n}</button>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          {pipeDrill && (() => {
            const list = pipelineLines(orders, pipeDrill.doctor, pipeDrill.stage);
            const label = (PIPELINE_STAGES.find(([id]) => id === pipeDrill.stage) || [])[1];
            return (
              <div id="pipe-drill" style={{ scrollMarginTop: 80 }}>
                <Card eyebrow="The orders behind it" title={`${pipeDrill.doctor} — ${label}`} right={<button className="text-sm px-3 py-1.5 rounded-lg" style={{ border: `1px solid ${C.line}`, background: C.card }} onClick={() => setPipeDrill(null)}>Close</button>}>
                  <div className="overflow-x-auto"><table className="w-full text-sm" data-testid="pipe-lines"><thead><tr className="text-xs text-left" style={{ color: C.inkSoft }}><th className="py-1.5 pr-3">Date</th><th className="py-1.5 pr-3">Patient</th><th className="py-1.5 pr-3">Peptide</th><th className="py-1.5 pr-3">Status</th><th className="py-1.5 text-right">Price</th></tr></thead>
                    <tbody>{list.slice(0, 200).map((o, i) => (
                      <tr key={i} style={{ borderTop: `1px solid ${C.line}` }}>
                        <td className="py-1.5 pr-3 whitespace-nowrap">{o.date}</td>
                        <td className="py-1.5 pr-3">{onOpenPatient ? <button type="button" className="font-medium underline" style={{ color: C.tealDark }} onClick={() => onOpenPatient(o.patient)}>{o.patient}</button> : o.patient}</td>
                        <td className="py-1.5 pr-3">{prettyPeptide(o.peptide)}</td>
                        <td className="py-1.5 pr-3">{o.supplyStatus || o.status || (o.type === "purchase" ? "Purchase" : "Quote")}</td>
                        <td className="py-1.5 text-right" style={{ fontFamily: FONT_MONO }}>{money(Number(o.patientPrice) || 0)}</td>
                      </tr>))}</tbody></table></div>
                  <Help>{plural(list.length, "order line")}. Click a patient's name to open them.</Help>
                </Card>
              </div>
            );
          })()}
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
        </>
      )}

      {orders.length > 0 && view === "supply" && (
        <>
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
        </>
      )}

      {orders.length > 0 && view === "patients" && (
        <>
          <div className="gp-grid-4">
            <Kpi icon={Users} label="Patients who bought" value={pat.buyers} hint={`${pat.patientsWithOrders} with any order`} />
            <RingKpi label="Came back to buy again" tone="good" segs={[{ frac: pat.buyers ? pat.repeatBuyers / pat.buyers : 0, color: C.success }]} center={pat.repeatBuyers} hint={pat.buyers ? `${pct(pat.repeatBuyers / pat.buyers)} of buyers` : undefined} />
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
