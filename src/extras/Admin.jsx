import React, { useState } from "react";
import { CheckCircle2, AlertTriangle, RefreshCw } from "lucide-react";
import { C } from "../theme";
import { Card, Pill, Btn, PageHeader, Help } from "./ui";
import SettingsEditor from "./SettingsEditor";

// The server sends each unreadable row as: Name (Format, "strength text")
function parseSkipped(text) {
  const m = String(text).match(/^(.*) \(([^,]*), "(.*)"\)$/);
  return m ? { name: m[1], format: m[2], found: m[3] } : { name: String(text), format: "", found: "" };
}

/** Admin-only page: things in the sheets that need a person to fix, in plain words. */
/** One unreadable catalog row: type the strength here and it is written into that cell of the supplier sheet. */
function FixRow({ r, authFetch, onFixed }) {
  const [val, setVal] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function save() {
    setBusy(true); setMsg("");
    try { await authFetch("/catalogfix", { method: "POST", body: JSON.stringify({ name: r.name, format: r.format || "Vial", strength: val }) }); setMsg("Saved to the sheet."); onFixed && onFixed(); }
    catch (e) { setMsg(e.message); }
    setBusy(false);
  }
  return (
    <tr style={{ borderTop: `1px solid ${C.line}` }}>
      <td className="py-2.5 pr-3 font-medium">{r.name}</td>
      <td className="py-2.5 pr-3">{r.format ? <Pill>{r.format}</Pill> : null}</td>
      <td className="py-2.5 pr-3" style={{ color: C.inkSoft }}>{r.found && r.found !== "—" ? `"${r.found}"` : "empty"}</td>
      {authFetch && (
        <td className="py-2">
          <div className="flex items-center gap-2 flex-wrap">
            <input value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && val.trim() && save()} placeholder="e.g. 10mg" aria-label={`Strength for ${r.name}`} className="px-2 py-1.5 rounded-md text-sm" style={{ border: `1px solid ${C.line}`, width: 110, background: C.card }} />
            <Btn onClick={save} disabled={busy || !val.trim()}>{busy ? "Saving…" : "Save to sheet"}</Btn>
          </div>
          {msg && <div className="text-xs mt-1" style={{ color: /^Saved/.test(msg) ? C.success : C.clay }} data-testid="fix-msg">{msg}</div>}
        </td>
      )}
    </tr>
  );
}

export default function Admin({ skipped = [], pensError, strikerError, warnings = [], configError, catalogError, loading, onRecheck, authFetch }) {
  const rows = skipped.map(parseSkipped);
  const supplierProblems = [
    pensError && `The "Pens" tab could not be read: ${pensError}`,
    strikerError && `A Striker tab could not be read: ${strikerError}`,
  ].filter(Boolean);
  const settingProblems = [...warnings, configError && `Practice settings: ${configError}`].filter(Boolean);
  const allClear = !rows.length && !supplierProblems.length && !settingProblems.length && !catalogError;

  return (
    <div className="flex flex-col gap-4 tgp-tab-content">
      <PageHeader
        eyebrow="Admin only"
        title="Data checks"
        help="Problems the app found in your spreadsheets. Only admins see this page. Fix them in the sheet, then tap Check again."
        right={<Btn kind="ghost" onClick={onRecheck} title="Read the sheets again"><RefreshCw size={12} /> {loading ? "Checking…" : "Check again"}</Btn>}
      />

      {allClear && (
        <Card>
          <div className="flex items-center gap-3">
            <CheckCircle2 size={22} color={C.success} />
            <div>
              <div className="font-semibold" style={{ color: C.ink }}>Everything in the sheets was read correctly</div>
              <div className="text-sm" style={{ color: C.inkSoft }}>No catalog rows are being skipped and every tab loaded.</div>
            </div>
          </div>
        </Card>
      )}

      {catalogError && (
        <Card eyebrow="Catalog" title="The live catalog could not be loaded">
          <div className="text-sm" style={{ color: C.clay }}>{catalogError}</div>
        </Card>
      )}

      {rows.length > 0 && (
        <Card eyebrow="Peptide catalog" title={`${rows.length} product${rows.length === 1 ? "" : "s"} hidden from doctors`}>
          <Help>These rows have a name and a price but the Strength column could not be read as milligrams, so doctors can't quote them. Type the strength as a number with mg (for example "10mg") in the box and tap Save to sheet. It is written into the catalog sheet for you. You can also fix it in the sheet itself and tap Check again.</Help>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-left" style={{ color: C.inkSoft }}>
                  <th className="py-2 pr-3 font-medium">Product</th>
                  <th className="py-2 pr-3 font-medium">Type</th>
                  <th className="py-2 pr-3 font-medium">What the Strength cell says now</th>
                  {authFetch && <th className="py-2 font-medium">Correct strength</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => <FixRow key={`${r.name}|${r.format}|${i}`} r={r} authFetch={authFetch} onFixed={onRecheck} />)}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {supplierProblems.length > 0 && (
        <Card eyebrow="Supplier tabs" title="A supplier tab could not be read">
          <div className="flex flex-col gap-2">
            {supplierProblems.map((p, i) => <div key={i} className="flex items-start gap-2 text-sm"><AlertTriangle size={15} color={C.amber} className="mt-0.5 shrink-0" /> {p}</div>)}
          </div>
        </Card>
      )}

      {settingProblems.length > 0 && (
        <Card eyebrow="Settings" title="Something in the settings needs a look">
          <div className="flex flex-col gap-2">
            {settingProblems.map((p, i) => <div key={i} className="flex items-start gap-2 text-sm"><AlertTriangle size={15} color={C.amber} className="mt-0.5 shrink-0" /> {p}</div>)}
          </div>
        </Card>
      )}

      <div className="text-xs" style={{ color: C.inkSoft }}>Who sees this page: the emails listed in the admin_emails row of the Settings tab in the App Data sheet.</div>
      {authFetch && <SettingsEditor authFetch={authFetch} />}
    </div>
  );
}
