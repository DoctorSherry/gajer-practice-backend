import { isOpsQuestion, opsAnswer } from "./opsIntents";
import React, { useEffect, useRef, useState } from "react";
import { Send, X, ArrowRight } from "lucide-react";
import { Pep, PEP_CSS, useLook, Confetti, CountUp, Spark } from "./Pep";
import { localIntent, salesAnswer, doctorAnswer, doctorNames, periodFromSpec } from "./pepBrain";
import { setPepLink } from "./pepLink";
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
    const owed = g.reduce((n, x) => n + x.total, 0), late = g.filter((x) => x.overdue).length;
    return { text: `${g.length} visit(s) waiting for payment, ${money(owed)} in total:\n` + fmtList(g.map((x) => `• ${x.patient} — ${money(x.total)} (${x.daysWaiting}d)${x.overdue ? " ⚠" : ""}`)), go: "frontdesk", card: { big: money(owed), label: `waiting for payment · ${g.length} visit${g.length === 1 ? "" : "s"}`, sub: late ? `${late} overdue` : "none overdue", tone: late ? "warn" : "ok" } };
  }
  if (has("late", "overdue supplier", "delayed")) {
    const l = bySupply(orders, "Late");
    return { text: l.length ? `${l.length} supplier line(s) are past the expected arrival:\n` + fmtList(l.map((o) => `• ${prettyPeptide(o.peptide)} for ${o.patient} (expected ${o.expectedArrival})`)) : "Nothing is late.", go: "ordering", card: l.length ? { big: String(l.length), label: "supplier lines running late", tone: "warn" } : undefined };
  }
  if (has("transit", "shipped", "arriv", "tracking")) {
    const t = bySupply(orders, "In transit");
    return { text: t.length ? `${t.length} line(s) in transit:\n` + fmtList(t.map((o) => `• ${prettyPeptide(o.peptide)} for ${o.patient}${o.expectedArrival ? ` — expected ${o.expectedArrival}` : ""}`)) : "Nothing is in transit.", go: "ordering", card: t.length ? { big: String(t.length), label: "lines on the way" } : undefined };
  }
  if (has("to order", "order list", "need to order", "buy", "shopping", "supplier")) {
    const l = shoppingList(orders);
    return { text: l.length ? "To buy from the supplier:\n" + fmtList(l.map((r) => `• ${prettyPeptide(r.peptide)} — ${r.lines} line(s), ${r.patients} patient(s)`)) : "Nothing is waiting to be ordered.", go: "ordering", card: l.length ? { big: String(l.reduce((n, r) => n + r.lines, 0)), label: `lines to order · ${l.length} peptide${l.length === 1 ? "" : "s"}` } : undefined };
  }
  if (has("instruction")) {
    const a = awaitingInstructions(orders);
    return { text: a.length ? `${a.length} line(s) are waiting for patient instructions:\n` + fmtList(a.map((o) => `• ${o.patient} — ${prettyPeptide(o.peptide)}`)) : "No one is waiting for instructions.", go: "ordering" };
  }
  if (has("follow", "quote", "consult")) {
    const f = quoteFollowUps(orders, tz, s.quote_follow_up_days);
    return { text: f.length ? `${f.length} quote(s) older than ${s.quote_follow_up_days} days with no purchase:\n` + fmtList(f.map((x) => `• ${x.patient} — ${x.peptides.join(" + ")} (${x.ageDays}d)`)) : "No quotes need a follow-up.", go: "home" };
  }
  if (has("revenue", "sales", "conversion", "how are we doing")) {
    const k = kpis(orders, tz);
    const trend = monthlyRevenue(orders).slice(-8).map((m) => m.total);
    return { text: `Paid this month: ${money(k.monthRevenue)} (last month ${money(k.lastMonthRevenue)}). Waiting for payment: ${money(k.awaitingPayment)}. ${k.conversion === null ? "" : `${Math.round(k.conversion * 100)}% of visits became purchases.`}`, go: "home", card: { big: money(k.monthRevenue), label: "paid this month", sub: `last month ${money(k.lastMonthRevenue)}`, spark: trend, tone: k.monthRevenue >= k.lastMonthRevenue ? "ok" : "plain" } };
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

/* A small result card under an answer: the number counts up, the trend draws itself. */
function AnswerCard({ card }) {
  const tone = card.tone === "warn" ? { bar: C.clay, soft: C.claySoft, ink: "#8a4a38" } : card.tone === "ok" ? { bar: C.success, soft: C.successSoft, ink: C.success } : { bar: C.forest, soft: C.forestSoft, ink: C.forest };
  return (
    <div className="pep-card mt-2 flex items-center gap-3 px-3.5 py-2.5" data-testid="answer-card" style={{ background: C.card, border: `1px solid ${C.line}`, borderLeft: `4px solid ${tone.bar}`, borderRadius: 14, boxShadow: "0 2px 8px rgba(0,0,0,.05)" }}>
      <div className="min-w-0 flex-1">
        <div className="text-2xl font-semibold leading-none" style={{ color: tone.ink, fontVariantNumeric: "tabular-nums" }}><CountUp value={card.big} /></div>
        <div className="text-xs mt-1" style={{ color: C.inkSoft }}>{card.label}</div>
        {card.sub && <div className="text-xs mt-0.5 font-medium" style={{ color: card.tone === "warn" ? "#8a4a38" : C.inkSoft }}>{card.sub}</div>}
      </div>
      {card.spark && <Spark points={card.spark} color={tone.bar} />}
    </div>
  );
}

/* Pep flying from the chat to the tab it just opened, leaving a sparkle trail; the tab then pulses once. */
function Flight({ f, onDone }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current; if (!el || !el.animate) { onDone(); return; }
    const dx = f.x1 - f.x0, dy = f.y1 - f.y0, W = 750;
    const path = (t) => `translate(${f.x0 + dx * t - 20}px, ${f.y0 + dy * t - 20 - Math.sin(t * Math.PI) * 90}px)`;
    const frames = [0, .25, .5, .75, 1].map((t) => ({ transform: `${path(t)} scale(${1 + Math.sin(t * Math.PI) * .35 - t * .45}) rotate(${(t - .5) * -24}deg)`, opacity: t > .93 ? 0.2 : 1, offset: t }));
    const a = el.animate(frames, { duration: W, easing: "cubic-bezier(.5,0,.25,1)", fill: "forwards" });
    el.querySelectorAll("[data-trail]").forEach((d, i) => d.animate(frames.map((fr) => ({ ...fr, opacity: fr.offset > .93 ? 0 : .75 - i * .08 })), { duration: W + (i + 1) * 70, easing: "cubic-bezier(.5,0,.25,1)", fill: "forwards", delay: 0 }));
    a.onfinish = () => { f.target.classList.add("pep-navpulse"); setTimeout(() => f.target.classList.remove("pep-navpulse"), 2600); onDone(); };
    return () => a.cancel();
  }, []);
  return (
    <div aria-hidden="true" style={{ position: "fixed", left: 0, top: 0, zIndex: 80, pointerEvents: "none" }}>
      {[0, 1, 2, 3, 4].map((i) => <span key={i} data-trail style={{ position: "fixed", left: 0, top: 0, width: 10 - i, height: 10 - i, marginLeft: 15 + i * 0, marginTop: 15, borderRadius: 9999, background: i % 2 ? "#E9C46A" : "#7fd1ae", opacity: 0 }} />)}
      <div ref={ref} style={{ position: "fixed", left: 0, top: 0, width: 40, height: 40 }}><Pep size={40} mood="happy" /></div>
    </div>
  );
}

