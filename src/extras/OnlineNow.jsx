import React, { useEffect, useRef, useState } from "react";
import { C } from "../theme";

/* "Who is online": while this tab is open and visible, check in with the app about once a minute (the
   number of seconds comes from the Settings tab) and show a small chip with the names of everyone seen
   recently. It is best effort: if a check-in fails, nothing is shown and nobody is bothered. */
const initials = (n) => String(n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

export default function OnlineNow({ authFetch, everySeconds, myEmail }) {
  const [online, setOnline] = useState([]);
  const [open, setOpen] = useState(false);
  const root = useRef(null);

  useEffect(() => {
    if (!everySeconds) return undefined;
    let stopped = false;
    const ping = async () => {
      if (document.hidden) return; // a background tab is not really "here"
      try {
        const d = await authFetch("/presence", { method: "POST", body: "{}" });
        if (!stopped && d && d.enabled) setOnline(d.online || []);
      } catch { /* presence is best effort */ }
    };
    ping();
    const timer = setInterval(ping, everySeconds * 1000);
    const onVisible = () => { if (!document.hidden) ping(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [everySeconds]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (root.current && !root.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  if (!everySeconds || online.length === 0) return null;
  return (
    <div ref={root} data-testid="online-now" style={{ position: "relative", marginBottom: 8 }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`${online.length} online. Show who`}
        style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "6px 10px", borderRadius: 999, background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.18)", color: "#fff", fontSize: 12, cursor: "pointer" }}>
        <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: "#6FD6A4", boxShadow: "0 0 0 3px rgba(111,214,164,0.25)" }} />
        <span style={{ fontWeight: 600 }}>{online.length} online</span>
        <span aria-hidden="true" style={{ display: "flex", marginLeft: "auto" }}>
          {online.slice(0, 4).map((p, i) => (
            <span key={p.email} style={{ width: 20, height: 20, marginLeft: i ? -6 : 0, borderRadius: "50%", background: C.amber, color: "#15392F", fontSize: 9, fontWeight: 700, display: "grid", placeItems: "center", border: "1.5px solid #15392F" }}>{initials(p.name)}</span>
          ))}
        </span>
      </button>
      {open && (
        <div role="dialog" aria-label="Who is online" style={{ position: "absolute", left: 0, right: 0, bottom: "calc(100% + 6px)", zIndex: 30, background: "#fff", color: "#1c2b26", borderRadius: 12, padding: 10, boxShadow: "0 8px 30px rgba(0,0,0,0.25)", fontSize: 12 }}>
          <div style={{ fontSize: 10, letterSpacing: "0.1em", textTransform: "uppercase", opacity: 0.6, marginBottom: 6 }}>Online now</div>
          {online.map((p) => (
            <div key={p.email} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "4px 0" }}>
              <span>{p.name}{p.email === myEmail ? " (you)" : ""}</span>
              <span style={{ opacity: 0.55 }}>{p.secondsAgo < 100 ? "active now" : `${Math.round(p.secondsAgo / 60)} min ago`}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
