import React, { useEffect, useMemo, useState } from "react";
import { RefreshCw, Plus, Pencil, History, X, Download, Calculator } from "lucide-react";
import { C, FONT_MONO, money } from "../theme";
import { Card, Kpi, Pill, Empty, PageHeader, Help, Btn, Chips, Pager } from "./ui";
import { prettyPeptide } from "./ordersLogic";
import { ColumnChart } from "./charts";
import { toCsv } from "./journalLogic";

const FLAGGED = ["Missing Dosage", "Missing Payment", "Missing PT Information", "Not Yet Ordered"];
const PLAIN = {
  "Missing Dosage": "Needs the dose",
  "Missing Payment": "Needs payment",
  "Missing PT Information": "Needs patient details",
  "Not Yet Ordered": "Ready to order",
  Completed: "Finished",
};
const tone = (s) => (s === "Completed" ? "green" : FLAGGED.includes(s) ? "amber" : "grey");
const dateOf = (s) => { const m = String(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? new Date(+m[3], +m[1] - 1, +m[2]) : null; };


const PAGE = 20;
const LIST_RANGES = [["all", "All time"], ["today", "Today"], ["yesterday", "Yesterday"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["month", "This month"]];
const SORTS = [["date", "Newest first"], ["name", "Patient A–Z"]];
const nameForSort = (pt) => String(pt || "").replace(/^\d{1,2}-\d{1,2}-\d{2,4}\s*/, "").trim().toLowerCase();
function inListRange(o, range, now = new Date()) {
  if (range === "all") return true;
  const d = dateOf(o.dateInitialized); if (!d) return false;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = Math.round((start - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  if (range === "today") return day === 0;
  if (range === "yesterday") return day === 1;
  if (range === "month") return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  return day >= 0 && day < Number(range);
}
const STATUS_COLOR = { "Missing Dosage": "#A9781F", "Missing Payment": "#B5715C", "Missing PT Information": "#5F7F8F", "Not Yet Ordered": "#D9B45A" };
const OTHER_COLOR = "#BDB5A6";
const RANGES = [["month", "This month"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["all", "All time"]];
/* The payment column is typed by hand ("valor", "Valor Terminal"…), so similar spellings are grouped for reporting only. Nothing is rewritten in the sheet. */
const MODE_RULES = [
  ["Not recorded", (s) => s === "" || s === "-" || s === "n/a" || s === "na" || s === "1"],
  ["Comp'd (no charge)", (s) => s.startsWith("comp")],
  ["RepeatMD / gift card", (s) => /repeat|gift|\bgc\b/.test(s)],
  ["Membership", (s) => /member|tier/.test(s)],
  ["Square", (s) => s.includes("square")],
  ["Stripe / Acuity", (s) => /strip|acuit|acuti/.test(s)],
  ["Valor", (s) => s.includes("valor")],
  ["Invoice", (s) => s.includes("invoice")],
];
const SHORT = { "Not recorded": "Not noted", "RepeatMD / gift card": "Gift card", "Membership": "Member", "Stripe / Acuity": "Acuity", "Comp'd (no charge)": "Comp'd" };
const payMode = (raw) => {
  const s = String(raw || "").toLowerCase().replace(/\s+/g, " ").trim();
  for (const [name, test] of MODE_RULES) if (test(s)) return name;
  return String(raw).trim().replace(/\b\w/g, (c) => c.toUpperCase());
};
const quoteOf = (v) => { const n = Number(String(v == null ? "" : v).replace(/[^0-9.\-]/g, "")); return Number.isFinite(n) ? n : 0; };
const isPaid = (o) => String(o.payment || "").trim() !== "" && String(o.status || "").trim() !== "Missing Payment";

/** Standing columns, one per team member, stacked by what each open order is waiting on. */
function WorkloadColumns({ groups, label }) {
  const W = 400, H = 210, padL = 30, padB = 34, padT = 14;
  const max = Math.max(1, ...groups.map((g) => g.total));
  const slot = (W - padL - 8) / Math.max(groups.length, 1);
  const bw = Math.min(46, slot * 0.6);
  const kinds = [...new Set(groups.flatMap((g) => g.segs.map((s) => s.key)))];
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} style={{ width: "100%", height: "auto", display: "block" }}>
        <line x1={padL} x2={W - 8} y1={H - padB} y2={H - padB} stroke={C.line} />
        {groups.map((g, i) => {
          const cx = padL + slot * i + slot / 2;
          let acc = 0;
          return (
            <g key={g.label}>
              {g.segs.map((s) => {
                const h = (H - padB - padT) * (s.value / max);
                const y = H - padB - acc - h; acc += h;
                return <rect key={s.key} x={cx - bw / 2} y={y} width={bw} height={Math.max(h - 1.5, 0)} rx="3" fill={STATUS_COLOR[s.key] || OTHER_COLOR}><title>{`${g.label} · ${PLAIN[s.key] || s.key}: ${s.value}`}</title></rect>;
              })}
              <text x={cx} y={H - padB - acc - 5} textAnchor="middle" fontSize="11" fontWeight="600" fill={C.ink} style={{ fontFamily: FONT_MONO }}>{g.total}</text>
              <text x={cx} y={H - 14} textAnchor="middle" fontSize="10.5" fill={C.inkSoft}>{g.label.length > 10 ? `${g.label.slice(0, 9)}…` : g.label}</text>
            </g>
          );
        })}
      </svg>
      <div className="flex gap-x-3 gap-y-1 flex-wrap mt-1">
        {kinds.map((k) => (
          <span key={k} className="flex items-center gap-1.5 text-xs" style={{ color: C.inkSoft }}><span style={{ width: 9, height: 9, borderRadius: 2, background: STATUS_COLOR[k] || OTHER_COLOR }} />{PLAIN[k] || k}</span>
        ))}
      </div>
    </div>
  );
}


const todayIn = (tz) => new Date().toLocaleDateString("en-US", { timeZone: tz });
const BLANK = { status: "", dateInitialized: "", owner: "", ptName: "", peptide: "", vials: "", quote: "", payment: "", collectionMethod: "", ordered: "", instructionsSent: "", consentsCollected: "", notes: "" };


/** Vendor cost lookup (from the catalog already loaded in the app) with a typed multiplier. It is cost, not patient price; nothing here saves. */
function CostLookup({ vendors }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [mult, setMult] = useState({});
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? (vendors || []).filter((v) => String(v.name).toLowerCase().includes(needle)).slice(0, 25) : [];
  }, [q, vendors]);
  return (
    <div style={{ gridColumn: "1 / -1" }}>
      <button type="button" className="text-xs inline-flex items-center gap-1.5" style={{ color: C.tealDark }} onClick={() => setOpen((o) => !o)}><Calculator size={12} />{open ? "Hide vendor cost lookup" : "Look up vendor cost"}</button>
      {open && (
        <div className="rounded-lg p-3 mt-2" style={{ background: C.paper, border: `1px solid ${C.line}` }}>
          <div className="text-xs mb-2" style={{ color: C.inkSoft }}>Wholesale cost from the catalog sheet. Type a multiplier to see a suggested price, then enter your final price in the order yourself. Nothing here saves.</div>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a peptide, e.g. BPC-157" className="px-2 py-1.5 rounded-md text-sm w-full mb-2" style={{ border: `1px solid ${C.line}`, background: C.card }} />
          {q.trim() && rows.length === 0 && <div className="text-xs" style={{ color: C.inkSoft }}>No match in the catalog.</div>}
          {rows.map((v, i) => {
            const k = `${v.name}|${v.format}|${v.strengthMg}|${v.vendor}|${i}`;
            const m = parseFloat(mult[k]);
            const cost = Number(v.wholesalePrice);
            return (
              <div key={k} className="grid items-center gap-2 py-1.5 text-sm" style={{ gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr) 90px minmax(0,1fr)", borderTop: `1px solid ${C.line}` }}>
                <span className="truncate">{v.name} <span className="text-xs" style={{ color: C.inkSoft }}>{[v.format, v.strengthMg ? `${v.strengthMg}mg` : "", v.vendor].filter(Boolean).join(" · ")}</span></span>
                <span style={{ fontFamily: FONT_MONO }}>{Number.isFinite(cost) ? money(cost) : "—"}</span>
                <input inputMode="decimal" placeholder="× e.g. 1.5" value={mult[k] || ""} onChange={(e) => setMult((x) => ({ ...x, [k]: e.target.value }))} className="px-2 py-1 rounded-md text-xs" style={{ border: `1px solid ${C.line}`, background: C.card }} />
                <span className="text-right" style={{ fontFamily: FONT_MONO, fontWeight: 600 }}>{Number.isFinite(m) && Number.isFinite(cost) ? money(cost * m) : "—"}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Admin-only tools: manage the team list that appears when you pick an order's owner, and send the Peptide Ops reminder emails now. */
function TeamTools({ data, authFetch, toast, onChanged }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState(null);
  const team = data.team || [];
  async function change(action, n) {
    setBusy(true);
    try { await authFetch("/peptideops", { method: "POST", body: JSON.stringify({ action, name: n }) }); setName(""); toast && toast(action === "addTeam" ? `${n} added to the team list.` : `${n} removed from the team list.`); onChanged(); }
    catch (e) { toast && toast(e.message); }
    setBusy(false);
  }
  async function remind(preview) {
    setBusy(true); setResult(null);
    try { const r = await authFetch("/peptideops", { method: "POST", body: JSON.stringify({ action: preview ? "previewReminders" : "sendReminders" }) }); setResult({ ok: true, r }); }
    catch (e) { setResult({ ok: false, message: e.message }); }
    setBusy(false); setConfirm(false);
  }
  return (
    <Card eyebrow="Admins" title="Team and reminders">
      <Help>The team list is what you can pick as the owner of an order. It is saved on the Settings tab. Reminder emails are sent from here: each person gets one email listing the open orders assigned to them, on weekday mornings once automatic reminders are switched on in Settings. Who is emailed, which statuses count and the send time all come from the Settings tab.</Help>
      <div className="flex flex-wrap gap-2 mb-3" data-testid="team-list">
        {team.length === 0 && <span className="text-xs" style={{ color: C.inkSoft }}>No one added here yet. Names already used on orders still appear in the list.</span>}
        {team.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs" style={{ background: C.tealSoft, border: `1px solid ${C.line}` }}>
            {t}
            <button type="button" disabled={busy} onClick={() => change("removeTeam", t)} aria-label={`Remove ${t}`} style={{ lineHeight: 0, opacity: 0.6 }}><X size={12} /></button>
          </span>
        ))}
      </div>
      <form className="flex gap-2 mb-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) change("addTeam", name.trim()); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Add a team member's name" aria-label="New team member name" className="px-2 py-1.5 rounded-md text-sm flex-1" style={{ border: `1px solid ${C.line}`, background: C.card }} />
        <Btn type="submit" disabled={busy || !name.trim()}><Plus size={12} className="inline -mt-0.5 mr-1" />Add</Btn>
      </form>
      {data.canRemind && (
        <div className="pt-3" style={{ borderTop: `1px solid ${C.line}` }}>
          {!confirm ? (
            <div className="flex flex-wrap gap-2">
              <Btn kind="ghost" disabled={busy} onClick={() => remind(true)}>{busy ? "Checking…" : "Preview who gets emailed"}</Btn>
              <Btn kind="ghost" onClick={() => { setConfirm(true); setResult(null); }}>Send reminders now</Btn>
              <span className="text-xs self-center" style={{ color: C.inkSoft }}>{data.remindersOn ? "Automatic daily reminders are on." : "Automatic daily reminders are off (turn them on in Settings)."}</span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>This emails today's open-order reminders to the team right now. Send them?</span>
              <Btn disabled={busy} onClick={() => remind(false)}>{busy ? "Sending…" : "Yes, send"}</Btn>
              <Btn kind="ghost" disabled={busy} onClick={() => setConfirm(false)}>Cancel</Btn>
            </div>
          )}
          {result && result.ok && <div className="text-sm mt-2" style={{ color: C.success }} data-testid="remind-result">{result.r.message || (result.r.count ? `Reminders sent to ${result.r.count} team member${result.r.count === 1 ? "" : "s"}.` : "Nothing is flagged right now, so nobody needed a reminder.")}</div>}
          {result && !result.ok && <div className="text-sm mt-2" style={{ color: C.clay }} data-testid="remind-result">{result.message}</div>}
        </div>
      )}
    </Card>
  );
}

/** Add or edit one order. Everything saves straight to the Peptide Ops sheet; admins can also delete. */
function OrderForm({ order, data, tz, ownerOptions, vendors, authFetch, onClose, onSaved, toast }) {
  const isNew = !order;
  const [f, setF] = useState(order ? { ...BLANK, ...order } : { ...BLANK, dateInitialized: todayIn(tz), status: (data.statuses || [])[0] || "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [hist, setHist] = useState(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const yesNo = data.yesNo || [];
  const input = { border: `1px solid ${C.line}`, background: C.card, color: C.ink };
  const text = (k, label, extra = {}) => (
    <label className="flex flex-col gap-1 text-xs" style={{ color: C.inkSoft, gridColumn: extra.span ? `span ${extra.span}` : undefined }}>
      <span className="font-medium">{label}</span>
      <input className="px-2 py-1.5 rounded-md text-sm" style={input} value={f[k]} onChange={(e) => set(k, e.target.value)} placeholder={extra.placeholder} inputMode={extra.inputMode} />
      {extra.hint && <span style={{ fontSize: 11 }}>{extra.hint}</span>}
    </label>
  );
  const pick = (k, label, options) => (
    <label className="flex flex-col gap-1 text-xs" style={{ color: C.inkSoft }}>
      <span className="font-medium">{label}</span>
      <select className="px-2 py-1.5 rounded-md text-sm" style={input} value={f[k]} onChange={(e) => set(k, e.target.value)}>
        <option value="">—</option>
        {[...new Set([...options.map((o) => (Array.isArray(o) ? o[0] : o)), f[k]].filter(Boolean))].map((v) => { const o = options.find((x) => (Array.isArray(x) ? x[0] : x) === v); return <option key={v} value={v}>{(Array.isArray(o) && o[1]) || PLAIN[v] || v}</option>; })}
      </select>
    </label>
  );
  async function save() {
    setErr("");
    if (!f.ptName.trim() && !f.peptide.trim()) return setErr("Enter at least the patient name or the peptide.");
    setBusy(true);
    try {
      if (isNew) await authFetch("/peptideops", { method: "POST", body: JSON.stringify({ fields: f }) });
      else {
        const changed = {}; Object.keys(BLANK).forEach((k) => { if (String(f[k] ?? "") !== String(order[k] ?? "")) changed[k] = f[k]; });
        if (!Object.keys(changed).length) { onClose(); return; }
        await authFetch("/peptideops", { method: "PATCH", body: JSON.stringify({ id: order.id, fields: changed }) });
      }
      toast(isNew ? "Order added to the Peptide Ops sheet" : "Order saved");
      onSaved();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  async function del() {
    setBusy(true);
    try { await authFetch("/peptideops", { method: "DELETE", body: JSON.stringify({ id: order.id }) }); toast("Order deleted"); onSaved(); }
    catch (e) { setErr(e.message); setBusy(false); }
  }
  async function showHistory() {
    if (hist) return setHist(null);
    try { setHist((await authFetch(`/peptideops?history=${order.id}`)).history || []); } catch (e) { setErr(e.message); }
  }
  return (
    <Card eyebrow="Peptide Ops" title={isNew ? "Add an order" : "Edit this order"} right={<button type="button" onClick={onClose} aria-label="Close" style={{ color: C.inkSoft }}><X size={16} /></button>}>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
        {pick("status", "Status", data.statuses || [])}
        {text("dateInitialized", "Date started")}
        <label className="flex flex-col gap-1 text-xs" style={{ color: C.inkSoft }}>
          <span className="font-medium">Team member</span>
          <input className="px-2 py-1.5 rounded-md text-sm" style={input} value={f.owner} onChange={(e) => set("owner", e.target.value)} list="po-owners" placeholder="Pick or type a name" />
          <datalist id="po-owners">{ownerOptions.map((o) => <option key={o[0]} value={o[0]}>{o[1]}</option>)}</datalist>
        </label>
        {text("ptName", "Patient", { span: 2, placeholder: "e.g. 01-15-1980 Jane Doe", hint: "Date of birth first, then the name, the way the sheet keeps it." })}
        {text("peptide", "Peptide", { span: 2, placeholder: "Name \\ form \\ strength" })}
        {text("vials", "Vials", { inputMode: "numeric" })}
        {text("quote", "Quote ($)", { inputMode: "decimal" })}
        {text("payment", "Payment")}
        {text("collectionMethod", "How they paid")}
        {pick("ordered", "Ordered from supplier", yesNo)}
        {pick("instructionsSent", "Instructions sent", yesNo)}
        {pick("consentsCollected", "Consents collected", yesNo)}
        <CostLookup vendors={vendors} />
        {text("notes", "Notes", { span: 3 })}
      </div>
      {err && <div className="text-sm mt-3" style={{ color: C.clay }}>{err}</div>}
      <div className="flex items-center gap-2 flex-wrap mt-4">
        <Btn onClick={save} disabled={busy}>{busy ? "Saving…" : isNew ? "Add order" : "Save changes"}</Btn>
        <Btn kind="ghost" onClick={onClose}>Cancel</Btn>
        {!isNew && <Btn kind="ghost" onClick={showHistory}><History size={12} className="inline -mt-0.5 mr-1" />{hist ? "Hide history" : "Change history"}</Btn>}
        {!isNew && data.isAdmin && (confirmDel
          ? <span className="text-xs flex items-center gap-2" style={{ color: C.clay }}>Delete this order for good? <Btn kind="ghost" onClick={del} disabled={busy}>Yes, delete</Btn><Btn kind="ghost" onClick={() => setConfirmDel(false)}>Keep</Btn></span>
          : <Btn kind="ghost" onClick={() => setConfirmDel(true)}>Delete</Btn>)}
      </div>
      {hist && (
        <div className="mt-4 text-xs" style={{ color: C.inkSoft }}>
          {hist.length === 0 ? "No changes recorded yet." : hist.map((h, i) => (
            <div key={i} className="py-1.5" style={{ borderTop: i ? `1px solid ${C.line}` : "none" }}>
              <b style={{ color: C.ink }}>{h.user}</b> · {h.at.slice(0, 16).replace("T", " ")} · {h.action}{h.field ? ` · ${h.field}: “${h.oldValue}” → “${h.newValue}”` : ""}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/** The orders kept in the Peptide Ops sheet: look, add, edit and (admins) delete. Reads the sheet fresh every time this page opens. */
export default function PeptideOps({ authFetch, tz, toast = () => {}, vendors = [], mode = "list", initialStatus = "all", onOpenList }) {
  // One sheet, two screens inside Orders: "overview" = who has what and the money; "list" = every order with search, add and edit.
  const overview = mode === "overview";
  const [form, setForm] = useState(null); // null | { order: row | null }
  const [state, setState] = useState({ loading: true, data: null, error: "" });
  const [status, setStatus] = useState(initialStatus || "all");
  const [owner, setOwner] = useState("all");
  const [q, setQ] = useState("");
  const [listRange, setListRange] = useState("all");
  const [sortBy, setSortBy] = useState("date");
  const [payView, setPayView] = useState("mode");
  const [page, setPage] = useState(0);
  const [range, setRange] = useState("90");
  const [paidOnly, setPaidOnly] = useState(false);
  const load = () => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    authFetch("/peptideops").then((data) => setState({ loading: false, data, error: "" })).catch((e) => setState({ loading: false, data: null, error: e.message }));
  };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  const data = state.data;
  const names = (data && data.ownerNames) || {};
  const ownerName = (o) => names[String(o || "").trim().toUpperCase()] || String(o || "").trim() || "Unassigned";
  const orders = useMemo(() => (data && data.orders ? [...data.orders].reverse() : []), [data]);
  const ownerOptions = useMemo(() => {
    const codes = new Set([...Object.keys(names), ...((data && data.team) || []), ...orders.map((o) => String(o.owner || "").trim()).filter(Boolean)]);
    return [...codes].map((c) => [c, names[c.toUpperCase()] || c]);
  }, [orders, names, data]);

  const stats = useMemo(() => {
    const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 7);
    return {
      flagged: orders.filter((o) => FLAGGED.includes(o.status)).length,
      week: orders.filter((o) => { const d = dateOf(o.dateInitialized); return d && d >= weekAgo; }).length,
      done: orders.filter((o) => o.status === "Completed").length,
    };
  }, [orders]);

  const workload = useMemo(() => {
    const by = {};
    orders.forEach((o) => {
      if (o.status === "Completed") return;
      const who = ownerName(o.owner); const st = o.status || "(no status)";
      by[who] = by[who] || {}; by[who][st] = (by[who][st] || 0) + 1;
    });
    return Object.entries(by).map(([label, m]) => ({ label, total: Object.values(m).reduce((a, b) => a + b, 0), segs: Object.entries(m).map(([key, value]) => ({ key, value })).sort((a, b) => b.value - a.value) })).sort((a, b) => b.total - a.total);
  }, [orders]); // eslint-disable-line react-hooks/exhaustive-deps
  const flagCounts = useMemo(() => FLAGGED.map((s) => [s, orders.filter((o) => o.status === s).length]).filter(([, n]) => n > 0), [orders]);
  const pay = useMemo(() => {
    const now = new Date(); const from = range === "all" ? null : range === "month" ? new Date(now.getFullYear(), now.getMonth(), 1) : new Date(now.getTime() - Number(range) * 86400000);
    const by = {}; let total = 0, n = 0;
    orders.forEach((o) => {
      const d = dateOf(o.dateInitialized);
      if (from && !(d && d >= from)) return;
      if (paidOnly && !isPaid(o)) return;
      const mode = payMode(o.collectionMethod); const amt = quoteOf(o.quote);
      by[mode] = by[mode] || { mode, orders: 0, amount: 0 }; by[mode].orders += 1; by[mode].amount += amt; total += amt; n += 1;
    });
    const rows = Object.values(by).sort((a, b) => b.amount - a.amount || b.orders - a.orders);
    const byMonth = {};
    orders.forEach((o) => { const d = dateOf(o.dateInitialized); if (!d || (paidOnly && !isPaid(o))) return; const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; byMonth[k] = (byMonth[k] || 0) + quoteOf(o.quote); });
    const months = Object.entries(byMonth).sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-6).map(([k, amount]) => ({ k, amount, label: new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, 1).toLocaleDateString("en-US", { month: "short", year: "2-digit" }) }));
    return { months, rows, total, n, top: rows.find((r) => r.mode !== "Not recorded"), missing: by["Not recorded"] ? by["Not recorded"].orders : 0 };
  }, [orders, range, paidOnly]);
  const statuses = useMemo(() => [...new Set(orders.map((o) => o.status).filter(Boolean))], [orders]);
  const owners = useMemo(() => [...new Set(orders.map((o) => ownerName(o.owner)))].sort(), [orders]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = orders.filter((o) => (status === "all" || o.status === status) && (owner === "all" || ownerName(o.owner) === owner) && inListRange(o, listRange)
      && (!needle || `${o.ptName} ${o.peptide} ${o.notes} ${ownerName(o.owner)} ${o.status}`.toLowerCase().includes(needle)));
    return sortBy === "name" ? [...list].sort((a, b) => nameForSort(a.ptName).localeCompare(nameForSort(b.ptName))) : list;
  }, [orders, status, owner, q, listRange, sortBy]); // eslint-disable-line react-hooks/exhaustive-deps
  function exportOrders() {
    const csv = toCsv(["Status", "Date started", "Team member", "Patient", "Peptide", "Vials", "Quote", "Payment", "How paid", "Ordered", "Instructions sent", "Consents collected", "Notes"],
      shown.map((o) => [o.status, o.dateInitialized, ownerName(o.owner), o.ptName, o.peptide, o.vials, o.quote, o.payment, o.collectionMethod, o.ordered, o.instructionsSent, o.consentsCollected, o.notes]));
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `peptide-ops-orders-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  } // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-col gap-4 tgp-tab-content" style={{ paddingBottom: 72 }}>
      <PageHeader eyebrow="Orders" title={overview ? "Orders overview" : "Peptide orders"} help={overview ? "Who is working on what, what is stuck, and where the money comes from, from the Peptide Ops sheet." : "The orders kept in the Peptide Ops sheet. Add or edit one here and it saves straight to that sheet, so the Peptide Ops reminders keep working. The page reads the sheet fresh every time you open it."}
        right={<div className="flex gap-2 flex-wrap">{data && data.configured && !data.error && <Btn onClick={() => setForm({ order: null })}><Plus size={12} className="inline -mt-0.5 mr-1" />Add order</Btn>}<Btn kind="ghost" onClick={load} title="Read the sheet again"><span className="inline-flex items-center gap-1 whitespace-nowrap"><RefreshCw size={12} /> {state.loading ? "Reading…" : "Refresh"}</span></Btn></div>} />
      {form && data && <OrderForm key={form.order ? form.order.id : "new"} order={form.order} data={data} tz={tz} ownerOptions={ownerOptions} vendors={vendors} authFetch={authFetch} toast={toast} onClose={() => setForm(null)} onSaved={() => { setForm(null); load(); }} />}

      {data && data.since && (
        <div className="text-xs px-3 py-2 rounded-md" style={{ background: C.tealSoft, border: `1px solid ${C.line}`, color: C.inkSoft }} data-testid="orders-since-note">
          Showing orders started on or after <b>{new Date(`${data.since}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</b>.{data.hiddenOld ? ` ${data.hiddenOld} older order${data.hiddenOld === 1 ? " is" : "s are"} treated as done and left out here and in the reminders.` : ""} An admin can change the date in Settings (peptide_ops_orders_since).
        </div>
      )}
      {state.error && <Card><div className="text-sm" style={{ color: C.clay }}>{state.error}</div></Card>}
      {data && data.configured === false && <Card><div className="text-sm" style={{ color: C.inkSoft }}>This page is not set up yet. An admin needs to fill in the <b>peptide_ops_sheet_id</b> and <b>peptide_ops_tab</b> rows on the Settings tab.</div></Card>}
      {data && data.error && <Card><div className="text-sm" style={{ color: C.clay }}>{data.error}</div></Card>}
      {state.loading && !data && <Empty>Reading the Peptide Ops sheet…</Empty>}

      {data && data.configured && !data.error && (
        <>
          {overview && (<>
          <div className="gp-grid-4">
            <Kpi label="Orders that need attention" value={stats.flagged} hint="missing details, payment, or not yet ordered · click to open them" tone={stats.flagged ? "warn" : "good"} onClick={flagCounts.length ? () => { if (onOpenList) onOpenList(flagCounts[0][0]); else { setStatus(flagCounts[0][0]); setPage(0); } } : undefined} />
            <Kpi label="Started this week" value={stats.week} hint="in the last 7 days" />
            <Kpi label="Finished" value={orders.length ? `${Math.round((stats.done / orders.length) * 100)}%` : "—"} hint={`${stats.done} of ${orders.length} orders`} tone="good" />
          </div>
          <div className="gp-grid-2">
            <Card eyebrow="Open orders" title="Who has what">
              <Help>Orders still open for each team member, split by what they are waiting on.</Help>
              {workload.length === 0 ? <Empty>Nothing open. All caught up.</Empty> : <WorkloadColumns groups={workload} label="Open orders by team member" />}
              {flagCounts.length > 0 && (
                <div className="flex gap-1.5 flex-wrap mt-3">
                  {flagCounts.map(([s, n]) => <button key={s} type="button" onClick={() => { if (onOpenList) onOpenList(s); else { setStatus(s); setPage(0); } }} className="px-2.5 py-1 rounded-full text-xs font-medium" style={{ background: C.amberSoft, color: C.ink }}>{n} {PLAIN[s].toLowerCase()}</button>)}
                </div>
              )}
            </Card>
            <Card eyebrow="Payments" title="Where the money comes from">
              <div className="flex items-center gap-3 flex-wrap mb-2">
                <Chips label="Show" value={payView} onChange={setPayView} options={[["mode", "By payment type"], ["month", "By month"], ["table", "Table"]]} />
                {payView !== "month" && <Chips label="Date range" value={range} onChange={setRange} options={RANGES} />}
                <label className="flex items-center gap-1.5 text-xs" style={{ color: C.inkSoft }}><input type="checkbox" checked={paidOnly} onChange={(e) => setPaidOnly(e.target.checked)} /> Paid only</label>
              </div>
              {payView === "table" ? (pay.rows.length === 0 ? <Empty>No orders in this range.</Empty> : (
                <div className="overflow-x-auto" data-testid="pay-table">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs" style={{ color: C.inkSoft }}><th className="py-1.5 pr-3 font-medium">Payment type</th><th className="py-1.5 pr-3 font-medium text-right">Orders</th><th className="py-1.5 pr-3 font-medium text-right">Quoted total</th><th className="py-1.5 pr-3 font-medium text-right">% of total</th><th className="py-1.5 font-medium text-right">Average per order</th></tr></thead>
                    <tbody>
                      {pay.rows.map((r) => (
                        <tr key={r.mode} style={{ borderTop: `1px solid ${C.line}` }}><td className="py-1.5 pr-3 font-medium">{r.mode}</td><td className="py-1.5 pr-3 text-right" style={{ fontFamily: FONT_MONO }}>{r.orders}</td><td className="py-1.5 pr-3 text-right" style={{ fontFamily: FONT_MONO }}>{money(r.amount)}</td><td className="py-1.5 pr-3 text-right" style={{ fontFamily: FONT_MONO }}>{pay.total ? `${Math.round((r.amount / pay.total) * 100)}%` : "—"}</td><td className="py-1.5 text-right" style={{ fontFamily: FONT_MONO }}>{r.orders ? money(r.amount / r.orders) : "—"}</td></tr>
                      ))}
                      <tr style={{ borderTop: `2px solid ${C.line}` }}><td className="py-1.5 pr-3 font-semibold">Total</td><td className="py-1.5 pr-3 text-right font-semibold" style={{ fontFamily: FONT_MONO }}>{pay.n}</td><td className="py-1.5 pr-3 text-right font-semibold" style={{ fontFamily: FONT_MONO }}>{money(pay.total)}</td><td /><td /></tr>
                    </tbody>
                  </table>
                </div>
              )) : payView === "month" ? (pay.months.length === 0 ? <Empty>No dated orders.</Empty> : <ColumnChart cats height={198} strong={C.success} soft="#8DBBA8" items={pay.months.map((m) => ({ label: m.label, detail: m.label, value: m.amount }))} fmt={money} ariaLabel="Quoted amount by month" />) : pay.rows.length === 0 ? <Empty>No orders in this time.</Empty> : (
                <>
                  <ColumnChart cats height={198} strong={C.success} soft="#8DBBA8" items={pay.rows.slice(0, 7).map((r) => ({ label: SHORT[r.mode] || r.mode, detail: `${r.mode} · ${r.orders} ${r.orders === 1 ? "order" : "orders"}`, value: r.amount }))} fmt={money} ariaLabel="Quoted amount by payment mode" />
                  <div className="text-xs mt-2" style={{ color: C.inkSoft }}>{money(pay.total)} quoted across {pay.n} {pay.n === 1 ? "order" : "orders"}{pay.top ? ` · most used: ${pay.top.mode}` : ""}{pay.missing ? ` · ${pay.missing} with no payment method written down` : ""}</div>
                </>
              )}
            </Card>
          </div>
          </>)}
          {!overview && (<>
          <Card eyebrow="All orders" title={`${shown.length} ${shown.length === 1 ? "order" : "orders"}`}>
            <div className="flex gap-2 flex-wrap mb-3">
              <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search patient or peptide…" className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}`, minWidth: 220 }} />
              <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}` }}>
                <option value="all">Every status</option>
                {statuses.map((s) => <option key={s} value={s}>{PLAIN[s] || s}</option>)}
              </select>
              <select value={listRange} onChange={(e) => { setListRange(e.target.value); setPage(0); }} className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}` }} aria-label="Date started">{LIST_RANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}` }} aria-label="Sort">{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              <Btn kind="ghost" onClick={exportOrders} disabled={shown.length === 0}><Download size={12} className="inline -mt-0.5 mr-1" />Export</Btn>
              <select value={owner} onChange={(e) => { setOwner(e.target.value); setPage(0); }} className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}` }}>
                <option value="all">Every team member</option>
                {owners.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <Help>{sortBy === "name" ? "By patient name." : "Newest first."} "Needs…" means something is still missing on that order.</Help>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-left" style={{ color: C.inkSoft }}>
                    <th className="py-2 pr-3 font-medium">Status</th><th className="py-2 pr-3 font-medium">Started</th><th className="py-2 pr-3 font-medium">Team member</th>
                    <th className="py-2 pr-3 font-medium">Patient</th><th className="py-2 pr-3 font-medium">Peptide</th><th className="py-2 pr-3 font-medium text-right">Quote</th>
                    <th className="py-2 pr-3 pl-4 font-medium">Paid</th><th className="py-2 pr-3 font-medium">How</th><th className="py-2 pr-3 font-medium">Ordered</th><th className="py-2 font-medium"><span className="sr-only">Edit</span></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.slice(page * PAGE, page * PAGE + PAGE).map((o) => (
                    <tr key={o.id} style={{ borderTop: `1px solid ${C.line}`, verticalAlign: "top" }}>
                      <td className="py-2.5 pr-3 whitespace-nowrap"><Pill tone={tone(o.status)}>{PLAIN[o.status] || o.status || "—"}</Pill></td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">{o.dateInitialized || "—"}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">{ownerName(o.owner)}</td>
                      <td className="py-2.5 pr-3">{(() => { const m = String(o.ptName || "").match(/^(\d{1,2}-\d{1,2}-\d{4})\s+(.*)$/); return m ? <><div>{m[2]}</div><div className="text-xs" style={{ color: C.inkSoft }}>Born {m[1]}</div></> : (o.ptName || "—"); })()}</td>
                      <td className="py-2.5 pr-3" style={{ minWidth: 220 }}>{prettyPeptide(o.peptide) || "—"}</td>
                      <td className="py-2.5 pr-3 text-right whitespace-nowrap" style={{ fontFamily: FONT_MONO }}>{o.quote || "—"}</td>
                      <td className="py-2.5 pr-3 pl-4 whitespace-nowrap">{o.payment || "—"}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">{o.collectionMethod || "—"}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">{o.ordered || "—"}</td>
                      <td className="py-2.5 whitespace-nowrap"><button type="button" onClick={() => { setForm({ order: o }); window.scrollTo && window.scrollTo({ top: 0 }); }} className="text-xs inline-flex items-center gap-1" style={{ color: C.tealDark }} aria-label={`Edit order for ${o.ptName}`}><Pencil size={12} />Edit</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {shown.length === 0 && <Empty>No orders match.</Empty>}
            <Pager page={page} total={shown.length} onPage={setPage} size={PAGE} />
          </Card>
          {data.isAdmin && <TeamTools data={data} authFetch={authFetch} toast={toast} onChanged={load} />}
          </>)}
        </>
      )}
    </div>
  );
}
