import React, { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { C, FONT_MONO, money } from "../theme";
import { Card, Kpi, Pill, Empty, PageHeader, Help, Btn, Chips, Pager } from "./ui";
import { prettyPeptide } from "./ordersLogic";
import { ColumnChart } from "./charts";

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

/** Read-only look at the orders kept in the Peptide Ops sheet. Reads the sheet fresh every time this page opens. */
export default function PeptideOps({ authFetch }) {
  const [state, setState] = useState({ loading: true, data: null, error: "" });
  const [status, setStatus] = useState("all");
  const [owner, setOwner] = useState("all");
  const [q, setQ] = useState("");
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
    return { rows, total, n, top: rows.find((r) => r.mode !== "Not recorded"), missing: by["Not recorded"] ? by["Not recorded"].orders : 0 };
  }, [orders, range, paidOnly]);
  const statuses = useMemo(() => [...new Set(orders.map((o) => o.status).filter(Boolean))], [orders]);
  const owners = useMemo(() => [...new Set(orders.map((o) => ownerName(o.owner)))].sort(), [orders]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return orders.filter((o) => (status === "all" || o.status === status) && (owner === "all" || ownerName(o.owner) === owner)
      && (!needle || `${o.ptName} ${o.peptide} ${o.notes}`.toLowerCase().includes(needle)));
  }, [orders, status, owner, q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-col gap-4 tgp-tab-content">
      <PageHeader eyebrow="From Peptide Ops" title="Peptide Ops orders" help="A read-only copy of the orders kept in the Peptide Ops sheet. It is read fresh every time you open this page. To change an order, edit it in Peptide Ops or the sheet."
        right={<Btn kind="ghost" onClick={load} title="Read the sheet again"><RefreshCw size={12} /> {state.loading ? "Reading…" : "Refresh"}</Btn>} />

      {state.error && <Card><div className="text-sm" style={{ color: C.clay }}>{state.error}</div></Card>}
      {data && data.configured === false && <Card><div className="text-sm" style={{ color: C.inkSoft }}>This page is not set up yet. An admin needs to fill in the <b>peptide_ops_sheet_id</b> and <b>peptide_ops_tab</b> rows on the Settings tab.</div></Card>}
      {data && data.error && <Card><div className="text-sm" style={{ color: C.clay }}>{data.error}</div></Card>}
      {state.loading && !data && <Empty>Reading the Peptide Ops sheet…</Empty>}

      {data && data.configured && !data.error && (
        <>
          <div className="gp-grid-4">
            <Kpi label="Orders that need attention" value={stats.flagged} hint="missing details, payment, or not yet ordered" tone={stats.flagged ? "warn" : "good"} />
            <Kpi label="Started this week" value={stats.week} hint="in the last 7 days" />
            <Kpi label="Finished" value={orders.length ? `${Math.round((stats.done / orders.length) * 100)}%` : "—"} hint={`${stats.done} of ${orders.length} orders`} tone="good" />
          </div>
          <div className="gp-grid-2">
            <Card eyebrow="Open orders" title="Who has what">
              <Help>Orders still open for each team member, split by what they are waiting on.</Help>
              {workload.length === 0 ? <Empty>Nothing open. All caught up.</Empty> : <WorkloadColumns groups={workload} label="Open orders by team member" />}
              {flagCounts.length > 0 && (
                <div className="flex gap-1.5 flex-wrap mt-3">
                  {flagCounts.map(([s, n]) => <button key={s} type="button" onClick={() => { setStatus(s); setPage(0); }} className="px-2.5 py-1 rounded-full text-xs font-medium" style={{ background: C.amberSoft, color: C.ink }}>{n} {PLAIN[s].toLowerCase()}</button>)}
                </div>
              )}
            </Card>
            <Card eyebrow="Payments" title="Where the money comes from">
              <div className="flex items-center gap-3 flex-wrap mb-2">
                <Chips label="Date range" value={range} onChange={setRange} options={RANGES} />
                <label className="flex items-center gap-1.5 text-xs" style={{ color: C.inkSoft }}><input type="checkbox" checked={paidOnly} onChange={(e) => setPaidOnly(e.target.checked)} /> Paid only</label>
              </div>
              {pay.rows.length === 0 ? <Empty>No orders in this time.</Empty> : (
                <>
                  <ColumnChart cats height={198} strong={C.success} soft="#8DBBA8" items={pay.rows.slice(0, 7).map((r) => ({ label: SHORT[r.mode] || r.mode, detail: `${r.mode} · ${r.orders} ${r.orders === 1 ? "order" : "orders"}`, value: r.amount }))} fmt={money} ariaLabel="Quoted amount by payment mode" />
                  <div className="text-xs mt-2" style={{ color: C.inkSoft }}>{money(pay.total)} quoted across {pay.n} {pay.n === 1 ? "order" : "orders"}{pay.top ? ` · most used: ${pay.top.mode}` : ""}{pay.missing ? ` · ${pay.missing} with no payment method written down` : ""}</div>
                </>
              )}
            </Card>
          </div>
          <Card eyebrow="All orders" title={`${shown.length} ${shown.length === 1 ? "order" : "orders"}`}>
            <div className="flex gap-2 flex-wrap mb-3">
              <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search patient or peptide…" className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}`, minWidth: 220 }} />
              <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}` }}>
                <option value="all">Every status</option>
                {statuses.map((s) => <option key={s} value={s}>{PLAIN[s] || s}</option>)}
              </select>
              <select value={owner} onChange={(e) => { setOwner(e.target.value); setPage(0); }} className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}` }}>
                <option value="all">Every team member</option>
                {owners.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <Help>Newest first. "Needs…" means something is still missing on that order.</Help>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-left" style={{ color: C.inkSoft }}>
                    <th className="py-2 pr-3 font-medium">Status</th><th className="py-2 pr-3 font-medium">Started</th><th className="py-2 pr-3 font-medium">Team member</th>
                    <th className="py-2 pr-3 font-medium">Patient</th><th className="py-2 pr-3 font-medium">Peptide</th><th className="py-2 pr-3 font-medium text-right">Quote</th>
                    <th className="py-2 pr-3 font-medium">Paid</th><th className="py-2 pr-3 font-medium">How</th><th className="py-2 font-medium">Ordered</th>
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
                      <td className="py-2.5 pr-3 whitespace-nowrap">{o.payment || "—"}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">{o.collectionMethod || "—"}</td>
                      <td className="py-2.5 whitespace-nowrap">{o.ordered || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {shown.length === 0 && <Empty>No orders match.</Empty>}
            <Pager page={page} total={shown.length} onPage={setPage} size={PAGE} />
          </Card>
        </>
      )}
    </div>
  );
}
