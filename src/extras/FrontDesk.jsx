import React, { useMemo, useState } from "react";
import { Loader2, RefreshCw, Hourglass, AlertTriangle, Clock, Wallet } from "lucide-react";
import { C, FONT_MONO, money } from "../theme";
import { Card, Pill, Empty, Btn, SearchBox, Strip, PageHeader } from "./ui";
import { pendingPayments, paidToday, todayString, waitingAges, prettyPeptide, splitPeptide } from "./ordersLogic";

/* Front desk: purchases the doctor has sent over that still need payment.
   Payment methods, the "overdue after N days" rule and the time zone all come from the sheets via /api/config. */
export default function FrontDesk({ orders, loading, error, onReload, config, onUpdate, onCancel, onOpenPatient }) {
  const settings = config?.settings || {};
  const methods = config?.paymentMethods || [];
  const [query, setQuery] = useState("");
  const [method, setMethod] = useState({}); // visit key -> chosen method
  const [busy, setBusy] = useState(null);
  const [confirmCancel, setConfirmCancel] = useState(null); // visit key being cancelled

  const groups = useMemo(
    () => pendingPayments(orders, settings.timezone, settings.pending_payment_alert_days),
    [orders, settings.timezone, settings.pending_payment_alert_days]
  );
  const q = query.trim().toLowerCase();
  const shown = q ? groups.filter((g) => g.patient.toLowerCase().includes(q) || g.lines.some((l) => (l.peptide || "").toLowerCase().includes(q))) : groups;
  const done = useMemo(() => paidToday(orders, settings.timezone), [orders, settings.timezone]);
  const totalDue = groups.reduce((n, g) => n + g.total, 0);
  const ages = useMemo(() => waitingAges(orders, settings.timezone, Number(settings.pending_payment_alert_days) || 0), [orders, settings.timezone, settings.pending_payment_alert_days]);
  const doneTotal = done.reduce((n, l) => n + (Number(l.patientPrice) || 0), 0);

  async function record(g) {
    const m = method[g.key];
    if (!m) return;
    setBusy(g.key);
    const today = todayString(settings.timezone);
    for (const l of g.lines) {
      const ok = await onUpdate(l.lineId, { paymentStatus: "paid", paymentDate: today, collectionMethod: m });
      if (!ok) break;
    }
    setBusy(null);
  }

  async function cancel(g) {
    setBusy(g.key);
    await onCancel(g.lines.map((l) => l.lineId));
    setBusy(null);
    setConfirmCancel(null);
  }

  return (
    <div className="flex flex-col gap-4 tgp-tab-content">
      <PageHeader eyebrow="Front Desk" title="Payments" help="Patients who agreed to buy and now need to pay. Choose how they paid, then tap Record payment." />
      <Strip items={[
        { icon: Hourglass, label: "Waiting for payment", value: money(totalDue), hint: `${groups.length} visit${groups.length === 1 ? "" : "s"}`, tone: groups.length ? "warn" : "ink" },
        { icon: AlertTriangle, label: `Waiting ${settings.pending_payment_alert_days || "?"}+ days`, value: ages.over.n, hint: ages.over.n ? money(ages.over.total) : "none overdue", tone: ages.over.n ? "bad" : "good" },
        { icon: Clock, label: "Longest wait", value: ages.oldest ? `${ages.oldest.daysWaiting} days` : "—", hint: ages.oldest ? ages.oldest.patient : undefined },
        { icon: Wallet, label: "Collected today", value: money(doneTotal), hint: `${done.length} line${done.length === 1 ? "" : "s"}`, tone: "good" },
      ]} />
      <Card
        eyebrow="To collect"
        title={groups.length ? "Visits waiting for payment" : "Nothing waiting for payment"}
        right={
          <div className="flex items-center gap-2">
            <SearchBox value={query} onChange={setQuery} placeholder="Find a patient or peptide…" />
            <Btn kind="ghost" onClick={onReload} title="Refresh"><RefreshCw size={12} /></Btn>
          </div>
        }
      >
        {error && <div className="text-sm mb-3" style={{ color: C.clay }}>{error}</div>}
        {loading && groups.length === 0 && <div className="flex items-center gap-2 text-sm" style={{ color: C.inkSoft }}><Loader2 size={14} className="tgp-spin" /> Loading…</div>}
        {!loading && shown.length === 0 && <Empty>{q ? "No match." : "When a doctor marks a plan as purchased it shows up here."}</Empty>}
        <div className="flex flex-col gap-3">
          {shown.map((g) => (
            <div key={g.key} className="rounded-lg overflow-hidden" style={{ border: `1px solid ${C.line}`, borderLeft: `4px solid ${g.overdue ? C.clay : C.line}`, background: C.card }}>
              {/* who + how much */}
              <div className="flex items-start justify-between gap-3 px-4 pt-3">
                <div className="min-w-0">
                  <button className="text-base font-semibold underline-offset-2 hover:underline text-left" style={{ color: C.ink }} onClick={() => onOpenPatient(g.patient)}>{g.patient}</button>
                  <div className="text-xs mt-0.5" style={{ color: C.inkSoft }}>Sent {g.date}{g.doctor ? ` by ${g.doctor}` : ""}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-lg font-semibold" style={{ fontFamily: FONT_MONO }}>{money(g.total)}</div>
                  <div className="mt-1">
                    {g.overdue
                      ? <Pill tone="red">{g.daysWaiting} days waiting</Pill>
                      : <Pill tone="amber">{g.daysWaiting === 0 ? "Today" : `${g.daysWaiting} day${g.daysWaiting === 1 ? "" : "s"} waiting`}</Pill>}
                  </div>
                </div>
              </div>
              {/* what they are buying: name first, vendor and size in small grey text */}
              <div className="px-4 py-2 mt-2 flex flex-col" style={{ borderTop: `1px solid ${C.line}` }}>
                {g.lines.map((l) => {
                  const pp = splitPeptide(l.peptide);
                  return (
                    <div key={l.lineId} className="flex items-baseline justify-between gap-3 py-1.5">
                      <div className="min-w-0">
                        <div className="text-sm" style={{ color: C.ink }}>{pp.name}</div>
                        {pp.detail && <div className="text-xs" style={{ color: C.inkSoft }}>{pp.detail}</div>}
                      </div>
                      <div className="text-sm shrink-0" style={{ fontFamily: FONT_MONO, color: C.ink }}>{money(Number(l.patientPrice) || 0)}</div>
                    </div>
                  );
                })}
              </div>
              {/* the one thing to do */}
              <div className="px-4 py-3 flex items-center gap-2 flex-wrap" style={{ background: C.paper, borderTop: `1px solid ${C.line}` }}>
                <select
                  value={method[g.key] || ""} onChange={(e) => setMethod((m) => ({ ...m, [g.key]: e.target.value }))}
                  className="text-sm px-2 py-1.5 rounded-md outline-none" style={{ border: `1px solid ${C.line}`, background: C.card }}
                  aria-label="How did they pay?"
                >
                  <option value="">How did they pay?</option>
                  {methods.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                <Btn kind="good" disabled={!method[g.key] || busy === g.key} onClick={() => record(g)}>{busy === g.key ? "Saving…" : "Record payment"}</Btn>
                {methods.length === 0 && <span className="text-xs" style={{ color: C.clay }}>No payment methods found in the journal sheet.</span>}
                {onCancel && confirmCancel !== g.key && <button className="text-xs font-medium ml-auto px-2.5 py-1 rounded-md" style={{ color: C.clay, border: `1px solid ${C.clay}`, background: C.card }} onClick={() => setConfirmCancel(g.key)}>Cancel order</button>}
              </div>
              {onCancel && confirmCancel === g.key && (
                <div className="flex items-center gap-2 flex-wrap px-4 py-3 text-sm" style={{ borderTop: `1px solid ${C.line}`, background: C.claySoft }}>
                  <span style={{ color: C.ink }}>Cancel this order for <b>{g.patient}</b>? It disappears from the app. The sheet keeps a record that it was cancelled.</span>
                  <button className="text-xs px-3 py-1.5 rounded-md font-medium" style={{ background: C.clay, color: "white" }} disabled={busy === g.key} onClick={() => cancel(g)}>{busy === g.key ? "Cancelling…" : "Yes, cancel order"}</button>
                  <button className="text-xs px-3 py-1.5 rounded-md" style={{ border: `1px solid ${C.line}`, color: C.inkSoft, background: C.card }} onClick={() => setConfirmCancel(null)}>Keep it</button>
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>

      {done.length > 0 && (
        <Card eyebrow="Today" title={`Paid today · ${done.length} line${done.length === 1 ? "" : "s"}`}>
          <div className="flex flex-col">
            {done.map((o) => {
              const pp = splitPeptide(o.peptide);
              return (
                <div key={o.lineId} className="flex items-baseline justify-between gap-3 py-2" style={{ borderTop: `1px solid ${C.line}` }}>
                  <div className="min-w-0">
                    <div className="text-sm" style={{ color: C.ink }}>{o.patient} <span style={{ color: C.inkSoft }}>· {pp.name}</span></div>
                    <div className="text-xs" style={{ color: C.inkSoft }}>{o.collectionMethod || "—"}</div>
                  </div>
                  <div className="text-sm shrink-0" style={{ fontFamily: FONT_MONO }}>{money(Number(o.patientPrice) || 0)}</div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
