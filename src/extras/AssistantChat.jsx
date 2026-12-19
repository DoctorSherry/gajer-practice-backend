import { isOpsQuestion, opsAnswer } from "./opsIntents";
import React, { useEffect, useRef, useState } from "react";
import { MessageCircle, Send, X } from "lucide-react";
import { C, money } from "../theme";
import { prettyPeptide, kpis, pendingPayments, bySupply, awaitingInstructions, quoteFollowUps, shoppingList, patientSummary, topPeptides, monthlyRevenue, revenueByMethod, salesSummary, monthLabel } from "./ordersLogic";


/* ---- AI helper support -------------------------------------------------------------------
   Patient IDs in this practice are real names, so before anything is sent to the AI service every
   name is swapped for an alias (Patient 1, Patient 2 ...). The reply is swapped back for display. */
function makeAliaser(names) {
  const list = [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length);
  const toAlias = new Map(list.map((n, i) => [n.toLowerCase(), `Patient ${i + 1}`]));
  const fromAlias = new Map(list.map((n, i) => [`Patient ${i + 1}`, n]));
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = list.length ? new RegExp(list.map(esc).join("|"), "gi") : null;
  return {
    hide: (t) => (re ? String(t ?? "").replace(re, (m) => toAlias.get(m.toLowerCase()) || m) : String(t ?? "")),
    show: (t) => String(t ?? "").replace(/Patient (\d+)\b/g, (m) => fromAlias.get(m) || m),
    alias: (n) => toAlias.get(String(n || "").toLowerCase()) || "Unknown patient",
  };
}

/* A compact, read-only text summary of what the app has already loaded. No DOBs, no names, no contact details. */
function buildSnapshot(orders, config, al) {
  const s = config?.settings || {};
  const tz = s.timezone;
  const k = kpis(orders, tz);
  const sales = salesSummary(orders, tz);
  const L = [];
  L.push(`Clinic: ${s.clinicName || ""}. Time zone: ${tz}. Waiting-for-payment alert after ${s.pending_payment_alert_days} days.`);
  L.push(`Totals: collected this month ${money(k.monthRevenue)}; last month ${money(k.lastMonthRevenue)}; this year ${money(sales.yearRevenue)}; all time ${money(sales.allTimeRevenue)}; collected today ${money(sales.todayRevenue)}; waiting for payment ${money(k.awaitingPayment)} across ${k.awaitingPaymentCount} visits; supplier: ${k.toOrder} to order, ${k.inTransit} in transit, ${k.late} late; ${k.awaitingInstructions} waiting for instructions; ${k.visitsPurchased} purchased visits vs ${k.visitsQuoted} quote-only visits.`);
  L.push("Revenue by month (collected): " + monthlyRevenue(orders).slice(-12).map((m) => `${monthLabel(m.start)} ${money(m.total)}`).join("; "));
  L.push("Revenue by payment method: " + revenueByMethod(orders).slice(0, 10).map((m) => `${m.method} ${money(m.revenue)}`).join("; "));
  L.push("Top peptides by revenue: " + topPeptides(orders, 8).map((t) => `${prettyPeptide(t.peptide)} ${money(t.revenue)}`).join("; "));
  L.push("Waiting for payment:\n" + (pendingPayments(orders, tz, s.pending_payment_alert_days).slice(0, 40).map((g) => `- ${al.alias(g.patient)}, ${money(g.total)}, ${g.daysWaiting} days, sent ${g.date}`).join("\n") || "none"));
  L.push("To order from supplier:\n" + (shoppingList(orders).slice(0, 40).map((r) => `- ${prettyPeptide(r.peptide)}: ${r.lines} lines, ${r.units} units`).join("\n") || "none"));
  const ship = (st) => bySupply(orders, st).slice(0, 30).map((o) => `- ${al.alias(o.patient)} ${prettyPeptide(o.peptide)}${o.expectedArrival ? `, expected ${o.expectedArrival}` : ""}${o.supplierOrderNo ? `, supplier order ${o.supplierOrderNo}` : ""}`).join("\n") || "none";
  L.push("Late from supplier:\n" + ship("Late"));
  L.push("In transit:\n" + ship("In transit"));
  L.push("Waiting for instructions:\n" + (awaitingInstructions(orders).slice(0, 30).map((o) => `- ${al.alias(o.patient)} ${prettyPeptide(o.peptide)}`).join("\n") || "none"));
  L.push("Quotes to follow up:\n" + (quoteFollowUps(orders, tz, Number(s.quote_follow_up_days) || 7).slice(0, 25).map((g) => `- ${al.alias(g.patient)}, ${money(g.total)}, ${g.ageDays} days old`).join("\n") || "none"));
  const recent = [...orders].sort((a, b) => (new Date(b.date) || 0) - (new Date(a.date) || 0)).slice(0, 250);
  L.push("Most recent order lines (patient | date | type | peptide | status | supply | price | payment):\n" + recent.map((o) => [al.alias(o.patient), o.date, o.type, prettyPeptide(o.peptide), o.status || "", o.supplyStatus || "", money(Number(o.patientPrice) || 0), o.paymentStatus === "paid" ? `paid ${o.paymentDate || ""} ${o.collectionMethod || ""}`.trim() : "unpaid"].join(" | ")).join("\n"));
  return L.join("\n\n");
}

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

