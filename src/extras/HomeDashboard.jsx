import React, { useMemo } from "react";
import { C, FONT_MONO, money } from "../theme";
import { Card, Kpi, Pill, Empty } from "./ui";
import { kpis, weeklyRevenue, topPeptides, funnel, pendingPayments, quoteFollowUps, bySupply, awaitingInstructions } from "./ordersLogic";

function RevenueChart({ buckets }) {
  const max = Math.max(1, ...buckets.map((b) => b.total));
  const W = 560, H = 160, padL = 8, padB = 22, gap = 8;
  const bw = (W - padL) / buckets.length - gap;
  const label = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Paid revenue by week" style={{ width: "100%", height: "auto" }}>
      {buckets.map((b, i) => {
        const h = Math.round(((H - padB - 16) * b.total) / max);
        const x = padL + i * (bw + gap);
        const y = H - padB - h;
        return (
          <g key={i}>
            <rect x={x} y={y} width={bw} height={Math.max(h, b.total > 0 ? 2 : 0)} rx="3" fill={i === buckets.length - 1 ? C.amber : C.teal}>
              <title>{`Week of ${label(b.start)}: ${money(b.total)}`}</title>
            </rect>
            {b.total > 0 && <text x={x + bw / 2} y={y - 4} textAnchor="middle" fontSize="9" fill={C.inkSoft}>{Math.round(b.total).toLocaleString()}</text>}
            <text x={x + bw / 2} y={H - 6} textAnchor="middle" fontSize="9" fill={C.inkSoft}>{label(b.start)}</text>
          </g>
        );
      })}
    </svg>
  );
}

export default function HomeDashboard({ orders, config, loading, onGo, onOpenPatient }) {
  const s = config?.settings || {};
  const tz = s.timezone;
  const k = useMemo(() => kpis(orders, tz), [orders, tz]);
  const weeks = useMemo(() => weeklyRevenue(orders, tz, Number(s.dashboard_trend_weeks) || 1), [orders, tz, s.dashboard_trend_weeks]);
  const top = useMemo(() => topPeptides(orders), [orders]);
  const fun = useMemo(() => funnel(orders), [orders]);
  const funMax = Math.max(1, ...fun.map((f) => f.count));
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

  return (
    <div className="flex flex-col gap-4 tgp-tab-content">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi label="Paid this month" value={money(k.monthRevenue)} hint={delta === null ? "no data for last month" : `${delta >= 0 ? "+" : ""}${delta}% vs last month`} tone="good" />
        <Kpi label="Waiting for payment" value={money(k.awaitingPayment)} hint={`${k.awaitingPaymentCount} visit${k.awaitingPaymentCount === 1 ? "" : "s"}`} tone={overdue.length ? "bad" : "warn"} onClick={() => onGo("frontdesk")} />
        <Kpi label="To order" value={k.toOrder} hint={`${k.inTransit} in transit · ${k.late} late`} tone={k.late ? "bad" : "ink"} onClick={() => onGo("ordering")} />
        <Kpi label="Quote → purchase" value={k.conversion === null ? "—" : `${Math.round(k.conversion * 100)}%`} hint={`${k.visitsPurchased} bought · ${k.visitsQuoted} still quotes`} />
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <Card className="md:col-span-2" eyebrow="Revenue" title={`Paid per week · last ${weeks.length} weeks`}>
          {orders.length === 0 && loading ? <Empty>Loading…</Empty> : <RevenueChart buckets={weeks} />}
        </Card>
        <Card eyebrow="Needs attention" title={attention.length ? "To do" : "All clear"}>
          {attention.length === 0 && <Empty>Nothing needs attention.</Empty>}
          <div className="flex flex-col gap-2">
            {attention.map((a, i) => (
              <button key={i} onClick={() => onGo(a.go)} className="text-left flex items-start gap-2 text-sm">
                <Pill tone={a.tone}>{a.tone === "red" ? "urgent" : a.tone === "amber" ? "today" : "soon"}</Pill>
                <span style={{ color: C.ink }}>{a.text}</span>
              </button>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Card eyebrow="Pipeline" title="Where every purchase is">
          <div className="flex flex-col gap-1.5">
            {fun.map((f) => (
              <div key={f.label} className="flex items-center gap-2 text-xs">
                <div style={{ width: 130, color: C.inkSoft }}>{f.label}</div>
                <div className="flex-1 rounded" style={{ background: C.tealSoft, height: 14 }}>
                  <div className="rounded" style={{ width: `${(f.count / funMax) * 100}%`, background: C.teal, height: 14, minWidth: f.count ? 3 : 0 }} />
                </div>
                <div style={{ width: 28, textAlign: "right", fontFamily: FONT_MONO }}>{f.count}</div>
              </div>
            ))}
          </div>
        </Card>
        <Card eyebrow="Best sellers" title="Top peptides by paid revenue">
          {top.length === 0 && <Empty>No paid orders yet.</Empty>}
          {top.map((t) => (
            <div key={t.peptide} className="flex items-center justify-between text-sm py-1" style={{ borderBottom: `1px solid ${C.line}` }}>
              <span>{t.peptide}</span>
              <span className="text-xs" style={{ fontFamily: FONT_MONO, color: C.inkSoft }}>{money(t.revenue)} · {t.lines}</span>
            </div>
          ))}
        </Card>
      </div>

      <Card eyebrow="Follow up" title={`Quotes still open after ${s.quote_follow_up_days || "?"} days`} right={<span id="followups" />}>
        {follow.length === 0 && <Empty>No quotes waiting on a follow-up.</Empty>}
        <div className="flex flex-col gap-1">
          {follow.slice(0, 12).map((f) => (
            <div key={f.visitId} className="flex items-center justify-between text-sm py-1.5" style={{ borderBottom: `1px solid ${C.line}` }}>
              <div>
                <button className="font-medium underline-offset-2 hover:underline" onClick={() => onOpenPatient(f.patient)}>{f.patient}</button>
                <span className="text-xs ml-2" style={{ color: C.inkSoft }}>{f.peptides.join(" + ")}</span>
              </div>
              <div className="text-xs" style={{ color: C.inkSoft }}>{f.ageDays} days ago · <span style={{ fontFamily: FONT_MONO }}>{money(f.total)}</span></div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
