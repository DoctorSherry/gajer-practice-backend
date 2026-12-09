import React, { useEffect, useRef, useState } from "react";
import { MessageCircle, Send, X } from "lucide-react";
import { C, money } from "../theme";
import { prettyPeptide, kpis, pendingPayments, bySupply, awaitingInstructions, quoteFollowUps, shoppingList, patientSummary, topPeptides } from "./ordersLogic";

/* A small rule-based helper. It only reads the orders already loaded and the sheet-driven settings;
   it never writes anything. Replies can carry a button that jumps to the right tab. */
function answer(text, { orders, config, patientIds }) {
  const q = text.toLowerCase();
  const s = config?.settings || {};
  const tz = s.timezone;
  const has = (...w) => w.some((x) => q.includes(x));
  const fmtList = (arr, n = 6) => arr.slice(0, n).join("\n") + (arr.length > n ? `\n…and ${arr.length - n} more` : "");

  // patient lookup: any known patient ID mentioned in the message
  const hit = patientIds.find((id) => id && q.includes(id.toLowerCase()));
  if (hit) {
    const rows = patientSummary(orders, hit);
    if (!rows.length) return { text: `${hit} has no orders yet.`, open: { patient: hit } };
    const unpaid = rows.filter((o) => o.type === "purchase" && o.paymentStatus !== "paid");
    const quotes = rows.filter((o) => o.type !== "purchase");
    return {
      text: `${hit}: ${rows.length} line(s). ${unpaid.length} waiting for payment (${money(unpaid.reduce((n, o) => n + (Number(o.patientPrice) || 0), 0))}), ${quotes.length} quote-only, ${rows.filter((o) => o.status === "Completed").length} completed.`,
      open: { patient: hit },
    };
  }
  if (has("pending", "unpaid", "owe", "payment", "front desk", "waiting for pay")) {
    const g = pendingPayments(orders, tz, s.pending_payment_alert_days);
    if (!g.length) return { text: "Nothing is waiting for payment.", go: "frontdesk" };
    return { text: `${g.length} visit(s) waiting for payment, ${money(g.reduce((n, x) => n + x.total, 0))} in total:\n` + fmtList(g.map((x) => `• ${x.patient} — ${money(x.total)} (${x.daysWaiting}d)${x.overdue ? " ⚠" : ""}`)), go: "frontdesk" };
  }
  if (has("late", "overdue supplier", "delayed")) {
    const l = bySupply(orders, "Late");
    return { text: l.length ? `${l.length} supplier line(s) are past the expected arrival:\n` + fmtList(l.map((o) => `• ${prettyPeptide(o.peptide)} for ${o.patient} (expected ${o.expectedArrival})`)) : "Nothing is late.", go: "ordering" };
  }
  if (has("transit", "shipped", "arriv", "tracking")) {
    const t = bySupply(orders, "In transit");
    return { text: t.length ? `${t.length} line(s) in transit:\n` + fmtList(t.map((o) => `• ${prettyPeptide(o.peptide)} for ${o.patient}${o.expectedArrival ? ` — expected ${o.expectedArrival}` : ""}`)) : "Nothing is in transit.", go: "ordering" };
  }
  if (has("to order", "order list", "need to order", "buy", "shopping", "supplier")) {
    const l = shoppingList(orders);
    return { text: l.length ? "To buy from the supplier:\n" + fmtList(l.map((r) => `• ${prettyPeptide(r.peptide)} — ${r.lines} line(s), ${r.patients} patient(s)`)) : "Nothing is waiting to be ordered.", go: "ordering" };
  }
  if (has("instruction")) {
    const a = awaitingInstructions(orders);
    return { text: a.length ? `${a.length} line(s) are waiting for patient instructions:\n` + fmtList(a.map((o) => `• ${o.patient} — ${prettyPeptide(o.peptide)}`)) : "No one is waiting for instructions.", go: "ordering" };
  }
  if (has("follow", "quote", "consult")) {
    const f = quoteFollowUps(orders, tz, s.quote_follow_up_days);
    return { text: f.length ? `${f.length} quote(s) older than ${s.quote_follow_up_days} days with no purchase:\n` + fmtList(f.map((x) => `• ${x.patient} — ${x.peptides.join(" + ")} (${x.ageDays}d)`)) : "No quotes need a follow-up.", go: "home" };
  }
  if (has("revenue", "sales", "paid", "money", "month", "conversion", "how are we")) {
    const k = kpis(orders, tz);
    return { text: `Paid this month: ${money(k.monthRevenue)} (last month ${money(k.lastMonthRevenue)}). Waiting for payment: ${money(k.awaitingPayment)}. ${k.conversion === null ? "" : `${Math.round(k.conversion * 100)}% of visits became purchases.`}`, go: "home" };
  }
  if (has("top", "best", "popular")) {
    const t = topPeptides(orders, 5);
    return { text: t.length ? "Top peptides by paid revenue:\n" + fmtList(t.map((x) => `• ${prettyPeptide(x.peptide)} — ${money(x.revenue)}`)) : "No paid orders yet." };
  }
  if (has("payment method", "how can they pay", "pay by")) {
    return { text: "Payment methods (from the journal sheet): " + ((config?.paymentMethods || []).join(", ") || "none found") };
  }
  return { text: "I can answer things like: who still owes payment, what to order, what is late or in transit, who is waiting for instructions, quotes to follow up, this month's revenue — or type a patient ID." };
}