export default function AssistantChat({ orders, config, patientIds, onGo, onOpenPatient, onOpenPeptide, authFetch }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [log, setLog] = useState([{ from: "bot", text: "Hi! Ask me about payments, supplier orders, quotes, Peptide Ops orders (flagged, workload, completion rate) or a patient — or how to do something in the app." }]);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [log, open]);

  const [thinking, setThinking] = useState(false);
  const opsCache = useRef(null); // the Peptide Ops orders, re-read at most once a minute
  async function askOps(text) {
    if (!authFetch) return { text: "I can't reach the Peptide Ops orders right now." };
    if (!opsCache.current || Date.now() - opsCache.current.at > 60000) opsCache.current = { at: Date.now(), data: await authFetch("/peptideops") };
    const d = opsCache.current.data || {};
    if (d.configured === false) return { text: "Peptide Ops is not set up yet. An admin needs to fill in its rows on the Settings tab." };
    if (d.error) return { text: d.error };
    const names = d.ownerNames || {};
    const ownerName = (r) => { const v = String(r || "").trim(); return !v ? "Unassigned" : names[v.toUpperCase()] || v; };
    const owners = [...new Set([...Object.values(names), ...(d.team || [])])].filter((n) => n && !/^unassigned$/i.test(n));
    return opsAnswer(text, { orders: d.orders || [], statuses: d.statuses || [], owners, ownerName });
  }
  const aiOn = !!config?.aiAssistant && !!authFetch;

  async function send(t) {
    const text = (t ?? input).trim();
    if (!text || thinking) return;
    setInput("");
    // Questions about the Peptide Ops orders (flagged, workload, completion rate...) are answered from that sheet.
    if (isOpsQuestion(text)) {
      setLog((l) => [...l, { from: "me", text }]); setThinking(true);
      try { const r = await askOps(text); setLog((l) => [...l, { from: "bot", ...r }]); }
      catch (e) { setLog((l) => [...l, { from: "bot", text: `I couldn't read the Peptide Ops orders: ${e.message}` }]); }
      setThinking(false);
      return;
    }
    // Quick rule-based answers (with their "Open it" buttons) are instant and free; the AI handles everything else.
    const rule = answer(text, { orders, config, patientIds });
    const isFallback = /^I can answer things like/.test(rule.text);
    if (!aiOn || !isFallback) {
      setLog((l) => [...l, { from: "me", text }, { from: "bot", ...rule }]);
      return;
    }
    setLog((l) => [...l, { from: "me", text }]);
    setThinking(true);
    try {
      const al = makeAliaser([...(patientIds || []), ...orders.map((o) => o.patient)]);
      const history = log.filter((m) => m.text).map((m) => ({ from: m.from, text: m.from === "me" ? al.hide(m.text) : m.aiRaw || al.hide(m.text) }));
      const data = await authFetch("/assistant", { method: "POST", body: JSON.stringify({ question: al.hide(text), history, snapshot: buildSnapshot(orders, config, al) }) });
      let reply = String(data.reply || "").trim();
      const m = reply.match(/\n?OPEN:\s*([a-z]+)\s*$/i);
      if (m) reply = reply.slice(0, m.index).trim();
      const go = m && ["home", "search", "plan", "customblend", "history", "insights", "frontdesk", "orders", "ordering", "peptideops", "import", "export", "admin", "membership"].includes(m[1].toLowerCase()) ? m[1].toLowerCase() : undefined;
      setLog((l) => [...l, { from: "bot", text: al.show(reply), aiRaw: reply, go, ai: true }]);
    } catch (e) {
      setLog((l) => [...l, { from: "bot", ...rule, text: `${rule.text}\n\n(The AI helper couldn't be reached: ${e.message})` }]);
    }
    setThinking(false);
  }
  const quick = ["Who still owes payment?", "What should I order?", "What is late?", "Revenue this month", "Flagged peptide orders", "Peptide ops workload"];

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
                {m.go && <button className="text-xs font-medium mt-1.5 px-2.5 py-1 rounded-md" style={{ color: C.tealDark, border: `1px solid ${C.line}`, background: C.card }} onClick={() => { if (m.status && onOpenPeptide) onOpenPeptide(m.status); else onGo(m.go); setOpen(false); }}>Open it</button>}
                {m.open && <button className="text-xs font-medium mt-1.5 px-2.5 py-1 rounded-md" style={{ color: C.tealDark, border: `1px solid ${C.line}`, background: C.card }} onClick={() => { onOpenPatient(m.open.patient); setOpen(false); }}>Open {m.open.patient}</button>}
              </div>
            ))}
            {thinking && <div className="self-start text-xs px-3 py-2 rounded-lg" style={{ background: C.paper, color: C.inkSoft }}>Thinking…</div>}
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
