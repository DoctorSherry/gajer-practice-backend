import React, { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Plus, Download, Upload, RefreshCw, Receipt, Wallet, Users, RotateCcw } from "lucide-react";
import { C, FONT_MONO, money } from "../theme";
import { Card, PageHeader, Strip, Chips, Pager, PAGE_SIZE, Btn, Pill, Empty, SearchBox, Help } from "./ui";
import { computeTotal, refundRecord, txnMatches, isNoCash, revenueOf, parseCsv, toCsv, periodTotals } from "./journalLogic";
import { JournalCustomers, JournalPriceList, JournalLists, JournalLeads } from "./JournalAdmin";

/* The Transaction Journal, inside this app. Everything shown (customers, price list, discounts, extra fees,
   payment methods, locations) is read from the Master Journal Data sheet; everything saved goes back to it. */

export const inputStyle = { border: `1px solid ${C.line}`, background: C.card, color: C.ink };
export function Field({ label, children, hint, span = 1 }) {
  return (
    <label className="flex flex-col gap-1 text-xs" style={{ color: C.inkSoft, gridColumn: span > 1 ? `span ${span}` : undefined }}>
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span style={{ color: C.inkSoft, opacity: 0.85 }}>{hint}</span>}
    </label>
  );
}
export const inputCls = "px-2.5 py-2 rounded-md text-sm outline-none w-full";