const monthWord = (ym) => new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });

/* Pep's mood for an answer, from what it says. */
function moodFor(m) {
  const t = String(m?.text || "");
  if (/^(nothing|no one|no quotes|no orders|nobody)\b|nothing is (late|waiting|in transit|flagged)|no .{0,30}(need|pending)/i.test(t)) return "party";
  if (/late|overdue|flagged|past the expected|missing|⚠/i.test(t)) return "worried";
  if (/\$|revenue|paid|sales|payment/i.test(t)) return "money";
  return "happy";
}
const NAV_LABEL = { orderreports: "Orders", ordersoverview: "Orders", journal: "Journal", home: "Home", search: "Search", plan: "Treatment Plan", customblend: "Custom Blend", history: "Patient History", insights: "Insights", frontdesk: "Front Desk", orders: "Orders", ordering: "Orders", peptideops: "Orders", import: "Catalog", export: "Export", admin: "Admin", membership: "Home" };
const CHIPS = {
  default: ["Who still owes payment?", "What should I order?", "What is late?", "Revenue this month", "Flagged peptide orders", "Peptide ops workload"],
  orders: ["What is late?", "What should I order?", "Who is waiting for instructions?", "Flagged peptide orders", "Peptide ops workload"],
  ordering: ["What is late?", "What should I order?", "What is in transit?", "Who is waiting for instructions?"],
  peptideops: ["Flagged peptide orders", "Peptide ops workload", "What should I order?"],
  insights: ["Revenue this month", "Who still owes payment?", "What should I order?"],
  home: ["Who still owes payment?", "Revenue this month", "What is late?", "What should I order?"],
  frontdesk: ["Who still owes payment?", "Revenue this month"],
};

