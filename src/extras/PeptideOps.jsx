import React, { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { C, FONT_MONO } from "../theme";
import { Card, Kpi, Pill, Empty, PageHeader, Help, Btn } from "./ui";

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

/** Read-only look at the orders kept in the Peptide Ops sheet. Reads the sheet fresh every time this page opens. */
export default function PeptideOps({ authFetch }) {
  const [state, setState] = useState({ loading: true, data: null, error: "" });
  const [status, setStatus] = useState("all");
  const [owner, setOwner] = useState("all");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(60);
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
            <Kpi label="Finished" value={stats.done} hint={`of ${orders.length} orders`} tone="good" />
          </div>
          <Card eyebrow="All orders" title={`${shown.length} ${shown.length === 1 ? "order" : "orders"}`}>
            <div className="flex gap-2 flex-wrap mb-3">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search patient or peptide…" className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}`, minWidth: 220 }} />
              <select value={status} onChange={(e) => setStatus(e.target.value)} className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}` }}>
                <option value="all">Every status</option>
                {statuses.map((s) => <option key={s} value={s}>{PLAIN[s] || s}</option>)}
              </select>
              <select value={owner} onChange={(e) => setOwner(e.target.value)} className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}` }}>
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
                  {shown.slice(0, limit).map((o) => (
                    <tr key={o.id} style={{ borderTop: `1px solid ${C.line}`, verticalAlign: "top" }}>
                      <td className="py-2.5 pr-3 whitespace-nowrap"><Pill tone={tone(o.status)}>{PLAIN[o.status] || o.status || "—"}</Pill></td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">{o.dateInitialized || "—"}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">{ownerName(o.owner)}</td>
                      <td className="py-2.5 pr-3">{o.ptName || "—"}</td>
                      <td className="py-2.5 pr-3" style={{ minWidth: 220 }}>{o.peptide || "—"}</td>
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
            {shown.length > limit && <div className="mt-3 text-center"><Btn kind="ghost" onClick={() => setLimit((n) => n + 60)}>Show more ({shown.length - limit} left)</Btn></div>}
          </Card>
        </>
      )}
    </div>
  );
}
