import React, { useMemo, useState } from "react";
import { Loader2, RefreshCw, Package, Truck, Clock, PackageCheck } from "lucide-react";
import { C, FONT_MONO, money } from "../theme";
import { Card, Pill, Empty, Btn, SearchBox, Strip, PageHeader, Pager, PAGE_SIZE } from "./ui";
import { prettyPeptide, bySupply, shoppingList, awaitingInstructions, parseDate, todayIn, daysBetween, supplyStats } from "./ordersLogic";

const VIEWS = [
  ["To order", "To order"],
  ["In transit", "In transit"],
  ["Late", "Late"],
  ["Received", "Received"],
];

// "M/D/YYYY" -> "YYYY-MM-DD" for the date input
function toInputDate(s) {
  const d = parseDate(s);
  if (!d) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* Supplier ordering — what used to live in the Peptide Ops app. Lines show up here only once the patient has paid. */
export default function Ordering({ orders, loading, error, onReload, config, onUpdate, onOpenPatient }) {
  const settings = config?.settings || {};
  const [view, setView] = useState("To order");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState({});
  const [batch, setBatch] = useState({ supplierOrderNo: "", expectedArrival: "" });
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0);

  const counts = useMemo(() => Object.fromEntries(VIEWS.map(([k]) => [k, bySupply(orders, k).length])), [orders]);
  const q = query.trim().toLowerCase();
  const rows = useMemo(() => {
    const base = bySupply(orders, view);
    const filtered = q ? base.filter((o) => `${o.patient} ${o.peptide} ${o.supplierOrderNo} ${o.tracking}`.toLowerCase().includes(q)) : base;
    return filtered;
  }, [orders, view, q]);
  const list = useMemo(() => shoppingList(orders), [orders]);
  const needInstr = useMemo(() => awaitingInstructions(orders), [orders]);
  const today = todayIn(settings.timezone);
  const stats = useMemo(() => supplyStats(orders, settings.timezone), [orders, settings.timezone]);
  const pickedIds = rows.filter((o) => picked[o.lineId]).map((o) => o.lineId);

  async function markBatchOrdered() {
    setBusy(true);
    const patch = { ordered: "Y" };
    if (batch.supplierOrderNo.trim()) patch.supplierOrderNo = batch.supplierOrderNo.trim();
    if (batch.expectedArrival) patch.expectedArrival = batch.expectedArrival;
    for (const id of pickedIds) { const ok = await onUpdate(id, patch); if (!ok) break; }
    setPicked({});
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-4 tgp-tab-content">
      <PageHeader eyebrow="Ordering" title="Supplier orders" help="Paid items that need to be ordered from the supplier. Tick the ones you ordered, then tap Mark ordered. When they arrive, mark them received." />
      <Strip items={[
        { icon: Package, label: "To order", value: stats.toOrder, hint: `${list.reduce((n, r) => n + r.units, 0)} ${list.reduce((n, r) => n + r.units, 0) === 1 ? "unit" : "units"} to buy`, tone: stats.toOrder ? "warn" : "ink" },
        { icon: Truck, label: "On the way", value: stats.inTransit + stats.late, hint: stats.late ? `${stats.late} late` : "none late", tone: stats.late ? "bad" : "ink" },
        { icon: Clock, label: "Average supplier time", value: stats.avgLeadDays === null ? "—" : `${stats.avgLeadDays.toFixed(1)} days`, hint: stats.leadSamples ? `${stats.leadSamples} received` : "needs ordered + received dates" },
        { icon: PackageCheck, label: "Waiting on instructions", value: needInstr.length, hint: "ordered, patient not told yet", tone: needInstr.length ? "warn" : "good" },
      ]} />
      <Card
        eyebrow="Work list"
        title="Orders by stage"
        right={<div className="flex items-center gap-2"><SearchBox value={query} onChange={(v) => { setQuery(v); setPage(0); }} placeholder="Patient, peptide, order # or tracking…" /><Btn kind="ghost" onClick={onReload} title="Refresh"><RefreshCw size={12} /></Btn></div>}
      >
        {error && <div className="text-sm mb-3" style={{ color: C.clay }}>{error}</div>}
        <div className="flex gap-1 mb-3 flex-wrap">
          {VIEWS.map(([k, label]) => (
            <button key={k} onClick={() => { setView(k); setPicked({}); setPage(0); }} className="text-sm px-3 py-1.5 rounded-lg font-medium"
              style={{ background: view === k ? C.teal : C.tealSoft, color: view === k ? "white" : C.tealDark }}>
              {label} <span className="ml-1 text-xs opacity-80">{counts[k]}</span>
            </button>
          ))}
        </div>

        {view === "To order" && pickedIds.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap mb-3 p-2 rounded-lg" style={{ background: C.amberSoft }}>
            <span className="text-xs font-medium">{pickedIds.length} selected</span>
            <input placeholder="Supplier order #" value={batch.supplierOrderNo} onChange={(e) => setBatch((b) => ({ ...b, supplierOrderNo: e.target.value }))}
              className="text-xs px-2 py-1.5 rounded-md outline-none" style={{ border: `1px solid ${C.line}` }} />
            <input type="date" value={batch.expectedArrival} onChange={(e) => setBatch((b) => ({ ...b, expectedArrival: e.target.value }))}
              className="text-xs px-2 py-1.5 rounded-md outline-none" style={{ border: `1px solid ${C.line}` }} title="Expected arrival" />
            <Btn kind="good" disabled={busy} onClick={markBatchOrdered}>{busy ? "Saving…" : "Mark as ordered"}</Btn>
            {!batch.expectedArrival && <span className="text-xs w-full" style={{ color: C.inkSoft }}>Tip: add the expected arrival date so the app can warn you if the supplier is late.</span>}
          </div>
        )}

        {loading && orders.length === 0 && <div className="flex items-center gap-2 text-sm" style={{ color: C.inkSoft }}><Loader2 size={14} className="tgp-spin" /> Loading…</div>}
        {!loading && rows.length === 0 && <Empty>{q ? "No match." : view === "To order" ? "Nothing to order — paid peptides appear here." : `Nothing ${view.toLowerCase()}.`}</Empty>}

        <div className="flex flex-col gap-2">
          {rows.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE).map((o) => {
            const late = o.supplyStatus === "Late";
            const due = parseDate(o.expectedArrival);
            return (
              <div key={o.lineId} className="rounded-lg p-3" style={{ border: `1px solid ${late ? C.clay : C.line}`, background: late ? C.claySoft : "transparent" }}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    {view === "To order" && <input type="checkbox" checked={!!picked[o.lineId]} onChange={(e) => setPicked((p) => ({ ...p, [o.lineId]: e.target.checked }))} />}
                    <span className="text-sm font-semibold">{prettyPeptide(o.peptide)}</span>
                    <button className="text-xs underline" style={{ color: C.inkSoft }} onClick={() => onOpenPatient(o.patient)}>{o.patient}</button>
                    <span className="text-xs" style={{ color: C.inkSoft }}>{o.dose ? `${o.dose} · ` : ""}{o.units ? `${o.units} ${o.units === 1 ? "unit" : "units"}` : ""}</span>
                    {late && due && <Pill tone="red">{daysBetween(due, today)} day(s) past expected</Pill>}
                    {o.supplyStatus === "Received" && <Pill tone="green">received {o.receivedDate}</Pill>}
                  </div>
                  <span className="text-xs" style={{ color: C.inkSoft, fontFamily: FONT_MONO }}>paid {o.paymentDate}</span>
                </div>

                {view !== "To order" && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2 text-xs">
                    <label className="flex flex-col gap-0.5" style={{ color: C.inkSoft }}>Supplier order #
                      <input defaultValue={o.supplierOrderNo || ""} onBlur={(e) => e.target.value !== (o.supplierOrderNo || "") && onUpdate(o.lineId, { supplierOrderNo: e.target.value })}
                        className="px-2 py-1 rounded-md outline-none" style={{ border: `1px solid ${C.line}`, color: C.ink }} />
                    </label>
                    <label className="flex flex-col gap-0.5" style={{ color: C.inkSoft }}>Expected arrival
                      <input type="date" defaultValue={toInputDate(o.expectedArrival)} onBlur={(e) => e.target.value !== toInputDate(o.expectedArrival) && onUpdate(o.lineId, { expectedArrival: e.target.value })}
                        className="px-2 py-1 rounded-md outline-none" style={{ border: `1px solid ${C.line}`, color: C.ink }} />
                    </label>
                    <label className="flex flex-col gap-0.5" style={{ color: C.inkSoft }}>Tracking
                      <input defaultValue={o.tracking || ""} onBlur={(e) => e.target.value !== (o.tracking || "") && onUpdate(o.lineId, { tracking: e.target.value })}
                        className="px-2 py-1 rounded-md outline-none" style={{ border: `1px solid ${C.line}`, color: C.ink }} />
                    </label>
                    <label className="flex flex-col gap-0.5" style={{ color: C.inkSoft }}>Actual cost ($)
                      <input type="number" min="0" step="0.01" defaultValue={o.actualCost === "" ? "" : o.actualCost} onBlur={(e) => e.target.value !== String(o.actualCost ?? "") && onUpdate(o.lineId, { actualCost: e.target.value })}
                        className="px-2 py-1 rounded-md outline-none" style={{ border: `1px solid ${C.line}`, color: C.ink, fontFamily: FONT_MONO }} />
                    </label>
                  </div>
                )}

                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  {view === "To order" && <Btn kind="primary" onClick={() => onUpdate(o.lineId, { ordered: "Y" })}>Mark ordered</Btn>}
                  {(view === "In transit" || view === "Late") && <Btn kind="good" onClick={() => onUpdate(o.lineId, { receivedDate: new Date().toLocaleDateString("en-US", { timeZone: settings.timezone }) })}>Mark received</Btn>}
                  {view === "Received" && o.instructionsSent !== "Y" && <Btn kind="primary" onClick={() => onUpdate(o.lineId, { instructionsSent: "Y" })}>Instructions sent to patient</Btn>}
                  {view === "Received" && o.instructionsSent === "Y" && <Pill tone="green">instructions sent</Pill>}
                  {view !== "To order" && view !== "Received" && <Btn kind="ghost" onClick={() => onUpdate(o.lineId, { ordered: "N" })} title="Put back in To order">Undo ordered</Btn>}
                  {o.orderedBy && <span className="text-xs" style={{ color: C.inkSoft }}>ordered {o.orderDate} by {o.orderedBy}</span>}
                </div>
              </div>
            );
          })}
        </div>
        <Pager page={page} total={rows.length} onPage={setPage} />
      </Card>

      {view === "To order" && list.length > 0 && (
        <Card eyebrow="Shopping list" title="What to buy, by peptide">
          <div className="text-sm flex flex-col gap-1">
            {list.map((r) => (
              <div key={r.peptide} className="flex items-center justify-between py-1" style={{ borderBottom: `1px solid ${C.line}` }}>
                <span>{prettyPeptide(r.peptide)}</span>
                <span className="text-xs" style={{ color: C.inkSoft, fontFamily: FONT_MONO }}>{r.units ? `${r.units} ${r.units === 1 ? "unit" : "units"} · ` : ""}{r.lines} line{r.lines === 1 ? "" : "s"} · {r.patients} patient{r.patients === 1 ? "" : "s"}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {needInstr.length > 0 && view !== "Received" && (
        <Card eyebrow="Reminder" title={`${needInstr.length} line${needInstr.length === 1 ? "" : "s"} still waiting for patient instructions`}>
          <div className="text-xs" style={{ color: C.inkSoft }}>Open the Received tab to mark them once the patient has their instructions.</div>
        </Card>
      )}
    </div>
  );
}