export default function AssistantChat({ orders, config, patientIds, onGo, onOpenPatient, onOpenPeptide, authFetch, activeTab, journal }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [log, setLog] = useState([{ from: "bot", text: "Hi! Ask me about payments, supplier orders, quotes, Peptide Ops orders (flagged, workload, completion rate) or a patient — or how to do something in the app." }]);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [log, open]);

  const [thinking, setThinking] = useState(false);
  const [mood, setMood] = useState("idle");
  const [tip, setTip] = useState(false);
  const [flying, setFlying] = useState(false);
  const [sleepy, setSleepy] = useState(false);
  const [flight, setFlight] = useState(null);
  const headRef = useRef(null);
  const launchRef = useRef(null);
  const look = useLook(launchRef);
  const greeted = useRef(false);
  useEffect(() => { // Pep says hello once, a moment after the page loads
    if (greeted.current) return; greeted.current = true;
    const a = setTimeout(() => setTip(true), 2200), b = setTimeout(() => setTip(false), 8200);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  useEffect(() => { if (open) setTip(false); }, [open]);
  useEffect(() => { // Escape closes the chat
    if (!open) return; const k = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [open]);
  useEffect(() => { // Pep dozes off after a minute of nothing, and wakes up when anything moves
    let last = Date.now();
    const wake = () => { last = Date.now(); setSleepy(false); };
    const ev = ["mousemove", "keydown", "pointerdown", "scroll", "touchstart"];
    ev.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    const iv = setInterval(() => { if (Date.now() - last > 60000) setSleepy(true); }, 5000);
    return () => { ev.forEach((e) => window.removeEventListener(e, wake)); clearInterval(iv); };
  }, []);
  const lastBot = log.length;
  useEffect(() => { if (log[log.length - 1]?.from === "bot" && log.length > 1) { const m = moodFor(log[log.length - 1]); setMood(m); const t = setTimeout(() => setMood("idle"), m === "party" ? 2600 : 1800); return () => clearTimeout(t); } }, [lastBot]);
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
  const busyMood = thinking ? "thinking" : (sleepy && !open && mood === "idle") ? "sleepy" : mood;

  // Sales come from the Journal, like Home and Insights. Use what the app already loaded, or read it once.
  const journalCache = useRef(null);
  async function journalTxns() {
    if (journal && Array.isArray(journal.transactions) && journal.transactions.length) return journal.transactions;
    if (!authFetch) return null;
    if (!journalCache.current || Date.now() - journalCache.current.at > 60000) journalCache.current = { at: Date.now(), data: await authFetch("/journal") };
    const t = journalCache.current.data && journalCache.current.data.transactions;
    return Array.isArray(t) ? t : null;
  }
  const tz = config?.settings?.timezone;
  const todayISO = () => new Date().toLocaleDateString("en-CA", tz ? { timeZone: tz } : undefined);
  const doctors = doctorNames(orders);

  /** Turns an understood question (from Pep's own rules or from the AI) into an answer with a card and a link. */
  async function runIntent(it, text, al) {
    const canned = { pay: "who still owes payment", toOrder: "what should I order", transit: "what is in transit", late: "what is late", instr: "who is waiting for instructions", quotes: "quotes to follow up" };
    switch (it.intent) {
      case "sales": {
        const tx = await journalTxns();
        if (!tx) return answer("revenue this month", { orders, config, patientIds });
        return salesAnswer(tx, it.periodObj || periodFromSpec(it, todayISO()));
      }
      case "doctor": return doctorAnswer(orders, it.doctor || null, it.stage || null);
      case "stage": return answer(canned[it.stage] || "what should I order", { orders, config, patientIds });
      case "patient": { const real = al ? al.show(it.patient || "") : it.patient; return answer(String(real || text), { orders, config, patientIds }); }
      case "top_peptides": return answer("top peptides", { orders, config, patientIds });
      case "payment_methods": return answer("payment method", { orders, config, patientIds });
      case "peptide_ops": return askOps(it.ops === "workload" ? "peptide ops workload" : it.ops === "completion" ? "peptide ops completion rate" : "flagged peptide orders");
      default: return { text: (al ? al.show(it.reply || "") : it.reply) || "I'm not sure about that one. Try asking about sales for a month, a doctor, payments, what to order, or how to do something in the app.", go: it.tab, ai: true };
    }
  }

  async function send(t) {
    const text = (t ?? input).trim();
    if (!text || thinking) return;
    setInput(""); setFlying(true); setTimeout(() => setFlying(false), 600);
    const reply = (r) => setLog((l) => [...l, { from: "bot", ...r }]);
    // Questions about the Peptide Ops orders (flagged, workload, completion rate...) are answered from that sheet.
    if (isOpsQuestion(text)) {
      setLog((l) => [...l, { from: "me", text }]); setThinking(true);
      try { reply(await askOps(text)); }
      catch (e) { reply({ text: `I couldn't read the Peptide Ops orders: ${e.message}` }); }
      setThinking(false);
      return;
    }
    // Sales for any period and anything about a doctor: Pep works these out himself (instant, free, private).
    const mine = localIntent(text, { todayISO: todayISO(), doctors, clinicName: config?.settings?.clinicName || config?.settings?.clinic_name });
    if (mine) {
      setLog((l) => [...l, { from: "me", text }]); setThinking(true);
      try { reply(await runIntent(mine.intent === "sales" ? { ...mine, periodObj: mine.period } : mine, text)); }
      catch (e) { reply({ text: `I couldn't work that out just now: ${e.message}` }); }
      setThinking(false);
      return;
    }
    // Quick rule-based answers (with their "Open it" buttons) are instant and free; the AI handles everything else.
    const rule = answer(text, { orders, config, patientIds });
    // "How do I… / where do I…" questions are about using the app: let the AI read them properly instead of matching a keyword.
    const howTo = /\b(how (do|can|should|would) (i|we|you)|how to|where (do|can|should|would) (i|we)|where('s| is| are) the|what('s| is) the (best |right )?way|is there a way|help me)\b/i.test(text);
    const isFallback = /^I can answer things like/.test(rule.text) || (howTo && aiOn);
    if (!aiOn || !isFallback) {
      setLog((l) => [...l, { from: "me", text }, { from: "bot", ...rule }]);
      return;
    }
    setLog((l) => [...l, { from: "me", text }]);
    setThinking(true);
    try {
      // Only the question goes to the AI (patient names swapped for "Patient 1" ...), never the practice's data.
      const al = makeAliaser([...(patientIds || []), ...orders.map((o) => o.patient)]);
      const history = log.filter((m) => m.text).slice(-6).map((m) => ({ from: m.from, text: al.hide(m.from === "me" ? m.text : String(m.text).split("\n")[0]) }));
      const data = await authFetch("/assistant", { method: "POST", body: JSON.stringify({ question: al.hide(text), history, doctors, today: todayISO() }) });
      if (data && data.intent) reply(await runIntent(data.intent, text, al));
      else reply({ ...rule, text: `${data && data.reply ? data.reply + "\n\n" : ""}${rule.text}` });
    } catch (e) {
      reply({ ...rule, text: `${rule.text}\n\n(The AI helper couldn't be reached: ${e.message})` });
    }
    setThinking(false);
  }
  // "Open it": go to the page, and let Pep fly to its tab so the eye lands in the right place.
  function openWithFlight(go, run) {
    const rm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const label = NAV_LABEL[go];
    const target = label && [...document.querySelectorAll(".gp-navbtn")].find((b) => new RegExp("^\\s*" + label, "i").test(b.innerText || ""));
    const from = headRef.current && headRef.current.getBoundingClientRect();
    run();
    if (rm || !target || !from || !from.width) return;
    const to = target.getBoundingClientRect();
    if (!to.width) return;
    setFlight({ x0: from.left + from.width / 2, y0: from.top + from.height / 2, x1: to.left + to.width / 2, y1: to.top + to.height / 2, target });
  }
  const quick = (CHIPS[activeTab] || CHIPS.default);

  const goBtn = "pep-go text-xs font-semibold mt-2 px-3 py-1.5 rounded-full inline-flex items-center gap-1.5";
  const goStyle = { color: C.forest, border: `1px solid ${C.line}`, background: C.card };
  const Avatar = () => <div className="shrink-0" style={{ width: 30, height: 30, marginTop: 2 }}><Pep size={30} /></div>;

  return (
    <div className="print-hide" style={{ position: "fixed", right: 16, bottom: 16, zIndex: 50 }}>
      <style>{PEP_CSS}</style>
      {open && (
        <div role="dialog" aria-label="Practice assistant" className="pep-panel flex flex-col mb-3 overflow-hidden"
          style={{ width: 392, maxWidth: "calc(100vw - 28px)", height: "min(560px, 74vh)", maxHeight: "calc(100vh - 120px)", background: `linear-gradient(180deg, ${C.card} 0%, ${C.paper} 100%)`, border: `1px solid ${C.line}`, borderRadius: 22, boxShadow: "0 24px 60px rgba(21,57,47,.28), 0 4px 14px rgba(0,0,0,.08)" }}>
          <div className="pep-head flex items-center gap-3 px-4 py-3" style={{ color: "white" }}>
            <div ref={headRef} style={{ position: "relative", width: 44, height: 44, background: "linear-gradient(160deg,#ffffff,#dff0e8)", boxShadow: "0 2px 8px rgba(0,0,0,.25)", borderRadius: 9999, display: "grid", placeItems: "center" }}><Pep size={38} mood={busyMood} look={look} />{mood === "party" && <Confetti key={lastBot} />}</div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold leading-tight">Practice assistant</div>
              <div className="text-xs opacity-80 leading-tight mt-0.5">{thinking ? "Pep is on it…" : "Hi, I'm Pep. Ask me anything."}</div>
            </div>
            <button onClick={() => setOpen(false)} aria-label="Close" className="pep-close p-2 rounded-full"><X size={16} /></button>
          </div>
          <div className="flex-1 overflow-y-auto px-3.5 py-3 flex flex-col gap-2.5 pep-scroll" role="log" aria-live="polite">
            {log.map((m, i) => {
              const showAv = m.from !== "me" && log[i - 1]?.from !== "bot";
              return (
                <div key={i} className={`pep-msg flex gap-2 ${m.from === "me" ? "self-end flex-row-reverse" : "self-start"}`} style={{ maxWidth: "90%", animationDelay: i === 0 ? "120ms" : "0ms" }}>
                  {m.from !== "me" && (showAv ? <Avatar /> : <div style={{ width: 30 }} className="shrink-0" />)}
                  <div className="min-w-0">
                    <div className="text-sm px-3.5 py-2.5 whitespace-pre-line" style={m.from === "me"
                      ? { background: `linear-gradient(135deg, ${C.forest}, #1f5444)`, color: "white", borderRadius: "18px 18px 4px 18px", boxShadow: "0 3px 8px rgba(21,57,47,.22)" }
                      : { background: C.card, color: C.ink, border: `1px solid ${C.line}`, borderRadius: "18px 18px 18px 4px", boxShadow: "0 2px 6px rgba(0,0,0,.04)" }}>{m.text}</div>
                    {m.card && <AnswerCard card={m.card} />}
                    {(m.go || m.link) && <button className={goBtn} style={goStyle} onClick={() => openWithFlight(m.status ? "peptideops" : (m.link ? m.link.tab : m.go), () => { if (m.link) { setPepLink(m.link); onGo(m.link.tab); } else if (m.status && onOpenPeptide) onOpenPeptide(m.status); else onGo(m.go); setOpen(false); })}>{m.link && m.link.ym ? `Open ${monthWord(m.link.ym)}` : m.link && m.link.doctor ? `Open ${m.link.doctor}` : "Open it"} <ArrowRight size={13} className="pep-arrow" /></button>}
                    {m.open && <button className={goBtn} style={goStyle} onClick={() => { onOpenPatient(m.open.patient); setOpen(false); }}>Open {m.open.patient} <ArrowRight size={13} className="pep-arrow" /></button>}
                  </div>
                </div>
              );
            })}
            {thinking && (
              <div className="pep-msg self-start flex gap-2" role="status"><Avatar />
                <div className="px-4 py-3 flex items-center gap-1.5" style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: "18px 18px 18px 4px" }}>
                  <span className="pep-dot" /><span className="pep-dot" /><span className="pep-dot" /><span className="sr-only">Thinking…</span>
                </div>
              </div>
            )}
            <div ref={end} />
          </div>
          <div className="px-3 pt-2 flex gap-1.5 overflow-x-auto pep-scroll" style={{ paddingBottom: 8 }}>
            {quick.map((qk, i) => <button key={qk} onClick={() => send(qk)} className="pep-chip text-xs font-medium px-3 py-1.5 rounded-full whitespace-nowrap shrink-0" style={{ background: C.card, color: C.forest, border: `1px solid ${C.line}`, animationDelay: `${180 + i * 60}ms` }}>{qk}</button>)}
          </div>
          <div className="px-3 pb-3">
            <div className="pep-input flex items-center gap-2 pl-4 pr-1.5 py-1.5" style={{ border: `1px solid ${C.line}`, borderRadius: 9999, background: C.card }}>
              <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} placeholder="Ask something…" className="flex-1 py-1.5 text-sm outline-none bg-transparent" />
              <button onClick={() => send()} aria-label="Send" className={`pep-send ${flying ? "pep-flying" : ""} grid place-items-center rounded-full`} style={{ width: 36, height: 36, background: C.forest, color: "white" }}><Send size={15} /></button>
            </div>
          </div>
        </div>
      )}
      {flight && <Flight f={flight} onDone={() => setFlight(null)} />}
      <div className="flex items-end justify-end gap-2">
        {!open && tip && (
          <div className="pep-tip text-sm font-medium px-3.5 py-2 mb-4" role="status" style={{ background: C.card, color: C.ink, border: `1px solid ${C.line}`, borderRadius: "16px 16px 4px 16px", boxShadow: "0 8px 22px rgba(21,57,47,.18)" }}>
            Hi! Need a hand? <span aria-hidden="true">👋</span>
          </div>
        )}
        <button ref={launchRef} onClick={() => setOpen((o) => !o)} aria-label="Open the assistant" aria-expanded={open}
          className={`pep-launch ${!open && tip ? "pep-ring" : ""} relative`} style={{ width: 66, height: 70, background: "transparent", border: 0, cursor: "pointer", padding: 0 }}>
          <span className="pep-shadow" style={{ position: "absolute", left: 14, right: 14, bottom: 2, height: 9, borderRadius: "50%", background: "rgba(21,57,47,.5)", filter: "blur(3px)" }} />
          <span style={{ position: "absolute", left: 5, top: 0 }}><Pep size={56} mood={open ? "idle" : busyMood} look={look} floating={!open && busyMood === "idle"} /></span>
        </button>
      </div>
    </div>
  );
}
