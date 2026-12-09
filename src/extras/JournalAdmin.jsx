import React, { useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Download, Upload } from "lucide-react";
import { parseCsv, toCsv } from "./journalLogic";
import { C, money } from "../theme";
import { Card, Pager, PAGE_SIZE, ActBtn, Btn, Empty, SearchBox, Pill } from "./ui";

const inputStyle = { border: `1px solid ${C.line}`, background: C.card, color: C.ink };

/** One small editable table: add, edit and delete rows, 20 per page, with a search box. fields: [{ key, label, type?: "text"|"number"|"select", options?, width?, show? }] */
function EditableTable({ eyebrow, title, fields, rows, keyField, onSave, onDelete, searchable = false, addLabel = "Add", emptyText = "Nothing here yet.", note, csv }) {
  const fileRef = React.useRef(null);
  const [importMsg, setImportMsg] = useState("");
  const [form, setForm] = useState(null); // { orig: row | null, v: {...} }
  const [confirm, setConfirm] = useState(null);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const list = useMemo(() => rows.filter((r) => !q || Object.values(r).some((v) => String(v ?? "").toLowerCase().includes(q.toLowerCase()))), [rows, q]);
  useEffect(() => setPage(0), [q]);
  const shown = list.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const start = (orig) => { setErr(""); setForm({ orig, v: Object.fromEntries(fields.map((f) => [f.key, orig ? orig[f.key] ?? "" : f.default ?? ""])) }); };
  async function save() {
    setBusy(true); setErr("");
    try { await onSave(form.v, form.orig); setForm(null); } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  /** csv = { file, headers, toRow(r), fromRow(cells) -> form values | null }. Rows already in the list are skipped, like the Transaction Journal. */
  function exportCsv() {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([toCsv(csv.headers, rows.map(csv.toRow))], { type: "text/csv" })); a.download = csv.file; a.click();
  }
  async function importCsv(e) {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    const grid = parseCsv(await f.text()).slice(1);
    const have = new Set(rows.map((r) => String(r[keyField]).trim().toLowerCase()));
    let added = 0, skipped = 0, updated = 0;
    setBusy(true); setErr(""); setImportMsg("Importing…");
    for (const cells of grid) {
      const v = csv.fromRow(cells.map((c) => String(c ?? "").trim()));
      const key = v && String(v[keyField] || "").trim().toLowerCase();
      if (!v || !key) { skipped++; continue; }
      if (have.has(key)) {
        // Same as the old Transaction Journal: a price-list import updates items that are already there.
        const existing = csv.upsert && rows.find((r) => String(r[keyField]).trim().toLowerCase() === key);
        if (!existing) { skipped++; continue; }
        try { await onSave(v, existing); updated++; } catch { skipped++; }
        continue;
      }
      try { await onSave(v, null); have.add(key); added++; } catch { skipped++; }
    }
    setBusy(false); setImportMsg(`Imported ${added}${updated ? ` · updated ${updated}` : ""}${skipped ? ` · skipped ${skipped} (already there or not valid)` : ""}`);
  }
  async function del(r) {
    setBusy(true);
    try { await onDelete(r); setConfirm(null); } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  return (
    <Card eyebrow={eyebrow} title={title} right={<div className="flex items-center gap-2 flex-wrap">{searchable && <SearchBox value={q} onChange={setQ} placeholder="Search…" />}{csv && <><Btn kind="ghost" onClick={() => fileRef.current && fileRef.current.click()} disabled={busy}><Upload size={12} className="inline -mt-0.5 mr-1" />Import</Btn><Btn kind="ghost" onClick={exportCsv}><Download size={12} className="inline -mt-0.5 mr-1" />Export</Btn><input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={importCsv} /></>}<Btn onClick={() => start(null)}><Plus size={12} className="inline -mt-0.5 mr-1" />{addLabel}</Btn></div>}>
      {note && <div className="text-xs mb-3" style={{ color: C.inkSoft }}>{note}</div>}
      {importMsg && <div className="text-xs mb-3" style={{ color: C.tealDark }}>{importMsg}</div>}
      {form && (
        <div className="rounded-lg p-3 mb-4" style={{ background: C.paper, border: `1px solid ${C.line}` }}>
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
            {fields.map((f) => (
              <label key={f.key} className="flex flex-col gap-1 text-xs" style={{ color: C.inkSoft }}>
                <span className="font-medium">{f.label}</span>
                {f.type === "select"
                  ? <select className="px-2 py-1.5 rounded-md text-sm" style={inputStyle} value={form.v[f.key]} onChange={(e) => setForm((x) => ({ ...x, v: { ...x.v, [f.key]: e.target.value } }))}>{f.options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{l}</option>; })}</select>
                  : <input className="px-2 py-1.5 rounded-md text-sm" style={inputStyle} inputMode={f.type === "number" ? "decimal" : undefined} value={form.v[f.key]} onChange={(e) => setForm((x) => ({ ...x, v: { ...x.v, [f.key]: e.target.value } }))} list={f.list} />}
              </label>
            ))}
          </div>
          <div className="flex items-center gap-2 mt-3">
            <Btn kind="good" onClick={save} disabled={busy}>{busy ? "Saving…" : form.orig ? "Save changes" : "Add"}</Btn>
            <Btn kind="ghost" onClick={() => setForm(null)}>Cancel</Btn>
            {err && <span className="text-xs" style={{ color: C.clay }}>{err}</span>}
          </div>
        </div>
      )}
      {!form && err && <div className="text-xs mb-2" style={{ color: C.clay }}>{err}</div>}
      {list.length === 0 ? <Empty>{rows.length ? "No match." : emptyText}</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
            <thead><tr style={{ borderBottom: `1px solid ${C.line}`, color: C.inkSoft }}>
              {fields.filter((f) => f.show !== false).map((f) => <th key={f.key} className="text-left text-xs font-medium px-2 py-2">{f.label}</th>)}<th />
            </tr></thead>
            <tbody>
              {shown.map((r) => (
                <React.Fragment key={r[keyField]}>
                  <tr style={{ borderBottom: `1px solid ${C.line}` }}>
                    {fields.filter((f) => f.show !== false).map((f) => <td key={f.key} className="px-2 py-2" style={{ color: C.ink }}>{f.format ? f.format(r[f.key], r) : String(r[f.key] ?? "")}</td>)}
                    <td className="px-2 py-2 whitespace-nowrap text-right text-xs">
                      <ActBtn onClick={() => start(r)}>Edit</ActBtn>
                      <ActBtn danger onClick={() => setConfirm(r[keyField])}>Delete</ActBtn>
                    </td>
                  </tr>
                  {confirm === r[keyField] && (
                    <tr><td colSpan={fields.length + 1} className="px-3 py-3 text-sm" style={{ background: C.claySoft }}>
                      Delete <b>{r[keyField]}</b>? Past sales are not changed.
                      <span className="ml-3"><Btn onClick={() => del(r)} disabled={busy}>Yes, delete</Btn> <Btn kind="ghost" onClick={() => setConfirm(null)}>Keep</Btn></span>
                    </td></tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} total={list.length} onPage={setPage} />
    </Card>
  );
}

/** Save and delete helpers: write to the sheet first, then update the list on screen. */
function useOps({ post, mutate, toast }) {
  return {
    save: async (type, body, apply, okText) => { await post(type, body); mutate(apply); toast(okText); },
    remove: async (type, body, apply, okText) => { await post(type, body, "DELETE"); mutate(apply); toast(okText); },
  };
}
const num = (v) => (v === "" || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));

export function JournalCustomers({ data, post, mutate, toast, canSeeDob }) {
  const { save, remove } = useOps({ post, mutate, toast });
  const fields = [{ key: "name", label: "Name" }, ...(canSeeDob ? [{ key: "dob", label: "Date of birth" }] : []), { key: "notes", label: "Notes" }];
  return (
    <EditableTable eyebrow="Journal" title="Customers" searchable keyField="name" fields={fields} rows={data.customers} addLabel="Add customer"
      csv={{ file: "customers_export.csv", headers: canSeeDob ? ["Customer Name", "DOB", "Notes"] : ["Customer Name", "Notes"], toRow: (c) => (canSeeDob ? [c.name, c.dob, c.notes] : [c.name, c.notes]), fromRow: (c) => (c[0] ? (canSeeDob ? { name: c[0], dob: c[1] || "N/A", notes: c[2] || "" } : { name: c[0], dob: "N/A", notes: c[1] || "" }) : null) }}
      note="These are the people a sale can be logged for. Notes show on the Log a sale screen."
      onSave={(v, orig) => save("customers", { name: v.name, dob: canSeeDob ? v.dob : orig ? orig.dob : "N/A", notes: v.notes, originalName: orig ? orig.name : undefined },
        (d) => ({ ...d, customers: orig ? d.customers.map((c) => (c.name === orig.name ? { ...c, ...v, name: v.name.trim() } : c)) : [...d.customers, { name: v.name.trim(), dob: v.dob || "N/A", notes: v.notes || "" }] }), orig ? "Customer updated" : "Customer added")}
      onDelete={(r) => remove("customers", { name: r.name }, (d) => ({ ...d, customers: d.customers.filter((c) => c.name !== r.name) }), "Customer deleted")} />
  );
}

/** The price list is Dr. Gajer's own Google Sheet, read live. Staff see it here but change it there. */
export function JournalPriceList({ data, post, mutate, toast }) {
  const { save, remove } = useOps({ post, mutate, toast });
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const items = data.priceList || [];
  const list = useMemo(() => items.filter((r) => !q || [r.name, r.category, r.unit, r.notes].some((v) => String(v ?? "").toLowerCase().includes(q.toLowerCase()))), [items, q]);
  const unitOptions = [["/each", "/each"], ["/mg", "/mg"], ["/quote", "/quote"]];
  const ownRows = data.inventory || [];
  function exportPriceList() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([toCsv(["Item Name", "Category", "Sold By", "Price"], (data.products || []).map((p) => [p.name, p.category, p.unit, p.price > 0 ? money(p.price) : "Per quote"]))], { type: "text/csv" }));
    a.download = "Pricing_Sheet.csv"; a.click();
  }
  /** Saves one of the journal's own items; a brand-new category is added to the Categories list first, like the old Transaction Journal. */
  async function saveItem(v, orig) {
    const name = String(v.name || "").trim(), category = String(v.category || "").trim();
    if (!name) throw new Error("Give the item a name.");
    const price = num(v.price);
    if (price === null) throw new Error("Price must be a number (use 0 for a per-quote item).");
    let unit = String(v.unit || "/each").trim() || "/each"; if (!unit.startsWith("/")) unit = "/" + unit;
    const cat = category || "General";
    if (!data.categories.includes(cat)) await save("categories", { name: cat }, (d) => ({ ...d, categories: d.categories.includes(cat) ? d.categories : [...d.categories, cat] }), "Category added");
    const row = { name, category: cat, unit, price };
    await save("inventory", { ...row, originalName: orig ? orig.name : undefined },
      (d) => { const inv = d.inventory || []; const next = orig ? inv.map((i) => (i.name === orig.name ? row : i)) : [...inv, row];
        const have = new Set((d.products || []).map((p) => p.name.toLowerCase())); const rest = orig ? (d.products || []).map((p) => (p.source === "journal" && p.name === orig.name ? { ...p, ...row } : p)) : (d.products || []);
        return { ...d, inventory: next, products: orig || have.has(name.toLowerCase()) ? rest : [...rest, { ...row, source: "journal", notes: "" }] }; }, orig ? "Item updated" : "Item added");
  }
  useEffect(() => setPage(0), [q]);
  const shown = list.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  return (
    <div className="grid gap-4">
      <Card eyebrow="Journal" title={`Price list · ${items.length}`} right={<div className="flex items-center gap-2"><SearchBox value={q} onChange={setQ} placeholder="Search…" />{data.priceListUrl && <a href={data.priceListUrl} target="_blank" rel="noreferrer"><Btn kind="ghost">Open Dr. Gajer's sheet</Btn></a>}<Btn kind="ghost" onClick={exportPriceList}><Download size={12} className="inline -mt-0.5 mr-1" />Export</Btn></div>}>
        <div className="text-xs mb-3" style={{ color: C.inkSoft }}>Read live from Dr. Gajer's staff price list. To change a price, edit it in her sheet; it shows up here the next time the app refreshes.</div>
        {data.priceListError && <div className="text-sm mb-3 rounded-lg p-3" style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.clay }}>{data.priceListError}</div>}
        {items.length === 0 && !data.priceListError ? <Empty>The price list is empty.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs" style={{ color: C.inkSoft }}><th className="py-2 pr-3 font-medium">Item</th><th className="pr-3 font-medium">Category</th><th className="pr-3 font-medium">Sold by</th><th className="text-right font-medium">Price</th></tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.name} style={{ borderTop: `1px solid ${C.line}` }}>
                    <td className="py-2 pr-3">{r.name}{r.notes ? <div className="text-xs" style={{ color: C.inkSoft }}>{r.notes}</div> : null}</td>
                    <td className="pr-3" style={{ color: C.inkSoft }}>{r.category}</td>
                    <td className="pr-3" style={{ color: C.inkSoft }}>{r.unit}</td>
                    <td className="text-right tabular-nums">{r.price > 0 ? money(r.price) : "Per quote"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={page} total={list.length} onPage={setPage} />
      </Card>
      <EditableTable eyebrow="Journal" title={`Journal's own items · ${ownRows.length}`} keyField="name" searchable addLabel="Add item" rows={ownRows}
        note="Items kept in the journal's own Inventory tab: peptides priced per quote and older item names. Add, change or remove them here. Prices from Dr. Gajer's sheet above win when the same name is in both."
        csv={{ file: "Journal_Items.csv", upsert: true, headers: ["Item Name", "Category", "Sold By", "Price"], toRow: (r) => [r.name, r.category, r.unit, r.price], fromRow: (c) => (c.length >= 3 && c[0] ? (c.length >= 4 ? { name: c[0], category: c[1], unit: c[2], price: String(c[3]).replace(/[$,]/g, "") || "0" } : { name: c[0], category: c[1], unit: "/each", price: String(c[2]).replace(/[$,]/g, "") || "0" }) : null) }}
        fields={[{ key: "name", label: "Item" }, { key: "category", label: "Category", type: "select", options: [...new Set([...(data.categories || []), ...ownRows.map((r) => r.category).filter(Boolean)])].map((c) => [c, c]), default: (data.categories || [])[0] || "" }, { key: "unit", label: "Sold by", type: "select", options: unitOptions, default: "/each" }, { key: "price", label: "Price ($)", type: "number", format: (v) => (Number(v) > 0 ? money(v) : "Per quote") }]}
        onSave={saveItem}
        onDelete={(r) => remove("inventory", { name: r.name }, (d) => ({ ...d, inventory: (d.inventory || []).filter((i) => i.name !== r.name), products: (d.products || []).filter((p) => !(p.source === "journal" && p.name === r.name)) }), "Item deleted")} />
    </div>
  );
}

export function JournalLists({ data, post, mutate, toast }) {
  const { save, remove } = useOps({ post, mutate, toast });
  const simple = (type, key, title, note) => (
    <EditableTable eyebrow="Journal" title={title} keyField="name" fields={[{ key: "name", label: "Name" }]} rows={data[key].map((name) => ({ name }))} note={note}
      csv={{ file: `${type}_export.csv`, headers: [title.replace(/s$/, "")], toRow: (r) => [r.name], fromRow: (c) => (c[0] ? { name: c[0] } : null) }}
      onSave={(v, orig) => save(type, { name: v.name, originalName: orig ? orig.name : undefined }, (d) => ({ ...d, [key]: orig ? d[key].map((x) => (x === orig.name ? v.name.trim() : x)) : [...d[key], v.name.trim()] }), "Saved")}
      onDelete={(r) => remove(type, { name: r.name }, (d) => ({ ...d, [key]: d[key].filter((x) => x !== r.name) }), "Deleted")} />
  );
  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
      {simple("payments", "payments", "Payment methods", "What staff can choose under “How did they pay?”. Lines paid with “Not Collected” stay highlighted in amber until they are paid.")}
      {simple("categories", "categories", "Categories", "Groups used to organize the price list and the monthly report.")}
      <EditableTable eyebrow="Journal" title="Extra fees" keyField="name" rows={data.addendums} csv={{ file: "addendums_export.csv", headers: ["Addendum Name", "Default Amount"], toRow: (a) => [a.name, Number(a.amount).toFixed(2)], fromRow: (c) => (c[0] ? { name: c[0], amount: String(c[1] || "0").replace(/[$,]/g, "") } : null) }} fields={[{ key: "name", label: "Fee" }, { key: "amount", label: "Amount ($)", type: "number", format: (v) => money(v) }]} note="Fees that can be added to a sale, like a new-patient fee."
        onSave={(v, orig) => { if (num(v.amount) === null) return Promise.reject(new Error("Amount must be a number.")); const row = { name: v.name.trim(), amount: num(v.amount) }; return save("addendums", { ...row, originalName: orig ? orig.name : undefined }, (d) => ({ ...d, addendums: orig ? d.addendums.map((a) => (a.name === orig.name ? row : a)) : [...d.addendums, row] }), "Saved"); }}
        onDelete={(r) => remove("addendums", { name: r.name }, (d) => ({ ...d, addendums: d.addendums.filter((a) => a.name !== r.name) }), "Deleted")} />
      <EditableTable eyebrow="Journal" title="Discounts" keyField="name" rows={data.discounts} csv={{ file: "discounts_export.csv", headers: ["Discount Name", "Type", "Value"], toRow: (d) => [d.name, d.type, d.value], fromRow: (c) => (c[0] ? { name: c[0], type: String(c[1] || "").toLowerCase() === "flat" ? "flat" : "percent", value: String(c[2] || "0").replace(/[$,%]/g, "") } : null) }} fields={[{ key: "name", label: "Discount" }, { key: "type", label: "Type", type: "select", options: [["percent", "Percent off"], ["flat", "Dollars off"]], default: "percent", format: (v) => (v === "flat" ? "Dollars off" : "Percent off") }, { key: "value", label: "Value", type: "number", format: (v, r) => (r.type === "flat" ? money(v) : `${v}%`) }]} note="Named discounts staff can pick when logging a sale."
        onSave={(v, orig) => { if (num(v.value) === null) return Promise.reject(new Error("Value must be a number.")); const row = { name: v.name.trim(), type: v.type, value: num(v.value) }; return save("discounts", { ...row, originalName: orig ? orig.name : undefined }, (d) => ({ ...d, discounts: orig ? d.discounts.map((x) => (x.name === orig.name ? row : x)) : [...d.discounts, row] }), "Saved"); }}
        onDelete={(r) => remove("discounts", { name: r.name }, (d) => ({ ...d, discounts: d.discounts.filter((x) => x.name !== r.name) }), "Deleted")} />
    </div>
  );
}

export function JournalLeads({ authFetch }) {
  const [state, setState] = useState({ loading: true, error: "", leads: [], questions: [] });
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0), [qp, setQp] = useState(0);
  useEffect(() => { authFetch("/journal?type=leads").then((d) => setState({ loading: false, error: "", ...d })).catch((e) => setState((s) => ({ ...s, loading: false, error: e.message }))); }, []); // eslint-disable-line
  useEffect(() => setPage(0), [q]);
  if (state.loading) return <Empty><Loader2 size={14} className="tgp-spin inline mr-2" />Loading…</Empty>;
  if (state.error) return <Card><div className="text-sm" style={{ color: C.clay }}>{state.error}</div></Card>;
  const leads = [...state.leads].reverse().filter((l) => !q || [l.name, l.email, l.phone, l.location].some((v) => String(v).toLowerCase().includes(q.toLowerCase())));
  const questions = [...state.questions].reverse();
  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
      <Card eyebrow="Website" title={`Leads · ${state.leads.length}`} right={<SearchBox value={q} onChange={setQ} placeholder="Search leads…" />}>
        {leads.length === 0 ? <Empty>No leads.</Empty> : leads.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE).map((l, i) => (
          <div key={i} className="py-2" style={{ borderTop: i ? `1px solid ${C.line}` : "none" }}>
            <div className="flex justify-between gap-2 text-sm"><span className="font-medium">{l.name}</span><span className="text-xs" style={{ color: C.inkSoft }}>{String(l.at).split(" ")[0]}</span></div>
            <div className="text-xs" style={{ color: C.inkSoft }}>{[l.email, l.phone, l.location].filter(Boolean).join(" · ")}</div>
          </div>
        ))}
        <Pager page={page} total={leads.length} onPage={setPage} />
      </Card>
      <Card eyebrow="Website chat" title={`Questions it couldn't answer · ${state.questions.length}`}>
        {questions.length === 0 ? <Empty>None.</Empty> : questions.slice(qp * PAGE_SIZE, qp * PAGE_SIZE + PAGE_SIZE).map((x, i) => (
          <div key={i} className="py-2" style={{ borderTop: i ? `1px solid ${C.line}` : "none" }}>
            <div className="text-sm">{x.question}</div>
            <div className="text-xs" style={{ color: C.inkSoft }}>{String(x.at).split(" ")[0]}</div>
          </div>
        ))}
        <Pager page={qp} total={questions.length} onPage={setQp} />
      </Card>
    </div>
  );
}
