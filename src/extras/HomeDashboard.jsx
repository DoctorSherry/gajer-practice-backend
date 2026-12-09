import React, { useMemo } from "react";
import { Wallet, Percent } from "lucide-react";
import { C, FONT_DISPLAY, FONT_MONO, money } from "../theme";
import { Card, Kpi, Empty, RingKpi } from "./ui";
import { AreaChart, Ring, Sparkline } from "./charts";
import { collectedOf } from "./journalLogic";
import { kpis, weeklyRevenue, purchaseStages, pendingPayments, quoteFollowUps, bySupply, awaitingInstructions, dailyRevenue } from "./ordersLogic";

const weekLabel = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
const TAGS = {
  red: { label: "Urgent", bg: "#F6E2DA", fg: "#A8553E" },
  amber: { label: "Today", bg: "#F3E7C4", fg: "#8A5F12" },
  grey: { label: "Soon", bg: "#EAE5DA", fg: "#5E564B" },
};
const dot = (color, text) => <div className="flex items-center gap-1.5"><span style={{ width: 8, height: 8, borderRadius: "50%", background: color, display: "inline-block" }} />{text}</div>;

function greeting(tz, name) {
  let hour = new Date().getHours();
  try { if (tz) hour = Number(new Date().toLocaleString("en-US", { timeZone: tz, hour: "numeric", hour12: false })) % 24; } catch { /* keep local hour */ }
  const part = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return name ? `${part}, ${name}` : part;
}

