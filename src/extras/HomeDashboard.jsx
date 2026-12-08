import React, { useMemo } from "react";
import { Wallet, Hourglass, PackageCheck, Percent, AlertCircle, Truck } from "lucide-react";
import { C, FONT_MONO, FONT_DISPLAY, money } from "../theme";
import { Card, Kpi, Pill, Empty, PageHeader, Help } from "./ui";
import { ColumnChart, RankBars, Stages, Sparkline, Meter } from "./charts";
import { kpis, weeklyRevenue, topPeptides, funnel, pendingPayments, quoteFollowUps, bySupply, awaitingInstructions } from "./ordersLogic";

const weekLabel = (d) => `${d.getMonth() + 1}/${d.getDate()}`;

export default function HomeDashboard({ orders, config, loading, onGo, onOpenPatient }) {
  const s = config?.settings || {};
  const tz = s.timezone;
  const k = useMemo(() => kpis(orders, tz), [orders, tz]);
  const weeks = useMemo(() => weeklyRevenue(orders, tz, Number(s.dashboard_trend_weeks) || 1), [orders, tz, s.dashboard_trend_weeks]);
  const top = useMemo(() => topPeptides(orders, 5), [orders]);
  const stages = useMemo(() => funnel(orders), [orders]);
  const pending = useMemo(() => pendingPayments(orders, tz, s.pending_payment_alert_days), [orders, tz, s.pending_payment_alert_days]);
  const overdue = pending.filter((g) => g.overdue);
  const follow = useMemo(() => quoteFollowUps(orders, tz, s.quote_follow_up_days), [orders, tz, s.quote_follow_up_days]);
  const late = bySupply(orders, "Late");
  const instr = awaitingInstructions(orders);

  const delta = k.lastMonthRevenue > 0 ? Math.round(((k.monthRevenue - k.lastMonthRevenue) / k.lastMonthRevenue) * 100) : null;
  const attention = [];
  if (overdue.length) attention.push({ tone: "red", text: `${overdue.length} payment${overdue.length === 1 ? "" : "s"} waiting ${s.pending_payment_alert_days}+ days`, go: "frontdesk" });
  if (late.length) attention.push({ tone: "red", text: `${late.length} supplier line${late.length === 1 ? "" : "s"} past the expected arrival`, go: "ordering" });
  if (k.toOrder) attention.push({ tone: "amber", text: `${k.toOrder} paid line${k.toOrder === 1 ? "" : "s"} ready to order`, go: "ordering" });
  if (instr.length) attention.push({ tone: "amber", text: `${instr.length} patient${instr.length === 1 ? "" : "s"} waiting on instructions`, go: "ordering" });
  if (follow.length) attention.push({ tone: "grey", text: `${follow.length} quote${follow.length === 1 ? "" : "s"} not followed up for ${s.quote_follow_up_days}+ days`, go: "followups" });

  const clinic = s.clinic_name || s.clinicName || "";
  const today = tz ? new Date().toLocaleDateString("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric" }) : "";

  return (
    <div className="flex flex-col gap-4 tgp-tab-content">
      <PageHeader
        eyebrow={today || "Today"}
        title={clinic ? `${clinic} — today` : "Today at a glance"}
        help="Everything that needs you today, in one place. Tap any box to go straight to it."
      />

      <div className="grid md:grid-cols-2 gap-3">
        <div>
          <Kpi
            className="h-full" hero icon={Wallet} label="Paid this month" value={money(k.monthRevenue)}
            delta={delta === null ? undefined : { text: `${delta >= 0 ? "+" : ""}${delta}% vs last month`, tone: delta >= 0 ? "good" : "bad" }}
            hint={delta === null ? "no data for last month" : undefined}
          >
            <div className="mt-3">
              {orders.length === 0 && loading ? <Empty>Loading…</Empty> : (
                <ColumnChart items={weeks.map((b, i) => ({ key: i, label: weekLabel(b.start), detail: `Week of ${weekLabel(b.start)}`, value: b.total }))} fmt={money} ariaLabel="Paid revenue by week" height={170} />
              )}
              <div className="text-xs mt-1" style={{ color: C.inkSoft }}>Paid per week · last {weeks.length} weeks</div>
            </div>
          </Kpi>
        </div>
        <div className="grid grid-cols-2 gap-3">
        <Kpi icon={Hourglass} label="Waiting for payment" value={money(k.awaitingPayment)} hint={`${k.awaitingPaymentCount} visit${k.awaitingPaymentCount === 1 ? "" : "s"}`} tone={overdue.length ? "bad" : "warn"} onClick={() => onGo("frontdesk")} />
        <Kpi icon={Truck} label="To order" value={k.toOrder} hint={`${k.inTransit} in transit · ${k.late} late`} tone={k.late ? "bad" : k.toOrder ? "warn" : "ink"} onClick={() => onGo("ordering")} />
        <Kpi icon={Percent} label="Quotes that became purchases" value={k.conversion === null ? "—" : `${Math.round(k.conversion * 100)}%`} hint={`${k.visitsPurchased} bought · ${k.visitsQuoted} still open`}>
          {k.conversion !== null && <div className="mt-2"><Meter value={k.conversion} width="100%" /></div>}
        </Kpi>
        <Kpi icon={PackageCheck} label="Waiting on instructions" value={instr.length} hint="ordered, patient not told yet" tone={instr.length ? "warn" : "good"} onClick={() => onGo("ordering")} />
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <Card eyebrow="Needs attention" title={attention.length ? "To do today" : "All clear"} className="md:col-span-1">
          {attention.length === 0 && <Empty>Nothing needs attention.</Empty>}
          <div className="flex flex-col gap-1">
            {attention.map((a, i) => (
              <button key={i} onClick={() => onGo(a.go)} className="text-left flex items-start gap-2.5 text-sm py-2 px-2 -mx-2 rounded-lg hover:bg-[#F6F1E6]">
                <Pill tone={a.tone}>{a.tone === "red" ? "urgent" : a.tone === "amber" ? "today" : "soon"}</Pill>
                <span style={{ color: C.ink }}>{a.text}</span>
              </button>
            ))}
          </div>
        </Card>
        <Card eyebrow="Pipeline" title="Where every purchase is" className="md:col-span-2">
          <Help>From the patient saying yes to the patient having their instructions.</Help>
          <Stages stages={stages} />
        </Card>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Card eyebrow="Best sellers" title="Top peptides by paid revenue">
          <Help>What patients have actually paid for.</Help>
          <RankBars rows={top.map((t) => ({ name: t.peptide, value: t.revenue, note: `${t.lines} line${t.lines === 1 ? "" : "s"}` }))} fmt={money} empty="No paid orders yet." />
        </Card>
        <Card eyebrow="Follow up" title={`Quotes still open after ${s.quote_follow_up_days || "?"} days`} right={<span id="followups" />}>
          <Help>Patients who got a quote but haven't decided. A quick call can help.</Help>
          {follow.length === 0 && <Empty>No quotes waiting on a follow-up.</Empty>}
          <div className="flex flex-col">
            {follow.slice(0, 8).map((f) => (
              <div key={f.visitId} className="flex items-center justify-between gap-3 text-sm py-2" style={{ borderBottom: `1px solid ${C.line}` }}>
                <div className="min-w-0">
                  <button className="font-medium hover:underline" onClick={() => onOpenPatient(f.patient)}>{f.patient}</button>
                  <div className="text-xs truncate" style={{ color: C.inkSoft }}>{f.peptides.join(" + ")}</div>
                </div>
                <div className="text-right shrink-0">
                  <div style={{ fontFamily: FONT_MONO, fontWeight: 600 }}>{money(f.total)}</div>
                  <div className="text-xs" style={{ color: C.inkSoft }}>{f.ageDays} days ago</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
