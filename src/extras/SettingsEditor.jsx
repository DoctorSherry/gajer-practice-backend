import React, { useEffect, useMemo, useState } from "react";
import { C, FONT_MONO } from "../theme";
import { Card, Btn, Help, Empty } from "./ui";

/** Admin-only: every practice setting, editable here. A change is written to the Settings tab of the App Data sheet. */
function Row({ s, authFetch, onSaved }) {
  const [val, setVal] = useState(s.value);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const dirty = val !== s.value;
  async function save() {
    setBusy(true); setMsg("");
    try { await authFetch("/settingsedit", { method: "POST", body: JSON.stringify({ key: s.key, value: val }) }); setMsg("Saved. It takes effect within a minute."); onSaved(s.key, val); }
    catch (e) { setMsg(e.message); }
    setBusy(false);
  }
  return (
    <div className="py-3" style={{ borderTop: `1px solid ${C.line}` }} data-testid={`setting-${s.key}`}>
      <div className="text-xs" style={{ fontFamily: FONT_MONO, color: C.tealDark }}>{s.key}</div>
      <div className="text-xs mb-1.5" style={{ color: C.inkSoft }}>{s.about}</div>
      <div className="flex items-center gap-2 flex-wrap">
        <input value={val} onChange={(e) => { setVal(e.target.value); setMsg(""); }} onKeyDown={(e) => e.key === "Enter" && dirty && save()} aria-label={`Value of ${s.key}`} className="px-2 py-1.5 rounded-md text-sm flex-1" style={{ border: `1px solid ${C.line}`, background: C.card, minWidth: 220 }} />
        <Btn onClick={save} disabled={busy || !dirty}>{busy ? "Saving…" : "Save"}</Btn>
      </div>
      {msg && <div className="text-xs mt-1" style={{ color: /^Saved/.test(msg) ? C.success : C.clay }} data-testid="setting-msg">{msg}</div>}
    </div>
  );
}

export default function SettingsEditor({ authFetch }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => { let on = true; authFetch("/settingsedit").then((d) => on && setList(d.settings || [])).catch((e) => on && setErr(e.message)); return () => { on = false; }; }, []); // read once when the page opens; eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => { const n = q.trim().toLowerCase(); return (list || []).filter((s) => !n || `${s.key} ${s.about}`.toLowerCase().includes(n)); }, [list, q]);
  return (
    <Card eyebrow="Admin only" title="Practice settings">
      <Help>Change how the app behaves without opening the sheet: alert days, locations, Peptide Ops reminders, the December 10 cut-off and more. Each change is saved to the Settings tab, and a change made in the sheet shows up here too.</Help>
      {err && <div className="text-sm" style={{ color: C.clay }}>{err}</div>}
      {!list && !err && <Empty>Reading the settings…</Empty>}
      {list && (
        <>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search settings, e.g. reminders" aria-label="Search settings" className="px-3 py-2 rounded-lg text-sm w-full mb-2" style={{ border: `1px solid ${C.line}`, background: C.card }} />
          {shown.length === 0 ? <Empty>No setting matches.</Empty> : shown.map((s) => <Row key={s.key} s={s} authFetch={authFetch} onSaved={(k, v) => setList((l) => l.map((x) => (x.key === k ? { ...x, value: v } : x)))} />)}
        </>
      )}
    </Card>
  );
}