export default function HomeDashboard({ orders, config, loading, onGo, onOpenPatient, userName, journal }) {
  const s = config?.settings || {};
  const tz = s.timezone;
  const kOrders = useMemo(() => kpis(orders, tz), [orders, tz]);
  const weeksOrders = useMemo(() => weeklyRevenue(orders, tz, Number(s.dashboard_trend_weeks) || 1), [orders, tz, s.dashboard_trend_weeks]);
  // Money comes from the Journal (the practice's record of every sale). Orders stay the source for payments waiting, supplier steps and quotes.
  const jtx = journal && Array.isArray(journal.transactions) && journal.transactions.length ? journal.transactions : null;
  const fromJournal = useMemo(() => {
    if (!jtx) return null;
    const todayIso = new Date().toLocaleDateString("en-CA", { timeZone: tz });
    const monthKey = todayIso.slice(0, 7);
    const lm = new Date(+todayIso.slice(0, 4), +todayIso.slice(5, 7) - 2, 1);
    const lastKey = `${lm.getFullYear()}-${String(lm.getMonth() + 1).padStart(2, "0")}`;
    const n = Number(s.dashboard_trend_weeks) || 1;
    const t0 = new Date(+todayIso.slice(0, 4), +todayIso.slice(5, 7) - 1, +todayIso.slice(8, 10));
    const monday = new Date(t0); monday.setDate(t0.getDate() - ((t0.getDay() + 6) % 7));
    const buckets = Array.from({ length: n }, (_, i) => { const st = new Date(monday); st.setDate(monday.getDate() - (n - 1 - i) * 7); return { start: st, total: 0 }; });
    let month = 0, last = 0, today = 0;
    jtx.forEach((t) => {
      const d = t.date || ""; if (d.length < 10) return;
      const c = collectedOf(t);
      if (d.startsWith(monthKey)) month += c;
      if (d.startsWith(lastKey)) last += c;
      if (d === todayIso) today += c;
      const dt = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
      for (let i = buckets.length - 1; i >= 0; i--) { if (dt >= buckets[i].start) { buckets[i].total += c; break; } }
    });
    return { month, last, today, weeks: buckets };
  }, [jtx, tz, s.dashboard_trend_weeks]);
  const k = fromJournal ? { ...kOrders, monthRevenue: fromJournal.month, lastMonthRevenue: fromJournal.last } : kOrders;
  const weeks = fromJournal ? fromJournal.weeks : weeksOrders;
  const stages = useMemo(() => purchaseStages(orders), [orders]);
  const days = useMemo(() => dailyRevenue(orders, tz, 1), [orders, tz]);
  const pending = useMemo(() => pendingPayments(orders, tz, s.pending_payment_alert_days), [orders, tz, s.pending_payment_alert_days]);
  const overdue = pending.filter((g) => g.overdue);
  const follow = useMemo(() => quoteFollowUps(orders, tz, s.quote_follow_up_days), [orders, tz, s.quote_follow_up_days]);
  const late = bySupply(orders, "Late");
  const instr = awaitingInstructions(orders);

  const delta = k.lastMonthRevenue > 0 ? Math.round(((k.monthRevenue - k.lastMonthRevenue) / k.lastMonthRevenue) * 100) : null;
  const goal = s.monthly_revenue_goal || null;
  const goalFrac = goal ? k.monthRevenue / goal : k.lastMonthRevenue > 0 ? k.monthRevenue / k.lastMonthRevenue : null;
  const attention = [];
  if (overdue.length) attention.push({ tone: "red", text: `${overdue.length} payment${overdue.length === 1 ? "" : "s"} waiting ${s.pending_payment_alert_days}+ days`, act: "Collect", go: "frontdesk" });
  if (late.length) attention.push({ tone: "red", text: `${late.length} supplier order${late.length === 1 ? " is" : "s are"} past the expected date`, act: "Check", go: "ordering" });
  if (k.toOrder) attention.push({ tone: "amber", text: `${k.toOrder} paid item${k.toOrder === 1 ? "" : "s"} ready to order`, act: "Order", go: "ordering" });
  const shipDue = new Set(orders.filter((o) => o.shipmentStatus === "Due Today" || o.shipmentStatus === "Overdue").map((o) => o.patient)).size;
  if (shipDue) attention.push({ tone: "amber", text: `${shipDue} membership shipment${shipDue === 1 ? " is" : "s are"} due`, act: "Ship", go: "ordering" });
  if (instr.length) attention.push({ tone: "amber", text: `${instr.length} patient${instr.length === 1 ? "" : "s"} waiting for instructions`, act: "Send", go: "ordering" });
  if (follow.length) attention.push({ tone: "grey", text: `${follow.length} quote${follow.length === 1 ? "" : "s"} not followed up for ${s.quote_follow_up_days}+ days`, act: "Call", go: "followups" });

  const today = tz ? new Date().toLocaleDateString("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric" }) : "";
  const first = String(userName || "").split(/\s+/)[0];
  const spark = weeks.map((w) => w.total);
  const waitingVisits = pending.length;
  const toGo = goal ? Math.max(goal - k.monthRevenue, 0) : null;

  return (
    <div className="flex flex-col gap-4 tgp-tab-content">
      <div className="flex items-end justify-between flex-wrap gap-2">
        <div>
          <div className="text-xs uppercase" style={{ color: C.amber, letterSpacing: "0.1em", fontWeight: 600 }}>{today || "Today"}</div>
          <div className="text-3xl" style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, letterSpacing: "-0.02em", color: C.ink }}>{greeting(tz, first)}</div>
          <div className="text-sm mt-0.5" style={{ color: C.inkSoft }}>Here is what needs you today. Tap any card to go straight to it.</div>
        </div>
      </div>

      <div className="gp-grid-4">
        <Kpi icon={Wallet} label="Paid this month" value={money(k.monthRevenue)} hint={fromJournal ? "from the sales journal" : undefined}
          delta={delta === null ? undefined : { text: `${delta >= 0 ? "+" : ""}${delta}% vs last month`, tone: delta >= 0 ? "good" : "bad" }}
          spark={<Sparkline values={spark} />} />
        <RingKpi label="Waiting for payment" tone={overdue.length ? "bad" : "ink"} onClick={() => onGo("frontdesk")}
          segs={[{ frac: waitingVisits ? overdue.length / waitingVisits : 0, color: C.clay }, { frac: waitingVisits ? (waitingVisits - overdue.length) / waitingVisits : 0, color: "#D4B26A" }]}
          center={waitingVisits} value={money(k.awaitingPayment)} hint={overdue.length ? `${overdue.length} overdue` : "none overdue"} />
        <RingKpi label="Ready to order" tone={late.length ? "bad" : k.toOrder ? "warn" : "ink"} onClick={() => onGo("ordering")}
          segs={(() => { const t = k.toOrder + k.inTransit + k.late || 1; return [{ frac: k.toOrder / t, color: "#A9781F" }, { frac: k.inTransit / t, color: "#3A352E" }, { frac: k.late / t, color: C.clay }]; })()}
          center={k.toOrder}
          legend={<div className="text-xs mt-0.5 flex flex-col gap-0.5" style={{ color: C.inkSoft }}>{dot("#A9781F", `${k.toOrder} to order`)}{dot("#3A352E", `${k.inTransit} on the way`)}{dot(C.clay, `${k.late} late`)}</div>} />
        <RingKpi label="Quotes that became purchases" tone="good"
          segs={[{ frac: k.conversion || 0, color: C.success }]} center={k.conversion === null ? "—" : `${Math.round(k.conversion * 100)}%`} font={15}
          value={`${k.visitsPurchased} bought`} hint={`${k.visitsQuoted} still open`} />
      </div>

      <div className="gp-grid-3">
        <Card className="gp-span-2" eyebrow="Money collected" title="Each week, last 8 weeks"
          right={<div className="text-xs" style={{ color: C.inkSoft }}>{fromJournal ? "From the sales journal. " : ""}The dot on the right is this week</div>}>
          {orders.length === 0 && loading ? <Empty>Loading…</Empty> : (
            <AreaChart items={weeks.map((b, i) => ({ label: weekLabel(b.start), detail: `Week of ${weekLabel(b.start)}`, value: b.total }))} fmt={money} ariaLabel="Paid revenue by week" />
          )}
        </Card>
        <Card eyebrow={goal ? "Monthly goal" : "Compared with last month"} title={goal ? (toGo > 0 ? `${money(toGo)} to go` : "Goal reached") : (goalFrac === null ? "No data yet" : `${Math.round(goalFrac * 100)}% of last month`)}>
          <div className="flex flex-col items-center gap-3 text-center">
            <Ring segs={[{ frac: Math.min(goalFrac || 0, 1), color: "#A9781F" }]} center={goalFrac === null ? "—" : `${Math.round(goalFrac * 100)}%`} size={150} stroke={13} font={32} label="Progress this month" />
            <div className="text-sm" style={{ color: C.inkSoft }}>
              {goal ? <>of your <b style={{ color: C.ink }}>{money(goal)}</b> goal</> : <>last month: <b style={{ color: C.ink }}>{money(k.lastMonthRevenue)}</b></>}
              <br />paid today <b style={{ color: C.ink }}>{money(fromJournal ? fromJournal.today : (days.flat().find((d) => d.today)?.total || 0))}</b>
            </div>
          </div>
        </Card>
      </div>

      <div className="gp-grid-2">
        <Card eyebrow="Needs attention" title={attention.length ? "To do today" : "All clear"}>
          {attention.length === 0 ? <div className="text-sm" style={{ color: C.inkSoft }}>Nothing is waiting on you right now.</div> : (
            <div className="flex flex-col">
              {attention.map((a, i) => {
                const t = TAGS[a.tone];
                return (
                  <button key={i} onClick={() => (a.go === "followups" ? document.getElementById("gp-followups")?.scrollIntoView({ behavior: "smooth", block: "center" }) : onGo(a.go))} className="flex items-center gap-3 py-3 text-left" style={{ borderTop: i ? `1px solid #EFE9DC` : "none", background: "none" }}>
                    <span className="text-xs px-2.5 py-1 rounded-full shrink-0" style={{ background: t.bg, color: t.fg, fontWeight: 700, letterSpacing: "0.03em" }}>{t.label.toUpperCase()}</span>
                    <span className="flex-1 text-sm">{a.text}</span>
                    <span className="text-sm shrink-0" style={{ color: C.forest, fontWeight: 700 }}>{a.act} →</span>
                  </button>
                );
              })}
            </div>
          )}
        </Card>
        <Card eyebrow="Purchases" title="Where each purchase is right now">
          <div className="text-xs -mt-2 mb-2" style={{ color: C.inkSoft }}>Every purchase appears once, at the step it is waiting on. Tap a line to go there.</div>
          <div className="flex flex-col">
            {[
              ["Waiting for payment", "The patient said yes but hasn't paid yet.", stages.pay, "frontdesk"],
              ["Ready to order", "Paid. Time to order it from the supplier.", stages.order, "ordering"],
              ["On the way", "Ordered. Waiting for it to arrive.", stages.way, "ordering"],
              ["Tell the patient", "It arrived. Send the patient their instructions.", stages.tell, "ordering"],
              ["All finished", "The patient has everything.", stages.done, null],
            ].map(([label, hint, n, go], i) => {
              const Tag = go ? "button" : "div";
              return (
                <Tag key={label} onClick={go ? () => onGo(go) : undefined} className="flex items-center gap-3 py-2.5 text-left" style={{ borderTop: i ? "1px solid #EFE9DC" : "none", opacity: n === 0 ? 0.55 : 1 }}>
                  <span className="shrink-0 text-center" style={{ width: 40, fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 24, color: C.ink }}>{n}</span>
                  <span className="flex-1"><span className="block text-sm font-semibold" style={{ color: C.ink }}>{label}</span><span className="block text-xs" style={{ color: C.inkSoft }}>{hint}</span></span>
                  {go && n > 0 && <span className="text-sm shrink-0" style={{ color: C.forest, fontWeight: 700 }}>Open →</span>}
                </Tag>
              );
            })}
          </div>
        </Card>
      </div>

      {follow.length > 0 && (
        <Card eyebrow="Follow up" title={`Quotes still open after ${s.quote_follow_up_days || "?"} days`} right={<span id="gp-followups" />}>
          <div className="text-xs -mt-2 mb-2" style={{ color: C.inkSoft }}>Patients who got a quote but haven't decided. A quick call can help.</div>
          <div className="flex flex-col">
            {follow.slice(0, 8).map((f) => (
              <div key={f.visitId} className="flex items-center justify-between gap-3 text-sm py-2.5" style={{ borderTop: `1px solid #EFE9DC` }}>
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
      )}
    </div>
  );
}