const todayISO = (tz) => new Date().toLocaleDateString("en-CA", { timeZone: tz });
const fmtDate = (iso) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${+iso.slice(5, 7)}/${+iso.slice(8, 10)}/${iso.slice(0, 4)}` : iso || "");

/** Fill the form back in from a saved line (for Edit and Copy). */
function formFromRecord(t, data) {
  const f = { date: t.date, location: t.location, customer: t.customer, product: t.productName, price: String(t.price), qty: String(t.qty), payment: t.payment, notes: t.notes || "",
    discKind: "none", discPreset: "", discValue: "", feeKind: "none", feePreset: "", feeLabel: "", feeValue: "" };
  const d = String(t.discount || "");
  const preset = data.discounts.find((x) => x.name.toLowerCase() === d.toLowerCase());
  if (preset) { f.discKind = "preset"; f.discPreset = preset.name; }
  else if (/^\d+(\.\d+)?%$/.test(d)) { f.discKind = "percent"; f.discValue = d.replace("%", ""); }
  else if (/^\$\d/.test(d)) { f.discKind = "flat"; f.discValue = d.replace("$", ""); }
  const a = String(t.addendum || "").match(/^(.*):\s*\$(\d+(\.\d+)?)$/);
  if (a) {
    const ad = data.addendums.find((x) => x.name.toLowerCase() === a[1].trim().toLowerCase());
    f.feeKind = ad ? "preset" : "custom"; f.feePreset = ad ? ad.name : ""; f.feeLabel = ad ? "" : a[1].trim(); f.feeValue = a[2];
  }
  return f;
}

/** "/mg" -> "Sold per mg"; "Per mg" or "Each" from Dr. Gajer's sheet are shown as written. */
function unitText(u) {
  const t = String(u || "").trim();
  if (!t) return "";
  return "Sold " + (t.startsWith("/") ? "per " + t.slice(1) : t.toLowerCase());
}

function LogSale({ data, tz, post, mutate, toast, editing, mode, onDone, onFindCustomer }) {
  const blank = () => ({ date: todayISO(tz), location: data.defaultLocation, customer: "", product: "", price: "", qty: "1", payment: "", notes: "", discKind: "none", discPreset: "", discValue: "", feeKind: "none", feePreset: "", feeLabel: "", feeValue: "" });
  const [f, setF] = useState(editing ? formFromRecord(editing, data) : blank());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [newDob, setNewDob] = useState("");
  const [dupAck, setDupAck] = useState(false);
  const set = (k, v) => { setDupAck(false); setF((x) => ({ ...x, [k]: v })); };
  useEffect(() => { setF(editing ? formFromRecord(editing, data) : blank()); setErr(""); }, [editing]); // eslint-disable-line

  const item = data.products.find((i) => i.name.toLowerCase() === f.product.trim().toLowerCase());
  // Like the Transaction Journal: a fixed-price item can't be re-priced at the front desk. "Per quote" items and $0 items need a typed price; editing a saved sale unlocks it.
  const priceLocked = !!item && mode !== "edit" && item.unit !== "/quote" && Number(item.price) > 0;
  const known = data.customers.find((c) => c.name.toLowerCase() === f.customer.trim().toLowerCase());
  const preset = data.discounts.find((d) => d.name === f.discPreset);
  const fee = data.addendums.find((a) => a.name === f.feePreset);
  const calc = computeTotal({
    price: f.price, qty: f.qty,
    discount: f.discKind === "preset" && preset ? { kind: "preset", preset } : f.discKind === "percent" || f.discKind === "flat" ? { kind: f.discKind, value: f.discValue } : { kind: "none" },
    addendum: f.feeKind === "preset" && fee ? { on: true, label: fee.name, value: fee.amount } : f.feeKind === "custom" ? { on: true, label: f.feeLabel.trim() || "Custom Addendum", value: f.feeValue } : { on: false },
  });

  function pickProduct(v) {
    set("product", v);
    const it = data.products.find((i) => i.name.toLowerCase() === v.trim().toLowerCase());
    if (it) setF((x) => ({ ...x, product: it.name, price: it.price > 0 ? String(it.price) : x.price }));
  }
  const [notesDraft, setNotesDraft] = useState(null);
  useEffect(() => setNotesDraft(null), [known && known.name]); // eslint-disable-line
  async function saveNotes() {
    try {
      await post("customers", { name: known.name, originalName: known.name, dob: known.dob, notes: notesDraft });
      mutate((d) => ({ ...d, customers: d.customers.map((c) => (c.name === known.name ? { ...c, notes: notesDraft } : c)) }));
      toast("Customer notes saved");
      setNotesDraft(null);
    } catch (e) { setErr(e.message); }
  }
  async function addCustomer() {
    try {
      await post("customers", { name: f.customer.trim(), dob: newDob.trim() || "N/A" });
      mutate((d) => ({ ...d, customers: [...d.customers, { name: f.customer.trim(), dob: newDob.trim() || "N/A", notes: "" }] }));
      toast(`Added ${f.customer.trim()} to Customers`);
      setNewDob("");
    } catch (e) { setErr(e.message); }
  }
  async function submit() {
    setErr("");
    if (!f.date || !f.customer.trim() || !f.product.trim() || !f.payment) return setErr("Fill in the date, customer, product and payment method.");
    if (!known) return setErr("Pick a customer from the list, or add them with the button under the name.");
    if (!item) return setErr("Pick a product from the price list.");
    if (calc.total === null) return setErr("Price and quantity must be numbers.");
    const twin = mode !== "edit" && !dupAck && data.transactions.find((t) => !t.isRefund && t.date === f.date && String(t.customer).toLowerCase() === known.name.toLowerCase() && t.productName === item.name && Math.abs(Number(t.total) - calc.total) < 0.005);
    if (twin) { setDupAck(true); return setErr(`A sale just like this is already logged for ${f.date} (${twin.id}). If it is a separate sale, click “Log sale” again.`); }
    setBusy(true);
    try {
      const body = { id: mode === "edit" ? editing.id : undefined, date: f.date, location: f.location, customer: known.name, productName: item.name, price: Number(f.price), qty: Number(f.qty), discount: calc.discountLabel, addendum: calc.addendumLabel, total: calc.total, payment: f.payment, notes: f.notes, isRefund: mode === "edit" ? editing.isRefund : false };
      const saved = await post("transaction", body);
      mutate((d) => ({ ...d, transactions: mode === "edit" ? d.transactions.map((t) => (t.id === saved.id ? saved : t)) : [...d.transactions, saved] }));
      toast(mode === "edit" ? "Sale updated" : "Sale logged");
      setF({ ...blank(), date: f.date, location: f.location });
      onDone && onDone();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  const heading = mode === "edit" ? "Edit this sale" : mode === "copy" ? "Copy of a sale" : "Log a sale";
  const sel = (extra = {}) => ({ className: inputCls, style: inputStyle, ...extra });
  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
      <Card eyebrow="Journal" title={heading} className="lg:col-span-1" >
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
          <Field label="Date"><input type="date" {...sel({ value: f.date, onChange: (e) => set("date", e.target.value) })} /></Field>
          <Field label="Location">
            <select {...sel({ value: f.location, onChange: (e) => set("location", e.target.value) })}>{data.locations.map((l) => <option key={l}>{l}</option>)}</select>
          </Field>
          <Field label="Customer" span={2}>
            <input list="jr-customers" placeholder="Start typing a name…" {...sel({ value: f.customer, onChange: (e) => set("customer", e.target.value), onBlur: () => known && onFindCustomer(known.name) })} />
            <datalist id="jr-customers">{data.customers.map((c) => <option key={c.name} value={c.name} />)}</datalist>
          </Field>
          {known && (
            <div className="rounded-lg p-3" style={{ gridColumn: "span 2", background: C.paper, border: `1px solid ${C.line}` }}>
              <div className="text-xs font-medium mb-1" style={{ color: C.inkSoft }}>Notes about {known.name}</div>
              <textarea rows={2} className="w-full px-2 py-1.5 rounded-md text-sm" style={inputStyle} placeholder="Add or edit notes here…" value={notesDraft === null ? known.notes || "" : notesDraft} onChange={(e) => setNotesDraft(e.target.value)} />
              {notesDraft !== null && notesDraft !== (known.notes || "") && <div className="mt-2"><Btn kind="ghost" onClick={saveNotes}>Save notes</Btn></div>}
            </div>
          )}
          {f.customer.trim() && !known && (
            <div className="flex items-center gap-2 flex-wrap text-xs" style={{ gridColumn: "span 2", color: C.inkSoft }}>
              <span>“{f.customer.trim()}” isn't in Customers yet.</span>
              <input placeholder="Date of birth (optional)" value={newDob} onChange={(e) => setNewDob(e.target.value)} className="px-2 py-1 rounded-md" style={{ ...inputStyle, width: 170 }} />
              <Btn onClick={addCustomer}>Add customer</Btn>
            </div>
          )}
          <Field label="Product or service" span={2} hint={item ? [unitText(item.unit), item.category, item.price <= 0 ? "priced per quote: type the price" : "", item.unit === "/quote" ? "Peptide payments taken at the Front Desk are added here automatically; don’t enter them twice" : ""].filter(Boolean).join(" · ") : undefined}>
            <input list="jr-products" placeholder="Start typing…" {...sel({ value: f.product, onChange: (e) => pickProduct(e.target.value) })} />
            <datalist id="jr-products">{data.products.map((i) => <option key={i.name} value={i.name} />)}</datalist>
          </Field>
          <Field label="Price ($)" hint={priceLocked ? "Fixed price from the price list" : item ? "Type the final price" : undefined}><input inputMode="decimal" {...sel({ value: f.price, readOnly: priceLocked, disabled: priceLocked, onChange: (e) => set("price", e.target.value) })} /></Field>
          <Field label="Quantity"><input inputMode="decimal" {...sel({ value: f.qty, onChange: (e) => set("qty", e.target.value) })} /></Field>
          <Field label="Discount">
            <select {...sel({ value: f.discKind === "preset" ? `p:${f.discPreset}` : f.discKind, onChange: (e) => { const v = e.target.value; if (v.startsWith("p:")) setF((x) => ({ ...x, discKind: "preset", discPreset: v.slice(2) })); else setF((x) => ({ ...x, discKind: v, discPreset: "" })); } })}>
              <option value="none">None</option>
              {data.discounts.map((d) => <option key={d.name} value={`p:${d.name}`}>{d.name} ({d.type === "flat" ? `$${d.value}` : `${d.value}%`})</option>)}
              <option value="percent">Custom percent</option>
              <option value="flat">Custom dollar amount</option>
            </select>
          </Field>
          {(f.discKind === "percent" || f.discKind === "flat") ? <Field label={f.discKind === "percent" ? "Percent off" : "Dollars off"}><input inputMode="decimal" {...sel({ value: f.discValue, onChange: (e) => set("discValue", e.target.value) })} /></Field> : <div />}
          <Field label="Extra fee">
            <select {...sel({ value: f.feeKind === "preset" ? `p:${f.feePreset}` : f.feeKind, onChange: (e) => { const v = e.target.value; if (v.startsWith("p:")) setF((x) => ({ ...x, feeKind: "preset", feePreset: v.slice(2) })); else setF((x) => ({ ...x, feeKind: v, feePreset: "" })); } })}>
              <option value="none">None</option>
              {data.addendums.map((a) => <option key={a.name} value={`p:${a.name}`}>{a.name} (${a.amount})</option>)}
              <option value="custom">Custom fee</option>
            </select>
          </Field>
          {f.feeKind === "custom" ? (
            <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 90px" }}>
              <Field label="Fee name"><input {...sel({ value: f.feeLabel, onChange: (e) => set("feeLabel", e.target.value) })} /></Field>
              <Field label="Amount"><input inputMode="decimal" {...sel({ value: f.feeValue, onChange: (e) => set("feeValue", e.target.value) })} /></Field>
            </div>
          ) : <div />}
          <Field label="How did they pay?" span={2}>
            <select {...sel({ value: f.payment, onChange: (e) => set("payment", e.target.value) })}>
              <option value="">Choose…</option>
              {data.payments.map((p) => <option key={p}>{p}</option>)}
            </select>
          </Field>
          <Field label="Notes (optional)" span={2}><textarea rows={2} {...sel({ value: f.notes, onChange: (e) => set("notes", e.target.value) })} /></Field>
        </div>
      </Card>

      <Card eyebrow="Total" title={calc.total === null ? "—" : money(calc.total)} className="self-start">
        <div className="flex flex-col gap-2 text-sm" style={{ color: C.ink }}>
          <div className="flex justify-between"><span style={{ color: C.inkSoft }}>Price × quantity</span><span style={{ fontFamily: FONT_MONO }}>{calc.total === null ? "—" : money((Number(f.price) || 0) * (Number(f.qty) || 0))}</span></div>
          <div className="flex justify-between"><span style={{ color: C.inkSoft }}>Discount</span><span>{calc.discountLabel}</span></div>
          <div className="flex justify-between"><span style={{ color: C.inkSoft }}>Extra fee</span><span>{calc.addendumLabel}</span></div>
          {/^\s*not collected/i.test(f.payment || "") && <div className="text-xs px-2 py-1.5 rounded-md" style={{ background: C.amberSoft, color: C.amber }}>This sale counts in the totals but stays highlighted in amber until it is paid.</div>}
        </div>
        {err && <div className="text-sm mt-3" style={{ color: C.clay }}>{err}</div>}
        <div className="flex gap-2 mt-4">
          <Btn kind="good" small={false} onClick={submit} disabled={busy}>{busy ? "Saving…" : mode === "edit" ? "Save changes" : "Log sale"}</Btn>
          {(mode === "edit" || mode === "copy") && <Btn kind="ghost" small={false} onClick={onDone}>Cancel</Btn>}
        </div>
      </Card>
    </div>
  );
}

function Transactions({ data, tz, post, mutate, toast, onEdit, onCopy, canDelete }) {
  const [q, setQ] = useState("");
  const [month, setMonth] = useState("");
  const [day, setDay] = useState("");
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState(new Set());
  const [refunding, setRefunding] = useState(null); // { t, amount, reason }
  const [deleting, setDeleting] = useState(null); // array of ids
  const [busy, setBusy] = useState(false);
  const file = useRef(null);

  const months = useMemo(() => [...new Set(data.transactions.map((t) => (t.date || "").slice(0, 7)).filter(Boolean))].sort().reverse(), [data.transactions]);
  const rows = useMemo(() => data.transactions.filter((t) => (!month || (t.date || "").startsWith(month)) && (!day || t.date === day) && txnMatches(t, q))
    .sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.loggedAt || "").localeCompare(a.loggedAt || "")), [data.transactions, month, day, q]);
  useEffect(() => setPage(0), [q, month, day]);
  const shown = rows.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const total = rows.reduce((n, t) => n + revenueOf(t), 0);

  async function doRefund() {
    const r = refundRecord(refunding.t, refunding.amount, refunding.reason, todayISO(tz));
    if (r.error) return setRefunding((x) => ({ ...x, err: r.error }));
    setBusy(true);
    try {
      const saved = await post("transaction", { ...r.record, productName: r.record.productName, price: r.record.price });
      mutate((d) => ({ ...d, transactions: [...d.transactions, saved] }));
      toast("Refund recorded"); setRefunding(null);
    } catch (e) { setRefunding((x) => ({ ...x, err: e.message })); }
    setBusy(false);
  }
  async function doDelete() {
    setBusy(true);
    try {
      await post("transaction", { ids: deleting }, "DELETE");
      mutate((d) => ({ ...d, transactions: d.transactions.filter((t) => !deleting.includes(t.id)) }));
      toast(`${deleting.length} line${deleting.length === 1 ? "" : "s"} deleted`); setPicked(new Set()); setDeleting(null);
    } catch (e) { toast(e.message); }
    setBusy(false);
  }
  function exportCsv() {
    const csv = toCsv(["TXN ID", "Date", "Location", "Customer", "Product", "Price", "Qty", "Discount", "Addendum", "Total", "Payment", "Notes"],
      rows.map((t) => [t.id, t.date, t.location, t.customer, t.productName, t.price, t.qty, t.discount, t.addendum, t.total, t.payment, t.notes]));
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "Transactions_Log.csv"; a.click();
  }
  async function importCsv(e) {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    const grid = parseCsv(await f.text());
    if (grid.length < 2) return toast("That file has no rows.");
    const head = grid[0].map((h) => h.trim().toLowerCase().replace(/[^a-z]/g, ""));
    const col = (...names) => head.findIndex((h) => names.includes(h));
    const ix = { id: col("txnid", "id"), date: col("date"), loc: col("location"), cust: col("customer"), prod: col("product", "productname"), price: col("price"), qty: col("qty", "quantity"), disc: col("discount"), add: col("addendum"), total: col("total"), pay: col("payment"), notes: col("notes") };
    if (ix.date < 0 || ix.cust < 0 || ix.prod < 0 || ix.pay < 0) return toast("The file needs Date, Customer, Product and Payment columns.");
    const body = grid.slice(1);
    setBusy(true); let ok = 0, updated = 0, skipped = 0;
    for (const r of body) {
      const g = (i) => (i >= 0 ? String(r[i] ?? "").trim() : "");
      let date = g(ix.date); const m = date.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) date = `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
      const price = parseFloat(g(ix.price).replace(/[$,]/g, "")) || 0, qty = parseFloat(g(ix.qty)) || 0;
      const tot = parseFloat(g(ix.total).replace(/[$,]/g, ""));
      const rec = { id: g(ix.id) || undefined, date, location: g(ix.loc) || data.defaultLocation, customer: g(ix.cust), productName: g(ix.prod), price, qty, discount: g(ix.disc) || "None", addendum: g(ix.add) || "None", total: Number.isFinite(tot) ? tot : price * qty, payment: g(ix.pay), notes: g(ix.notes) };
      rec.isRefund = qty < 0 || rec.total < 0;
      if (!rec.date || !rec.customer || !rec.productName || !rec.payment) { skipped++; continue; }
      try { const existed = rec.id && data.transactions.some((t) => t.id === rec.id); const saved = await post("transaction", rec); if (existed) updated++; else ok++; mutate((d) => ({ ...d, transactions: d.transactions.some((t) => t.id === saved.id) ? d.transactions.map((t) => (t.id === saved.id ? saved : t)) : [...d.transactions, saved] })); } catch { skipped++; }
    }
    setBusy(false);
    toast(`Imported ${ok} · Updated ${updated}${skipped ? ` · Skipped ${skipped}` : ""}`);
  }

  const th = "text-left text-xs font-medium px-2 py-2 whitespace-nowrap";
  const allOnPage = shown.length > 0 && shown.every((t) => picked.has(t.id));
  return (
    <Card eyebrow="Journal" title="Transactions" right={
      <div className="flex items-center gap-2 flex-wrap">
        <Btn kind="ghost" onClick={() => file.current && file.current.click()} disabled={busy}><Upload size={12} className="inline -mt-0.5 mr-1" />Import</Btn>
        <Btn kind="ghost" onClick={exportCsv}><Download size={12} className="inline -mt-0.5 mr-1" />Export</Btn>
        <input ref={file} type="file" accept=".csv" className="hidden" onChange={importCsv} />
      </div>}>
      <div className="flex items-center gap-2 flex-wrap mb-3">
        <SearchBox value={q} onChange={setQ} placeholder="Search customer, product, notes…" />
        <select value={month} onChange={(e) => { setMonth(e.target.value); setDay(""); }} className="text-sm px-2 py-1.5 rounded-md" style={inputStyle} aria-label="Month">
          <option value="">All months</option>{months.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="text-sm px-2 py-1.5 rounded-md" style={inputStyle} aria-label="Day" />
        <span className="text-xs ml-auto" style={{ color: C.inkSoft }}>{rows.length} line{rows.length === 1 ? "" : "s"} · total {money(total)}</span>
      </div>
      {picked.size > 0 && canDelete && (
        <div className="flex items-center gap-2 mb-3 text-sm px-3 py-2 rounded-md" style={{ background: C.claySoft }}>
          <span>{picked.size} selected</span>
          {deleting ? (<><span>Delete them? They disappear from the app; this can't be undone.</span><Btn onClick={doDelete} disabled={busy}>Yes, delete</Btn><Btn kind="ghost" onClick={() => setDeleting(null)}>Keep</Btn></>)
            : <Btn kind="ghost" onClick={() => setDeleting([...picked])}>Delete selected</Btn>}
        </div>
      )}
      {rows.length === 0 ? <Empty>{data.transactions.length ? "No sales match." : "No sales logged yet."}</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
            <thead><tr style={{ borderBottom: `1px solid ${C.line}`, color: C.inkSoft }}>
              {canDelete && <th className={th} style={{ width: 28 }}><input type="checkbox" checked={allOnPage} onChange={() => setPicked((p) => { const n = new Set(p); shown.forEach((t) => (allOnPage ? n.delete(t.id) : n.add(t.id))); return n; })} aria-label="Select all on this page" /></th>}
              <th className={th}>Date</th><th className={th}>Customer</th><th className={th}>What</th><th className={`${th} text-right`}>Total</th><th className={th}>Paid with</th><th className={th} />
            </tr></thead>
            <tbody>
              {shown.map((t) => (
                <React.Fragment key={t.id}>
                  <tr style={{ borderBottom: `1px solid ${C.line}`, background: t.isRefund ? C.claySoft : /^\s*not collected/i.test(t.payment || "") ? C.amberSoft : "transparent" }}>
                    {canDelete && <td className="px-2 py-2"><input type="checkbox" checked={picked.has(t.id)} onChange={() => setPicked((p) => { const n = new Set(p); n.has(t.id) ? n.delete(t.id) : n.add(t.id); return n; })} aria-label={`Select ${t.customer}`} /></td>}
                    <td className="px-2 py-2 whitespace-nowrap">{fmtDate(t.date)}<div className="text-xs" style={{ color: C.inkSoft }}>{t.location} · {t.id}</div></td>
                    <td className="px-2 py-2">{t.customer}</td>
                    <td className="px-2 py-2">
                      <div>{t.productName}{t.isRefund && <span className="ml-2"><Pill tone="red">Refund</Pill></span>}</div>
                      <div className="text-xs" style={{ color: C.inkSoft }}>{t.qty} × {money(t.price)}{t.discount && !/^(none|n\/a)$/i.test(t.discount) ? ` · ${t.discount}` : ""}{t.addendum && !/^(none|n\/a)$/i.test(t.addendum) ? ` · ${t.addendum}` : ""}{t.notes ? ` · ${t.notes}` : ""}</div>
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap" style={{ fontFamily: FONT_MONO }}>{money(t.total)}</td>
                    <td className="px-2 py-2 text-xs" style={{ color: isNoCash(t.payment) ? C.amber : C.inkSoft }}>{t.payment}</td>
                    <td className="px-2 py-2 whitespace-nowrap text-xs">
                      <button className="underline mr-2" style={{ color: C.tealDark }} onClick={() => onEdit(t)}>Edit</button>
                      <button className="underline mr-2" style={{ color: C.tealDark }} onClick={() => onCopy(t)}>Copy</button>
                      {!t.isRefund && <button className="underline mr-2" style={{ color: C.tealDark }} onClick={() => setRefunding({ t, amount: String(Math.abs(t.total)), reason: "" })}>Refund</button>}
                      {canDelete && <button className="underline" style={{ color: C.clay }} onClick={() => setDeleting([t.id])}>Delete</button>}
                    </td>
                  </tr>
                  {refunding && refunding.t.id === t.id && (
                    <tr><td colSpan={7} className="px-3 py-3" style={{ background: C.paper }}>
                      <div className="flex items-end gap-3 flex-wrap text-xs">
                        <Field label={`Refund amount (up to ${money(Math.abs(t.total))})`}><input inputMode="decimal" className="px-2 py-1.5 rounded-md" style={{ ...inputStyle, width: 130 }} value={refunding.amount} onChange={(e) => setRefunding((x) => ({ ...x, amount: e.target.value, err: "" }))} /></Field>
                        <Field label="How was it refunded?"><input className="px-2 py-1.5 rounded-md" style={{ ...inputStyle, width: 240 }} value={refunding.reason} onChange={(e) => setRefunding((x) => ({ ...x, reason: e.target.value }))} placeholder="e.g. back to card" /></Field>
                        <Btn onClick={doRefund} disabled={busy}>Record refund</Btn><Btn kind="ghost" onClick={() => setRefunding(null)}>Cancel</Btn>
                        {refunding.err && <span style={{ color: C.clay }}>{refunding.err}</span>}
                      </div>
                    </td></tr>
                  )}
                  {deleting && deleting.length === 1 && deleting[0] === t.id && picked.size === 0 && (
                    <tr><td colSpan={7} className="px-3 py-3 text-sm" style={{ background: C.claySoft }}>
                      Delete this sale for <b>{t.customer}</b>? It disappears from the app; this can't be undone.
                      <span className="ml-3"><Btn onClick={doDelete} disabled={busy}>Yes, delete</Btn> <Btn kind="ghost" onClick={() => setDeleting(null)}>Keep</Btn></span>
                    </td></tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} total={rows.length} onPage={setPage} />
    </Card>
  );
}

export default function Journal({ journal, loading, error, onReload, mutate, authFetch, tz, role, toast }) {
  const restricted = role === "restricted";
  const tabs = [["sale", "Log a sale"], ["transactions", "Transactions"], ["customers", "Customers"], ...(restricted ? [] : [["prices", "Price list"], ["lists", "Fees, discounts & payment methods"], ["leads", "Website leads"]])];
  const [view, setView] = useState("sale");
  const [form, setForm] = useState({ mode: "new", rec: null });
  const post = (type, body, method = "POST") => authFetch(`/journal?type=${type}`, { method, body: JSON.stringify(body) });
  const data = journal;

  const t = useMemo(() => (data ? periodTotals(data.transactions, todayISO(tz)) : null), [data, tz]);
  const mine = data ? data.transactions.filter((x) => x.loggedAt && x.loggedAt.slice(0, 10) === todayISO(tz)).length : 0;

  if (!data) return (
    <div className="flex flex-col gap-4 tgp-tab-content">
      <PageHeader eyebrow="Journal" title="Sales journal" help="Every sale, refund and customer, saved to the Master Journal Data sheet." />
      {error ? <Card><div className="text-sm" style={{ color: C.clay }}>{error}</div><div className="mt-3"><Btn onClick={onReload}>Try again</Btn></div></Card> : <Empty><Loader2 size={14} className="tgp-spin inline mr-2" />Loading the journal…</Empty>}
    </div>
  );
  const goEdit = (rec, mode) => { setForm({ mode, rec }); setView("sale"); window.scrollTo && window.scrollTo({ top: 0 }); };
  return (
    <div className="flex flex-col gap-4 tgp-tab-content">
      <PageHeader eyebrow="Journal" title="Sales journal" help="Log what was sold and how it was paid. Everything saves straight to the Master Journal Data sheet, so the old Transaction Journal sees it too."
        right={<Btn kind="ghost" onClick={onReload}><RefreshCw size={12} className="inline -mt-0.5 mr-1" />Refresh</Btn>} />
      <Strip items={[
        { icon: Receipt, label: "Logged today", value: mine, hint: "sales and refunds" },
        { icon: Wallet, label: restricted ? "Sales in the journal" : "Sales this month", value: restricted ? data.transactions.length : money(t.month), hint: restricted ? "all time" : Math.abs(t.month - t.cMonth) > 0.004 ? `Collected ${money(t.cMonth)} so far` : `${t.activeMonth} customers` },
        restricted
          ? { icon: Users, label: "Customers", value: data.customers.length }
          : { icon: Users, label: "Still to collect", value: money(data.transactions.filter((x) => /^\s*not collected/i.test(x.payment || "")).reduce((n, x) => n + (Number(x.total) || 0), 0)), hint: `${data.transactions.filter((x) => /^\s*not collected/i.test(x.payment || "")).length} lines marked “Not Collected”, already in the totals` },
        { icon: RotateCcw, label: "Refunds this month", value: data.transactions.filter((x) => x.isRefund && (x.date || "").startsWith(todayISO(tz).slice(0, 7))).length },
      ]} />
      <Chips label="Journal view" value={view} onChange={(v) => { setView(v); if (v !== "sale") setForm({ mode: "new", rec: null }); }} options={tabs} />
      {error && <div className="text-sm" style={{ color: C.clay }}>{error}</div>}
      {view === "sale" && <LogSale data={data} tz={tz} post={post} mutate={mutate} toast={toast} editing={form.rec} mode={form.mode} onDone={() => setForm({ mode: "new", rec: null })} onFindCustomer={() => {}} />}
      {view === "transactions" && <Transactions data={data} tz={tz} post={post} mutate={mutate} toast={toast} onEdit={(r) => goEdit(r, "edit")} onCopy={(r) => goEdit({ ...r, id: undefined, date: todayISO(tz) }, "copy")} canDelete />}
      {view === "customers" && <JournalCustomers data={data} post={post} mutate={mutate} toast={toast} canSeeDob={!restricted} />}
      {view === "prices" && !restricted && <JournalPriceList data={data} />}
      {view === "lists" && !restricted && <JournalLists data={data} post={post} mutate={mutate} toast={toast} />}
      {view === "leads" && !restricted && <JournalLeads authFetch={authFetch} />}
    </div>
  );
}
