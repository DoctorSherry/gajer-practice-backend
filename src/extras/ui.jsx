import React from "react";
import { C, FONT_DISPLAY, FONT_MONO } from "../theme";
import { Ring } from "./charts";

const SHADOW = "0 1px 2px rgba(30,27,23,0.04), 0 4px 14px rgba(30,27,23,0.04)";

export function Card({ title, eyebrow, right, children, className = "", pad = "p-5" }) {
  return (
    <div className={`rounded-2xl ${pad} ${className}`} style={{ background: C.card, border: `1px solid ${C.line}`, boxShadow: SHADOW, minWidth: 0 }}>
      {(title || eyebrow || right) && (
        <div className="flex items-end justify-between mb-4 gap-2">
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

const TONE_DOT = { ink: null, warn: "#A9781F", bad: "#B5715C", good: "#1B7A5A" };

/** A headline number. delta: { text, tone: "good" | "bad" | "flat" } · spark: array of numbers · hero: big lead number (use once per screen). */
export function Kpi({ label, value, hint, tone = "ink", onClick, delta, spark, hero, icon: Icon, children, className = "" }) {
  const Tag = onClick ? "button" : "div";
  const dot = TONE_DOT[tone];
  const chip = delta && {
    good: { bg: C.successSoft, fg: C.success },
    bad: { bg: C.claySoft, fg: "#8E4A37" },
    flat: { bg: C.tealSoft, fg: C.inkSoft },
  }[delta.tone || "flat"];
  return (
    <Tag onClick={onClick} className={`text-left rounded-2xl p-4 flex flex-col justify-between ${className} ${onClick ? "hover:shadow-md transition-shadow" : ""}`} style={{ background: C.card, border: `1px solid ${C.line}`, boxShadow: SHADOW, cursor: onClick ? "pointer" : "default", minHeight: hero ? 150 : 108 }}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs" style={{ color: C.inkSoft }}>
          {dot && <span style={{ width: 7, height: 7, borderRadius: "50%", background: dot, display: "inline-block" }} />}
          {label}
        </div>
        {Icon && <span className="inline-flex items-center justify-center rounded-full" style={{ width: 28, height: 28, background: "#F6EFDC", color: "#A9781F" }}><Icon size={14} /></span>}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-2 mt-2">
        <div>
          <div style={{ color: C.ink, fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: hero ? 48 : 26, lineHeight: 1.05, letterSpacing: "-0.01em" }}>{value}</div>
          {(chip || hint) && (
            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
              {chip && <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ background: chip.bg, color: chip.fg, whiteSpace: "nowrap" }}>{delta.text}</span>}
              {hint && <span className="text-xs" style={{ color: C.inkSoft }}>{hint}</span>}
            </div>
          )}
        </div>
        {spark}
      </div>
      {children}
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

/** Small row action (Edit, Copy, Refund, Delete) drawn as a real button so it is easy to see and to tap. */
export function ActBtn({ children, onClick, danger = false, title }) {
  return (
    <button type="button" title={title} onClick={onClick} className="inline-flex items-center text-xs font-medium px-2.5 py-1 rounded-md mr-1.5 last:mr-0 whitespace-nowrap"
      style={{ border: `1px solid ${danger ? C.clay : C.line}`, color: danger ? C.clay : C.tealDark, background: C.card }}>
      {children}
    </button>
  );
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
      {items.map((i) => <Kpi key={i.label} label={i.label} value={i.value} hint={i.hint} tone={i.tone} icon={i.icon} />)}
    </div>
  );
}

/** The top of a screen: what it is, and in one plain sentence what it is for. */
export function PageHeader({ eyebrow, title, help, right }) {
  return (
    <div className="flex items-end justify-between flex-wrap gap-2">
      <div>
        {eyebrow && <div className="text-xs uppercase" style={{ color: C.amber, letterSpacing: "0.08em" }}>{eyebrow}</div>}
        <div className="text-2xl font-semibold" style={{ fontFamily: FONT_DISPLAY, color: C.ink }}>{title}</div>
        {help && <div className="text-sm mt-0.5" style={{ color: C.inkSoft, maxWidth: 640 }}>{help}</div>}
      </div>
      {right}
    </div>
  );
}

/** A one-line plain-language note under a card title. */
export function Help({ children }) {
  return <div className="text-xs -mt-2 mb-3" style={{ color: C.inkSoft }}>{children}</div>;
}

/** A summary tile with a ring: ring on the left, the plain-language numbers on the right. segs/center feed <Ring/>. */
export function RingKpi({ label, right, segs, center, value, hint, legend, tone = "ink", onClick, size = 72, font = 19 }) {
  const Tag = onClick ? "button" : "div";
  const color = { ink: C.ink, bad: "#A8553E", warn: "#8A5F12", good: "#146B4C" }[tone] || C.ink;
  return (
    <Tag onClick={onClick} className={`text-left rounded-2xl p-4 flex flex-col justify-between gap-2 ${onClick ? "hover:shadow-md transition-shadow" : ""}`} style={{ background: C.card, border: `1px solid ${C.line}`, boxShadow: SHADOW, cursor: onClick ? "pointer" : "default", minHeight: 128, minWidth: 0 }}>
      <div className="flex items-center justify-between text-sm" style={{ color: C.inkSoft, fontWeight: 500 }}><span>{label}</span>{right}</div>
      <div className="flex items-center gap-4">
        <Ring segs={segs} center={center} size={size} font={font} stroke={9} />
        <div className="min-w-0">
          {value !== undefined && <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 24, lineHeight: 1.1, color: C.ink }}>{value}</div>}
          {hint && <div className="text-xs mt-0.5" style={{ color: tone === "ink" ? C.inkSoft : color, fontWeight: tone === "ink" ? 400 : 600 }}>{hint}</div>}
          {legend}
        </div>
      </div>
    </Tag>
  );
}

/** A small row of choices (like "This month / 30 days / All time"). options: [[key, label], ...] */
export function Chips({ options, value, onChange, label }) {
  // A visible tab bar: a white tray with a border, dark text on every choice, and a solid green pill on the one that is open.
  return (
    <div className="inline-flex gap-1 flex-wrap p-1 rounded-2xl max-w-full" role="group" aria-label={label} style={{ background: C.card, border: `1px solid ${C.line}`, boxShadow: "0 1px 2px rgba(30,27,23,0.06)" }}>
      {options.map(([key, text]) => {
        const on = value === key;
        return (
          <button key={key} type="button" onClick={() => onChange(key)} aria-pressed={on} className="px-3.5 py-1.5 rounded-xl text-[13px] font-semibold"
            style={{ background: on ? C.forest : "transparent", color: on ? "white" : C.ink, boxShadow: on ? "0 1px 3px rgba(21,57,47,0.35)" : "none" }}>{text}</button>
        );
      })}
    </div>
  );
}


export const PAGE_SIZE = 20;
/** Previous / Next controls for long lists. Shows nothing when everything fits on one page. */
export function Pager({ page, total, onPage, size = PAGE_SIZE }) {
  if (total <= size) return null;
  const pages = Math.ceil(total / size);
  const from = page * size + 1, to = Math.min(total, page * size + size);
  const btn = (disabled) => ({ border: `1px solid ${C.line}`, color: C.tealDark, background: "transparent", opacity: disabled ? 0.4 : 1, cursor: disabled ? "default" : "pointer" });
  return (
    <div className="mt-3 flex items-center justify-between gap-2 flex-wrap text-xs" style={{ color: C.inkSoft }}>
      <span>Showing {from}–{to} of {total}</span>
      <span className="flex items-center gap-2">
        <button type="button" disabled={page === 0} onClick={() => onPage(page - 1)} className="px-3 py-1.5 rounded-md" style={btn(page === 0)}>Previous</button>
        <span>Page {page + 1} of {pages}</span>
        <button type="button" disabled={page >= pages - 1} onClick={() => onPage(page + 1)} className="px-3 py-1.5 rounded-md" style={btn(page >= pages - 1)}>Next</button>
      </span>
    </div>
  );
}
