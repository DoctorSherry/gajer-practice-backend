import React, { useState } from "react";
import { C, FONT_MONO, FONT_DISPLAY } from "../theme";

/* Small, dependency-free chart pieces shared by Home and Insights.
   Marks follow one spec: thin bars with a rounded data end, hairline recessive gridlines, the current period in the
   accent and earlier periods in a soft step of the same hue, a hover tooltip on every mark, selective labels. */

export const GOLD = { strong: "#A9781F", soft: "#DCC48E", wash: "#F6EFDC", track: "#F1EBDD" };
// One-hue ramp, light -> dark, for ordered stages (a purchase moving through the office).
export const GOLD_RAMP = ["#E9DAB3", "#DDC58E", "#CEAA66", "#BC8F47", "#A9781F", "#80590F"];

/** Round an axis maximum up to a clean number and return evenly spaced ticks. */
export function niceScale(max, steps = 4) {
  if (!(max > 0)) return { top: 1, ticks: [0, 1] };
  const raw = max / steps;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = 0; v <= top + step / 1000; v += step) ticks.push(Math.round(v * 100) / 100);
  return { top, ticks };
}
const compact = (v) => (v >= 10000 ? `${Math.round(v / 1000)}K` : v >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 0 }) : String(Math.round(v)));

/** A bar whose top corners are rounded and whose base sits square on the baseline. */
function barPath(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h);
  if (h <= 0) return "";
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

/**
 * Column chart over time.  items: [{ key, label, value, detail? }]
 * Hovering (or keyboard-focusing) a column shows its full value; the last column is the accent.
 */
export function ColumnChart({ items, fmt, ariaLabel, height = 190 }) {
  const [hover, setHover] = useState(null);
  const W = 620, padL = 44, padR = 8, padT = 14, padB = 26;
  const H = height;
  const max = Math.max(0, ...items.map((i) => i.value));
  const { top, ticks } = niceScale(max, 4);
  const slot = (W - padL - padR) / Math.max(items.length, 1);
  const bw = Math.min(24, slot * 0.6);
  const y = (v) => padT + (H - padT - padB) * (1 - v / top);
  const maxIdx = items.findIndex((i) => i.value === max && max > 0);
  const lastIdx = items.length - 1;
  const hv = hover === null ? null : items[hover];
  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} style={{ width: "100%", height: "auto", display: "block" }}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke={C.line} strokeWidth="1" />
            <text x={padL - 8} y={y(t) + 3} textAnchor="end" fontSize="10" fill={C.inkSoft} style={{ fontFamily: FONT_MONO }}>{compact(t)}</text>
          </g>
        ))}
        {items.map((it, i) => {
          const cx = padL + slot * i + slot / 2;
          const h = Math.max(0, (H - padT - padB) * (it.value / top));
          const isLast = i === lastIdx;
          const active = hover === i;
          return (
            <g key={it.key ?? i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0} role="img" aria-label={`${it.label}: ${fmt(it.value)}`} style={{ outline: "none", cursor: "default" }}>
              <rect x={padL + slot * i} y={padT} width={slot} height={H - padT - padB} fill="transparent" />
              {it.value > 0 && <path d={barPath(cx - bw / 2, y(it.value), bw, h, 4)} fill={isLast || active ? GOLD.strong : GOLD.soft} />}
              {it.value === 0 && <rect x={cx - bw / 2} y={H - padB - 2} width={bw} height={2} rx="1" fill={C.line} />}
              {(i === maxIdx || isLast) && it.value > 0 && (
                <text x={cx} y={y(it.value) - 6} textAnchor="middle" fontSize="10" fontWeight="600" fill={C.ink} style={{ fontFamily: FONT_MONO }}>{compact(it.value)}</text>
              )}
              <text x={cx} y={H - 8} textAnchor="middle" fontSize="10" fill={isLast ? C.ink : C.inkSoft} fontWeight={isLast ? 600 : 400}>{it.label}</text>
            </g>
          );
        })}
      </svg>
      {hv && (
        <div style={{ position: "absolute", left: `${((padL + slot * hover + slot / 2) / W) * 100}%`, top: 0, transform: "translate(-50%, -4px)", pointerEvents: "none", background: C.ink, color: "white", borderRadius: 8, padding: "6px 10px", fontSize: 12, whiteSpace: "nowrap", boxShadow: "0 6px 16px rgba(30,27,23,0.25)", zIndex: 5 }}>
          <div style={{ opacity: 0.7 }}>{hv.detail || hv.label}</div>
          <div style={{ fontFamily: FONT_MONO, fontWeight: 600 }}>{fmt(hv.value)}</div>
        </div>
      )}
    </div>
  );
}

