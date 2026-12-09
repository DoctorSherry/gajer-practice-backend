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
export function ColumnChart({ items, fmt, ariaLabel, height = 190, cats = false, strong = null, soft = null, onPick = null }) {
  const [hover, setHover] = useState(null);
    const W = cats ? 400 : 620, padL = 44, padR = 8, padT = 18;
  const H = height;
  const max = Math.max(0, ...items.map((i) => i.value));
  const { top, ticks } = niceScale(max, 4);
  const slot = (W - padL - padR) / Math.max(items.length, 1);
  const bw = Math.min(cats ? 54 : 24, slot * 0.6);
  const cStrong = strong || GOLD.strong, cSoft = soft || GOLD.soft;
  const trim = (t) => (t.length > maxCh ? `${t.slice(0, maxCh - 1)}…` : t);

  const maxCh = slot > 90 ? 14 : 11;
  const wrapLabel = (raw) => {
    const t = String(raw);
    if (t.includes("\n")) return t.split("\n").slice(0, 2);
    if (t.length <= maxCh) return [t];
    const words = t.split(/\s+/); let a = "", k = 0;
    while (k < words.length && (a ? a + " " + words[k] : words[k]).length <= maxCh) { a = a ? a + " " + words[k] : words[k]; k++; }
    if (!a) return [t];
    return [a, words.slice(k).join(" ")].filter(Boolean);
  };
  const lineSets = cats ? items.map((it) => wrapLabel(it.label)) : [];
  const twoLine = lineSets.some((l) => l.length > 1);
  const padB = twoLine ? 40 : 28;  const y = (v) => padT + (H - padT - padB) * (1 - v / top);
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
          const isLast = cats ? i === maxIdx : i === lastIdx;
          const active = hover === i;
          return (
            <g key={it.key ?? i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0} role={onPick ? "button" : "img"} aria-label={`${it.label}: ${fmt(it.value)}`} onClick={onPick ? () => onPick(it) : undefined} onKeyDown={onPick ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(it); } } : undefined} style={{ outline: "none", cursor: onPick ? "pointer" : "default" }}>
              <rect x={padL + slot * i} y={padT} width={slot} height={H - padT - padB} fill="transparent" />
              {it.value > 0 && <path d={barPath(cx - bw / 2, y(it.value), bw, h, 4)} fill={isLast || active ? cStrong : cSoft} />}
              {it.value === 0 && <rect x={cx - bw / 2} y={H - padB - 2} width={bw} height={2} rx="1" fill={C.line} />}
              {(cats || i === maxIdx || isLast) && it.value > 0 && (
                <text x={cx} y={y(it.value) - 6} textAnchor="middle" fontSize="10" fontWeight="600" fill={C.ink} style={{ fontFamily: FONT_MONO }}>{compact(it.value)}</text>
              )}
              {cats
                ? lineSets[i].map((ln, k, arr) => (
                    <text key={k} x={cx} y={H - 8 - (arr.length - 1 - k) * 12} textAnchor="middle" fontSize="10" fill={isLast ? C.ink : C.inkSoft} fontWeight={isLast ? 600 : 400}>{trim(ln)}</text>
                  ))
                : <text x={cx} y={H - 8} textAnchor="middle" fontSize="10" fill={isLast ? C.ink : C.inkSoft} fontWeight={isLast ? 600 : 400}>{it.label}</text>}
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
export function RankBars({ rows, fmt, empty = "Nothing yet.", onPick = null, activeName = null }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <div className="text-sm py-4 text-center" style={{ color: C.inkSoft }}>{empty}</div>;
  return (
    <div className="flex flex-col gap-3">
      {rows.map((r, i) => (
        <div key={r.name} title={`${r.name}: ${fmt(r.value)}${r.note ? ` · ${r.note}` : ""}${onPick ? " · click to see the sales" : ""}`} role={onPick ? "button" : undefined} tabIndex={onPick ? 0 : undefined} onClick={onPick ? () => onPick(r) : undefined} onKeyDown={onPick ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(r); } } : undefined} className={onPick ? "rounded-lg px-2 py-1 -mx-2 cursor-pointer hover:bg-black/5" : ""} style={activeName === r.name ? { background: "#E3EFEA" } : undefined}>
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

/* ---------- Mixed-chart pieces (rings, area line, donut, funnel, day dots) ---------- */

// Brand chart colours, in a fixed order so a category keeps its colour: gold, green, charcoal, light gold, blush, sage.
export const BRAND_SERIES = ["#A9781F", "#1B7A5A", "#3A352E", "#D4B26A", "#B5715C", "#8DBBA8"];
const TRACK = "#EFE9DC";

/** A ring made of one or more segments. segs: [{ frac: 0..1, color }]; centre text is large, optional small label under it. */
export function Ring({ segs, center, sub, size = 76, stroke = 9, font = 18, label }) {
  const r = (size - stroke) / 2 - 1;
  const c = size / 2;
  const circ = 2 * Math.PI * r;
  let off = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label || `${center} ${sub || ""}`.trim()} style={{ flex: "none" }}>
      <circle cx={c} cy={c} r={r} fill="none" stroke={TRACK} strokeWidth={stroke} />
      {segs.filter((s) => s.frac > 0).map((s, i) => {
        const d = Math.min(1, s.frac) * circ;
        const el = <circle key={i} cx={c} cy={c} r={r} fill="none" stroke={s.color} strokeWidth={stroke} strokeDasharray={`${Math.max(d - (segs.length > 1 ? 1.5 : 0), 0.1)} ${circ}`} strokeDashoffset={-off} transform={`rotate(-90 ${c} ${c})`} strokeLinecap="butt" />;
        off += d;
        return el;
      })}
      <text x={c} y={c + (sub ? -1 : font * 0.36)} textAnchor="middle" fontSize={font} fontWeight="700" fill={C.ink} fontFamily={FONT_DISPLAY}>{center}</text>
      {sub && <text x={c} y={c + font * 0.9} textAnchor="middle" fontSize="10" fill={C.inkSoft}>{sub}</text>}
    </svg>
  );
}

/** Smooth area line over time. items: [{ label, value, detail? }]. The last point is the "now" marker with a value bubble. */
export function AreaChart({ items, fmt, ariaLabel, height = 180, onPick = null }) {
  const [hover, setHover] = useState(null);
  if (!items.length) return <div className="text-sm" style={{ color: C.inkSoft }}>Nothing to show yet.</div>;
  const W = 560, padL = 10, padR = 14, top = 28, base = height - 30;
  const max = Math.max(1, ...items.map((i) => i.value));
  const { top: niceMax } = niceScale(max, 3);
  const x = (i) => (items.length === 1 ? W / 2 : padL + (i * (W - padL - padR)) / (items.length - 1));
  const y = (v) => base - (v / niceMax) * (base - top);
  const pts = items.map((it, i) => [x(i), y(it.value)]);
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], dx = (x1 - x0) / 2;
    d += ` C${(x0 + dx).toFixed(1)},${y0.toFixed(1)} ${(x1 - dx).toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  const area = `${d} L${pts[pts.length - 1][0].toFixed(1)},${base} L${pts[0][0].toFixed(1)},${base}Z`;
  const gid = `area-${Math.abs(items.length * 7 + Math.round(max))}`;
  const showEvery = Math.ceil(items.length / 9);
  const last = pts[pts.length - 1];
  const cur = hover !== null ? hover : items.length - 1;
  return (
    <svg viewBox={`0 0 ${W} ${height}`} width="100%" height={height} role="img" aria-label={ariaLabel} style={{ display: "block", overflow: "visible" }} onMouseLeave={() => setHover(null)}>
      <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#A9781F" stopOpacity=".30" /><stop offset="1" stopColor="#A9781F" stopOpacity="0" /></linearGradient></defs>
      {[0, 0.5, 1].map((f, i) => <line key={i} x1="0" x2={W} y1={base - f * (base - top)} y2={base - f * (base - top)} stroke={i === 0 ? C.line : TRACK} strokeDasharray={i === 0 ? undefined : "3 5"} />)}
      <path d={area} fill={`url(#${gid})`} />
      <path d={d} fill="none" stroke="#A9781F" strokeWidth="3" strokeLinecap="round" />
      {pts.map(([px, py], i) => i === pts.length - 1 ? null : <circle key={i} cx={px} cy={py} r="3.5" fill="#fff" stroke="#A9781F" strokeWidth="2" />)}
      <circle cx={last[0]} cy={last[1]} r="7" fill="#A9781F" stroke="#fff" strokeWidth="3" />
      {items.map((it, i) => (
        <g key={i}>
          <rect x={x(i) - (W / items.length) / 2} y="0" width={W / items.length} height={height} fill="transparent" style={{ cursor: onPick ? "pointer" : "default" }} onClick={onPick ? () => onPick(it) : undefined} onMouseEnter={() => setHover(i)}><title>{`${it.detail || it.label}: ${fmt ? fmt(it.value) : it.value}`}</title></rect>
          {(i % showEvery === 0 || i === items.length - 1) && <text x={x(i)} y={height - 8} textAnchor="middle" fontSize="11" fill={i === cur ? C.ink : C.inkSoft} fontWeight={i === cur ? 700 : 400}>{it.label}</text>}
        </g>
      ))}
      <g transform={`translate(${Math.min(Math.max(pts[cur][0] - 26, 0), W - 52)},${Math.max(pts[cur][1] - 34, 0)})`} pointerEvents="none">
        <rect width="52" height="22" rx="8" fill="#3A352E" />
        <text x="26" y="15" textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">{fmt ? fmt(items[cur].value) : items[cur].value}</text>
      </g>
    </svg>
  );
}

