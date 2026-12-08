import React from "react";
import { C, FONT_DISPLAY, FONT_MONO } from "../theme";

export function Card({ title, eyebrow, right, children, className = "", pad = "p-4" }) {
  return (
    <div className={`rounded-xl ${pad} ${className}`} style={{ background: C.card, border: `1px solid ${C.line}` }}>
      {(title || eyebrow || right) && (
        <div className="flex items-end justify-between mb-3 gap-2">
          <div>
            {eyebrow && <div className="text-xs uppercase mb-0.5" style={{ color: C.amber, letterSpacing: "0.08em" }}>{eyebrow}</div>}
            {title && <div className="text-base font-semibold" style={{ color: C.ink, fontFamily: FONT_DISPLAY }}>{title}</div>}
          </div>
          {right}
        </div>
      )}
      {children}
    </div>
  );
}

export function Kpi({ label, value, hint, tone = "ink", onClick }) {
  const color = { ink: C.ink, warn: C.amber, bad: C.clay, good: C.success }[tone] || C.ink;
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className="text-left rounded-xl p-3" style={{ background: C.card, border: `1px solid ${C.line}`, cursor: onClick ? "pointer" : "default" }}>
      <div className="text-xs mb-1" style={{ color: C.inkSoft }}>{label}</div>
      <div className="text-2xl font-semibold" style={{ color, fontFamily: FONT_MONO }}>{value}</div>
      {hint && <div className="text-xs mt-1" style={{ color: C.inkSoft }}>{hint}</div>}
    </Tag>
  );
}

export function Pill({ children, tone = "grey" }) {
  const t = {
    grey: [C.tealSoft, C.tealDark], amber: [C.amberSoft, C.amber], red: [C.claySoft, C.clay], green: [C.successSoft, C.success],
  }[tone];
  return <span className="text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap" style={{ background: t[0], color: t[1] }}>{children}</span>;
}

export function Empty({ children }) {
  return <div className="text-sm py-6 text-center" style={{ color: C.inkSoft }}>{children}</div>;
}

export function Btn({ children, onClick, disabled, kind = "primary", small = true, title }) {
  const styles = {
    primary: { background: C.teal, color: "white", border: `1px solid ${C.teal}` },
    good: { background: C.success, color: "white", border: `1px solid ${C.success}` },
    ghost: { background: "transparent", color: C.tealDark, border: `1px solid ${C.line}` },
  }[kind];
  return (
    <button title={title} onClick={onClick} disabled={disabled} className={`${small ? "text-xs px-2.5 py-1.5" : "text-sm px-3 py-2"} rounded-md font-medium disabled:opacity-40`} style={styles}>
      {children}
    </button>
  );
}

export function SearchBox({ value, onChange, placeholder }) {
  return (
    <input
      value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder || "Search…"}
      className="px-3 py-1.5 rounded-md text-sm outline-none w-full sm:w-64" style={{ border: `1px solid ${C.line}`, background: C.card, color: C.ink }}
    />
  );
}

/** A row of small overview numbers shown at the top of a screen. items: [{label, value, hint, tone}] */
export function Strip({ items }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {items.map((i) => <Kpi key={i.label} label={i.label} value={i.value} hint={i.hint} tone={i.tone} />)}
    </div>
  );
}