/** Horizontal bars for a ranked list: name, thin rounded bar, value at the tip. rows: [{ name, value, note? }] */
export function RankBars({ rows, fmt, empty = "Nothing yet." }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <div className="text-sm py-4 text-center" style={{ color: C.inkSoft }}>{empty}</div>;
  return (
    <div className="flex flex-col gap-3">
      {rows.map((r, i) => (
        <div key={r.name} title={`${r.name}: ${fmt(r.value)}${r.note ? ` · ${r.note}` : ""}`}>
          <div className="flex items-baseline justify-between gap-3 text-sm mb-1">
            <span className="truncate" style={{ color: C.ink }}>{r.name}</span>
            <span className="shrink-0" style={{ fontFamily: FONT_MONO, color: C.ink, fontWeight: 600 }}>{fmt(r.value)}{r.note && <span style={{ color: C.inkSoft, fontWeight: 400 }}> · {r.note}</span>}</span>
          </div>
          <div style={{ background: GOLD.track, height: 8, borderRadius: 4 }}>
            <div style={{ width: `${Math.max((r.value / max) * 100, r.value > 0 ? 2 : 0)}%`, height: 8, borderRadius: 4, background: i === 0 ? GOLD.strong : GOLD.soft }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Stages in order, each with its count and the share of the previous stage that made it through. */
export function Stages({ stages }) {
  const max = Math.max(1, ...stages.map((s) => s.count));
  return (
    <div className="flex flex-col gap-2.5">
      {stages.map((s, i) => {
        const prev = i > 0 ? stages[i - 1].count : null;
        const through = prev && i >= 2 ? Math.round((s.count / prev) * 100) : null;
        return (
          <div key={s.label} title={`${s.label}: ${s.count}`}>
            <div className="flex items-baseline justify-between text-sm mb-1">
              <span style={{ color: C.ink }}>{s.label}</span>
              <span style={{ fontFamily: FONT_MONO, fontWeight: 600, color: C.ink }}>
                {s.count}
                {through !== null && <span style={{ color: C.inkSoft, fontWeight: 400, fontSize: 11 }}> · {through}% of previous</span>}
              </span>
            </div>
            <div style={{ background: GOLD.track, height: 10, borderRadius: 5 }}>
              <div style={{ width: `${Math.max((s.count / max) * 100, s.count > 0 ? 3 : 0)}%`, height: 10, borderRadius: 5, background: GOLD_RAMP[Math.min(i, GOLD_RAMP.length - 1)] }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** A tiny trend line for a headline number. values: numbers, oldest first. */
export function Sparkline({ values, width = 84, height = 26 }) {
  if (!values || values.length < 2) return null;
  const max = Math.max(...values), min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [2 + (i * (width - 4)) / (values.length - 1), height - 4 - ((v - min) / span) * (height - 8)]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <path d={d} fill="none" stroke={GOLD.soft} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="3.5" fill={GOLD.strong} stroke={C.card} strokeWidth="2" />
    </svg>
  );
}

/** A thin meter, e.g. conversion or on-time rate. value is 0..1. */
export function Meter({ value, tone = "gold", width = 90 }) {
  const v = Math.max(0, Math.min(1, value || 0));
  const fill = tone === "bad" ? C.clay : tone === "good" ? C.success : GOLD.strong;
  return (
    <div style={{ width, height: 6, borderRadius: 3, background: GOLD.track }} role="img" aria-label={`${Math.round(v * 100)}%`}>
      <div style={{ width: `${v * 100}%`, height: 6, borderRadius: 3, background: fill, minWidth: v > 0 ? 3 : 0 }} />
    </div>
  );
}

export function Initials({ name }) {
  const t = String(name || "?").replace(/\b(dr|mr|mrs|ms)\.?\s/i, "").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return <span className="inline-flex items-center justify-center rounded-full shrink-0" style={{ width: 28, height: 28, background: GOLD.wash, color: GOLD.strong, fontSize: 11, fontWeight: 600, fontFamily: FONT_DISPLAY }}>{t}</span>;
}