/** Donut with a plain legend beside it. rows: [{ name, value, note? }]; the biggest 4 get brand colours, the rest fold into "Everything else". */
export function DonutLegend({ rows, fmt, centerLabel = "paid", empty = "Nothing yet." }) {
  const clean = rows.filter((r) => r.value > 0);
  if (!clean.length) return <div className="text-sm" style={{ color: C.inkSoft }}>{empty}</div>;
  const head = clean.slice(0, 4);
  const rest = clean.slice(4).reduce((n, r) => n + r.value, 0);
  const parts = rest > 0 ? [...head, { name: "Everything else", value: rest }] : head;
  const total = parts.reduce((n, r) => n + r.value, 0);
  const R = 46, circ = 2 * Math.PI * R;
  let off = 0;
  return (
    <div className="flex items-center gap-5 flex-wrap">
      <svg width="128" height="128" viewBox="0 0 128 128" role="img" aria-label={`Share by ${centerLabel}`} style={{ flex: "none" }}>
        {parts.map((p, i) => {
          const L = (p.value / total) * circ;
          const el = <circle key={i} cx="64" cy="64" r={R} fill="none" stroke={i === 4 ? "#E3DCCF" : BRAND_SERIES[i]} strokeWidth="16" strokeDasharray={`${Math.max(L - 2, 0.1)} ${circ}`} strokeDashoffset={-off} transform="rotate(-90 64 64)"><title>{`${p.name}: ${fmt ? fmt(p.value) : p.value}`}</title></circle>;
          off += L; return el;
        })}
        <text x="64" y="60" textAnchor="middle" fontSize="11" fill={C.inkSoft}>{centerLabel}</text>
        <text x="64" y="78" textAnchor="middle" fontSize="15" fontWeight="700" fill={C.ink} fontFamily={FONT_DISPLAY}>{String(fmt ? fmt(total) : total).replace(/\.00$/, "")}</text>
      </svg>
      <div className="flex flex-col gap-2.5 flex-1" style={{ minWidth: 190 }}>
        {parts.map((p, i) => (
          <div key={p.name} className="flex items-center gap-2.5 text-sm">
            <span style={{ width: 11, height: 11, borderRadius: "50%", background: i === 4 ? "#E3DCCF" : BRAND_SERIES[i], flex: "none" }} />
            <span className="flex-1 min-w-0 truncate" title={p.name}>{p.name}</span>
            <b style={{ fontFamily: FONT_MONO, fontSize: 13 }}>{fmt ? fmt(p.value) : p.value}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Purchase steps in one plain row: a big number, a label, and the share of the step before. One colour, no shading. */
export function Funnel({ stages }) {
  return (
    <div role="list" aria-label={`Purchase steps: ${stages.map((s) => `${s.count} ${s.label}`).join(", ")}`} style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap", minHeight: 150 }}>
      {stages.map((st, i) => {
        const prev = i > 0 ? stages[i - 1].count : null;
        const through = prev ? Math.round((st.count / prev) * 100) : null;
        return (
          <React.Fragment key={st.label}>
            {i > 0 && <div aria-hidden="true" style={{ color: "#CFC6B2", fontSize: 22, lineHeight: "40px", flex: "none" }}>›</div>}
            <div role="listitem" style={{ flex: "1 1 74px", minWidth: 74, textAlign: "center" }} title={`${st.label}: ${st.count}`}>
              <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 30, lineHeight: "40px", color: C.ink }}>{st.count}</div>
              <div style={{ fontSize: 13, color: C.ink }}>{st.label}</div>
              <div style={{ fontSize: 11, color: C.inkSoft, minHeight: 15 }}>{through !== null ? `${through}% of the step before` : ""}</div>
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
}

/** One circle per day, darker = more collected. weeks: [[{ date, total, today, future }...7]...] Monday first. */
export function DayDots({ weeks, fmt }) {
  const all = weeks.flat().filter((d) => !d.future).map((d) => d.total);
  const max = Math.max(1, ...all);
  const shade = ["#EFE9DC", "#EADBB5", "#DDC283", "#C09033", "#7A5415"];
  const level = (v) => (v <= 0 ? 0 : Math.min(4, 1 + Math.floor((v / max) * 3.999)));
  const W = 7 * 34, H = 22 + weeks.length * 30;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: W + 30 }} role="img" aria-label="Money collected each day; darker circles are busier days">
      {"MTWTFSS".split("").map((t, i) => <text key={i} x={17 + i * 34} y="11" textAnchor="middle" fontSize="10" fill={C.inkSoft}>{t}</text>)}
      {weeks.map((wk, r) => wk.map((d, c) => d.future ? null : (
        <circle key={`${r}-${c}`} cx={17 + c * 34} cy={26 + r * 30} r="11" fill={shade[level(d.total)]} stroke={d.today ? C.ink : "none"} strokeWidth="2">
          <title>{`${d.label}: ${fmt ? fmt(d.total) : d.total}`}</title>
        </circle>
      )))}
    </svg>
  );
}