export default function AssistantChat({ orders, config, patientIds, onGo, onOpenPatient }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [log, setLog] = useState([{ from: "bot", text: "Hi! Ask me about payments, supplier orders, quotes or a patient." }]);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [log, open]);

  function send(t) {
    const text = (t ?? input).trim();
    if (!text) return;
    const r = answer(text, { orders, config, patientIds });
    setLog((l) => [...l, { from: "me", text }, { from: "bot", ...r }]);
    setInput("");
  }
  const quick = ["Who still owes payment?", "What should I order?", "What is late?", "Revenue this month"];

  return (
    <div className="print-hide" style={{ position: "fixed", right: 16, bottom: 16, zIndex: 50 }}>
      {open && (
        <div className="rounded-xl shadow-lg flex flex-col mb-2" style={{ width: 340, maxWidth: "90vw", height: 420, background: C.card, border: `1px solid ${C.line}` }}>
          <div className="flex items-center justify-between px-3 py-2" style={{ background: C.teal, color: "white", borderRadius: "12px 12px 0 0" }}>
            <span className="text-sm font-medium">Practice assistant</span>
            <button onClick={() => setOpen(false)} aria-label="Close"><X size={16} /></button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
            {log.map((m, i) => (
              <div key={i} className={m.from === "me" ? "self-end" : "self-start"} style={{ maxWidth: "88%" }}>
                <div className="text-sm px-3 py-2 rounded-lg whitespace-pre-line" style={{ background: m.from === "me" ? C.tealSoft : C.paper, color: C.ink }}>{m.text}</div>
                {m.go && <button className="text-xs mt-1 underline" style={{ color: C.teal }} onClick={() => { onGo(m.go); setOpen(false); }}>Open it</button>}
                {m.open && <button className="text-xs mt-1 underline" style={{ color: C.teal }} onClick={() => { onOpenPatient(m.open.patient); setOpen(false); }}>Open {m.open.patient}</button>}
              </div>
            ))}
            <div ref={end} />
          </div>
          <div className="px-3 pb-1 flex gap-1 flex-wrap">
            {quick.map((qk) => <button key={qk} onClick={() => send(qk)} className="text-xs px-2 py-1 rounded-full" style={{ background: C.tealSoft, color: C.tealDark }}>{qk}</button>)}
          </div>
          <div className="flex items-center gap-2 p-2" style={{ borderTop: `1px solid ${C.line}` }}>
            <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} placeholder="Ask something…" className="flex-1 px-2 py-1.5 rounded-md text-sm outline-none" style={{ border: `1px solid ${C.line}` }} />
            <button onClick={() => send()} aria-label="Send" className="p-2 rounded-md" style={{ background: C.teal, color: "white" }}><Send size={14} /></button>
          </div>
        </div>
      )}
      <button onClick={() => setOpen((o) => !o)} className="rounded-full p-3 shadow-lg" style={{ background: C.teal, color: "white" }} aria-label="Open the assistant"><MessageCircle size={20} /></button>
    </div>
  );
}
