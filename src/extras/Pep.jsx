import React, { useEffect, useId, useRef, useState } from "react";

/* "Pep" - the practice helper's mascot: a friendly droplet with eyes that follow the pointer, blink,
   bob, wiggle while thinking and hop when it has an answer. All motion is plain CSS and is switched off
   for people who ask their device for reduced motion. */

export const PEP_CSS = `
@keyframes pep-float { 0%,100% { transform: translateY(0) rotate(-1.5deg); } 50% { transform: translateY(-7px) rotate(1.5deg); } }
@keyframes pep-shadow { 0%,100% { transform: scaleX(1); opacity:.28; } 50% { transform: scaleX(.72); opacity:.14; } }
@keyframes pep-blink { 0%,92%,100% { transform: scaleY(1); } 95% { transform: scaleY(.08); } }
@keyframes pep-wiggle { 0%,100% { transform: rotate(0deg) scale(1); } 25% { transform: rotate(-9deg) scale(1.04); } 75% { transform: rotate(9deg) scale(1.04); } }
@keyframes pep-hop { 0% { transform: translateY(0) scale(1,1); } 25% { transform: translateY(2px) scale(1.12,.88); } 55% { transform: translateY(-14px) scale(.94,1.08); } 80% { transform: translateY(0) scale(1.06,.94); } 100% { transform: translateY(0) scale(1,1); } }
@keyframes pep-twinkle { 0%,100% { transform: scale(.6) rotate(0deg); opacity:.5; } 50% { transform: scale(1.15) rotate(25deg); opacity:1; } }
@keyframes pep-glide-in { 0% { opacity:0; transform: translateY(26px) scale(.9); } 60% { opacity:1; transform: translateY(-4px) scale(1.012); } 100% { opacity:1; transform: translateY(0) scale(1); } }
@keyframes pep-pop { 0% { opacity:0; transform: translateY(12px) scale(.94); } 70% { opacity:1; transform: translateY(-2px) scale(1.01); } 100% { opacity:1; transform: translateY(0) scale(1); } }
@keyframes pep-chip-in { 0% { opacity:0; transform: translateY(8px); } 100% { opacity:1; transform: translateY(0); } }
@keyframes pep-dot { 0%,80%,100% { transform: translateY(0); opacity:.4; } 40% { transform: translateY(-6px); opacity:1; } }
@keyframes pep-tip-in { 0% { opacity:0; transform: translateX(14px) scale(.9); } 100% { opacity:1; transform: translateX(0) scale(1); } }
@keyframes pep-ring { 0% { box-shadow: 0 0 0 0 rgba(21,57,47,.35); } 100% { box-shadow: 0 0 0 16px rgba(21,57,47,0); } }
@keyframes pep-fly { 0% { transform: translate(0,0) rotate(0deg); opacity:1; } 45% { transform: translate(18px,-18px) rotate(-12deg); opacity:0; } 46% { transform: translate(-16px,16px); opacity:0; } 100% { transform: translate(0,0) rotate(0deg); opacity:1; } }
@keyframes pep-shimmer { 0% { background-position: 0% 50%; } 100% { background-position: 200% 50%; } }
.pep-float { animation: pep-float 3.6s ease-in-out infinite; }
.pep-shadow { animation: pep-shadow 3.6s ease-in-out infinite; }
.pep-blink { transform-box: fill-box; transform-origin: center; animation: pep-blink 4.6s infinite; }
.pep-wiggle { animation: pep-wiggle .7s ease-in-out infinite; }
.pep-hop { animation: pep-hop .7s cubic-bezier(.3,.8,.4,1) 1; }
.pep-twinkle { transform-box: fill-box; transform-origin: center; animation: pep-twinkle 2.2s ease-in-out infinite; }
.pep-panel { animation: pep-glide-in .42s cubic-bezier(.2,.9,.3,1) both; transform-origin: bottom right; }
.pep-msg { animation: pep-pop .36s cubic-bezier(.2,.9,.3,1.1) both; }
.pep-chip { animation: pep-chip-in .4s ease both; transition: transform .16s ease, box-shadow .16s ease, background .16s ease; }
.pep-chip:hover { transform: translateY(-3px); box-shadow: 0 6px 14px rgba(21,57,47,.16); }
.pep-chip:active { transform: translateY(0) scale(.97); }
.pep-tip { animation: pep-tip-in .35s cubic-bezier(.2,.9,.3,1.2) both; }
.pep-launch { transition: transform .25s cubic-bezier(.2,.9,.3,1.3); }
.pep-launch:hover { transform: scale(1.1) rotate(-4deg); }
.pep-launch:active { transform: scale(.94); }
.pep-launch.pep-ring { animation: pep-ring 1.6s ease-out 2; border-radius: 9999px; }
.pep-dot { display:inline-block; width:7px; height:7px; border-radius:9999px; background:#15392F; animation: pep-dot 1.1s infinite ease-in-out; }
.pep-dot:nth-child(2) { animation-delay: .15s; } .pep-dot:nth-child(3) { animation-delay: .3s; }
.pep-go { transition: transform .18s ease, box-shadow .18s ease, background .18s ease; }
.pep-go:hover { transform: translateY(-2px); box-shadow: 0 6px 14px rgba(21,57,47,.2); background:#15392F !important; color:#fff !important; }
.pep-go .pep-arrow { transition: transform .2s ease; display:inline-block; }
.pep-go:hover .pep-arrow { transform: translateX(4px); }
.pep-send { transition: transform .16s ease, filter .16s ease; }
.pep-send:hover { transform: scale(1.08); filter: brightness(1.15); }
.pep-send:active { transform: scale(.92); }
.pep-send.pep-flying svg { animation: pep-fly .6s ease both; }
.pep-close { transition: transform .25s ease, background .2s ease; }
.pep-close:hover { transform: rotate(90deg); background: rgba(255,255,255,.18); }
.pep-head { background: linear-gradient(110deg,#15392F,#1f5444 45%,#15392F); background-size: 200% 100%; animation: pep-shimmer 9s linear infinite; }
.pep-input { transition: box-shadow .2s ease, border-color .2s ease; }
.pep-input:focus-within { border-color:#1B7A5A !important; box-shadow: 0 0 0 4px rgba(27,122,90,.16); }
.pep-scroll::-webkit-scrollbar { height:6px; width:8px; } .pep-scroll::-webkit-scrollbar-thumb { background:#d6cfc0; border-radius:9999px; }

@keyframes pep-z { 0% { opacity:0; transform: translate(0,0) scale(.6); } 30% { opacity:1; } 100% { opacity:0; transform: translate(9px,-16px) scale(1.15); } }
@keyframes pep-drip { 0%,100% { transform: translateY(0); } 50% { transform: translateY(3px); } }
@keyframes pep-confetti { 0% { opacity:1; transform: translate(0,0) rotate(0deg) scale(1); } 100% { opacity:0; transform: translate(var(--dx),var(--dy)) rotate(var(--rot)) scale(.7); } }
@keyframes pep-navpulse { 0% { box-shadow: 0 0 0 0 rgba(233,196,106,.9), inset 3px 0 0 #D4B26A; background: rgba(233,196,106,.28); } 100% { box-shadow: 0 0 0 18px rgba(233,196,106,0), inset 3px 0 0 #D4B26A; background: rgba(255,255,255,.08); } }
@keyframes pep-draw { to { stroke-dashoffset: 0; } }
@keyframes pep-fade { 0% { opacity:0; } 100% { opacity:1; } }
@keyframes pep-fade-area { 0% { opacity:0; } 100% { opacity:.13; } }
@keyframes pep-card-in { 0% { opacity:0; transform: translateY(10px) scale(.96); } 100% { opacity:1; transform: translateY(0) scale(1); } }
.pep-float-slow { animation: pep-float 6.5s ease-in-out infinite; }
.pep-z { transform-box: fill-box; transform-origin: center; animation: pep-z 2.6s ease-out infinite; }
.pep-z2 { animation-delay: 1.3s; }
.pep-drip { animation: pep-drip 1.2s ease-in-out infinite; }
.pep-confetti { position:absolute; width:7px; height:11px; border-radius:2px; animation: pep-confetti 1.5s cubic-bezier(.2,.8,.3,1) both; pointer-events:none; }
.pep-navpulse { animation: pep-navpulse .8s ease-out 3; }
.pep-spark-line { stroke-dasharray: 1; stroke-dashoffset: 1; animation: pep-draw 1.1s .25s ease-out forwards; }
.pep-spark-area { opacity:0; animation: pep-fade-area .8s .9s ease forwards; }
.pep-spark-dot { opacity:0; animation: pep-fade .5s 1.2s ease forwards; }
.pep-card { animation: pep-card-in .5s .15s cubic-bezier(.2,.9,.3,1.1) both; }
@media (prefers-reduced-motion: reduce) {
  .pep-float-slow,.pep-z,.pep-drip,.pep-confetti,.pep-navpulse,.pep-spark-line,.pep-spark-area,.pep-spark-dot,.pep-card { animation: none !important; }
  .pep-spark-line { stroke-dashoffset: 0 !important; } .pep-spark-area { opacity: .13 !important; } .pep-spark-dot { opacity: 1 !important; }
  .pep-float,.pep-shadow,.pep-blink,.pep-wiggle,.pep-hop,.pep-twinkle,.pep-panel,.pep-msg,.pep-chip,.pep-tip,.pep-dot,.pep-head,.pep-send.pep-flying svg,.pep-launch.pep-ring { animation: none !important; }
  .pep-chip,.pep-launch,.pep-go,.pep-send,.pep-close { transition: none !important; }
}
`;

export function seasonHat(d = new Date()) { return d.getMonth() === 11 && d.getDate() <= 26 ? "santa" : ""; }

/* Body colours. "mint" is the default: fresh, light, and in the brand's green family. */
export const PEP_COLORS = {
  mint: { a: "#b4f0d6", b: "#46c496", edge: "#2f9f77", cheek: "#ff7a9c" },
  aqua: { a: "#bdeaff", b: "#4fb8ea", edge: "#2f93c4", cheek: "#ff7a9c" },
  peach: { a: "#ffd9c7", b: "#f4977f", edge: "#d8735c", cheek: "#ff7f95" },
  sun: { a: "#fff0b3", b: "#f0b946", edge: "#cf9526", cheek: "#ff9a8a" },
};
const INK = "#2b2433";

export function Pep({ size = 56, mood = "idle", look = { x: 0, y: 0 }, floating = false, hat = seasonHat(), color = "aqua" }) {
  const uid = useId().replace(/:/g, "");
  const P = PEP_COLORS[color] || PEP_COLORS.mint;
  const px = Math.max(-2.4, Math.min(2.4, look.x));
  const py = Math.max(-2, Math.min(2, look.y));
  const sleepy = mood === "sleepy", money = mood === "money", worried = mood === "worried", happy = mood === "happy" || mood === "party", thinking = mood === "thinking";
  const open = happy || money;
  const mouth = open ? "M26.5 49 Q32 59 37.5 49 Z" : thinking ? "M30 51.5 a2.3 2.3 0 1 0 4 0 a2.3 2.3 0 1 0 -4 0 Z" : worried ? "M27 53 Q29.5 50 32 53 Q34.5 56 37 53" : sleepy ? "M29.5 50.5 Q32 52.5 34.5 50.5" : "M28 49.5 Q32 54 36 49.5";
  const eyeY = thinking ? 38.6 : 40.6;
  const star = (cx, cy) => <path key={cx} d={`M${cx} ${cy - 5} l1.5 3.5 3.8.3 -2.9 2.5 .9 3.8 -3.3 -2 -3.3 2 .9 -3.8 -2.9 -2.5 3.8 -.3 z`} fill="#F4C84A" stroke="#C48E1F" strokeWidth=".6" />;
  const cls = sleepy ? "pep-float-slow" : thinking ? "pep-wiggle" : mood === "party" || mood === "happy" ? "pep-hop" : floating ? "pep-float" : undefined;
  const hatEl = hat === "santa" ? (
    <g>
      <path d="M21 19 C21 9 27 3 36.5 3 C41 3 45 5.5 46.5 10 C42.5 8 39.5 9.5 38.5 13.5 L43 19 Z" fill="#E04F4F" />
      <rect x="18.5" y="16.5" width="26" height="7.5" rx="3.75" fill="#fff" />
      <circle cx="46.5" cy="10.5" r="3.9" fill="#fff" />
    </g>
  ) : null;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={cls} style={{ overflow: "visible" }}>
      <defs>
        <linearGradient id={`b${uid}`} x1="0.25" y1="0" x2="0.75" y2="1"><stop offset="0" stopColor={P.a} /><stop offset="1" stopColor={P.b} /></linearGradient>
      </defs>
      <path d="M32 5 C27 13 8 27 8 40 C8 52 18 60 32 60 C46 60 56 52 56 40 C56 27 37 13 32 5 Z" fill={`url(#b${uid})`} stroke={P.edge} strokeWidth="1.3" strokeLinejoin="round" />
      <ellipse cx="19.5" cy="30" rx="3.6" ry="7.2" transform="rotate(26 19.5 30)" fill="#fff" opacity=".55" />
      <circle cx="16.5" cy="41" r="1.4" fill="#fff" opacity=".55" />
      <ellipse cx="15" cy="49" rx="5" ry="3.1" fill={P.cheek} opacity=".7" />
      <ellipse cx="49" cy="49" rx="5" ry="3.1" fill={P.cheek} opacity=".7" />
      {sleepy ? (
        <g fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round"><path d="M17.5 41 Q23 46 28.5 41" /><path d="M35.5 41 Q41 46 46.5 41" /></g>
      ) : (
        <g className="pep-blink">
          <ellipse cx="23" cy="41" rx="6.6" ry="7.6" fill="#fff" />
          <ellipse cx="41" cy="41" rx="6.6" ry="7.6" fill="#fff" />
          {money ? [star(23 + px * .4, 41.2), star(41 + px * .4, 41.2)] : (<>
            <circle cx={23 + px} cy={eyeY + 0.6 + py} r="4.1" fill={INK} />
            <circle cx={41 + px} cy={eyeY + 0.6 + py} r="4.1" fill={INK} />
            <circle cx={24.4 + px} cy={eyeY - 1 + py} r="1.7" fill="#fff" />
            <circle cx={42.4 + px} cy={eyeY - 1 + py} r="1.7" fill="#fff" />
            <circle cx={21.6 + px} cy={eyeY + 2.6 + py} r=".8" fill="#fff" opacity=".9" />
            <circle cx={39.6 + px} cy={eyeY + 2.6 + py} r=".8" fill="#fff" opacity=".9" />
          </>)}
        </g>
      )}
      {worried && <g stroke={INK} strokeWidth="2" strokeLinecap="round"><path d="M16.5 34 L28 30" /><path d="M47.5 34 L36 30" /></g>}
      <path d={mouth} fill={open || thinking ? INK : "none"} stroke={INK} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      {open && <ellipse cx="32" cy="55" rx="3.6" ry="1.9" fill="#ff7f95" />}
      {worried && <path className="pep-drip" d="M53 22 q-3.6 5.2 -3.6 8 a3.6 3.6 0 0 0 7.2 0 q0 -2.8 -3.6 -8 z" fill="#8fd0fb" stroke="#3b8fd0" strokeWidth=".7" />}
      {hatEl}
      {sleepy ? (
        <g fill={P.edge} fontWeight="700" fontFamily="Arial, sans-serif"><text className="pep-z" x="54" y="12" fontSize="15">z</text><text className="pep-z pep-z2" x="47" y="21" fontSize="10">z</text></g>
      ) : (
        <path className="pep-twinkle" d="M54 9 l1.7 4.6 4.6 1.7 -4.6 1.7 -1.7 4.6 -1.7 -4.6 -4.6 -1.7 4.6 -1.7 z" fill="#F4C84A" />
      )}
    </svg>
  );
}

/* A short burst of confetti around whatever it sits inside (the parent must be position:relative). */
export function Confetti({ n = 18 }) {
  const colors = ["#E9C46A", "#3aa17f", "#ff9aa8", "#7CC4F5", "#D64545", "#fff"];
  return (
    <span aria-hidden="true" style={{ position: "absolute", left: "50%", top: "45%", width: 0, height: 0, pointerEvents: "none" }}>
      {Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2 + (i % 3) * 0.3, r = 38 + (i % 4) * 14;
        return <i key={i} className="pep-confetti" style={{ background: colors[i % colors.length], "--dx": `${Math.cos(a) * r}px`, "--dy": `${Math.sin(a) * r - 18}px`, "--rot": `${(i % 2 ? 1 : -1) * (180 + i * 25)}deg`, animationDelay: `${(i % 5) * 40}ms` }} />;
      })}
    </span>
  );
}

/* A number that counts up to its value ("$1,234.50", "12", "85%"). */
export function CountUp({ value, ms = 900 }) {
  const str = String(value ?? "");
  const m = str.match(/-?\d[\d,]*\.?\d*/);
  const [shown, setShown] = useState(str);
  useEffect(() => {
    if (!m || (typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) { setShown(str); return; }
    const target = parseFloat(m[0].replace(/,/g, "")), dec = (m[0].split(".")[1] || "").length, comma = m[0].includes(",");
    const pre = str.slice(0, m.index), post = str.slice(m.index + m[0].length);
    let raf, t0;
    const fmt = (v) => pre + (comma || Math.abs(target) >= 1000 ? v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : v.toFixed(dec)) + post;
    const tick = (t) => { t0 = t0 ?? t; const p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3); setShown(fmt(target * e)); if (p < 1) raf = requestAnimationFrame(tick); else setShown(str); };
    setShown(fmt(0)); raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [str]);
  return <span>{shown}</span>;
}

/* A tiny line that draws itself. */
export function Spark({ points, w = 120, h = 34, color = "#1B7A5A" }) {
  const v = (points || []).map(Number).filter((n) => isFinite(n));
  if (v.length < 2) return null;
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1, pad = 3;
  const xy = v.map((n, i) => [pad + (i * (w - 2 * pad)) / (v.length - 1), h - pad - ((n - lo) / span) * (h - 2 * pad)]);
  const d = xy.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  const last = xy[xy.length - 1];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" style={{ overflow: "visible" }}>
      <path className="pep-spark-area" d={`${d} L${last[0]} ${h} L${xy[0][0]} ${h} Z`} fill={color} />
      <path className="pep-spark-line" pathLength="1" d={d} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle className="pep-spark-dot" cx={last[0]} cy={last[1]} r="3.2" fill={color} />
    </svg>
  );
}

/* Where the pointer is, as a small offset for Pep's eyes. */
export function useLook(ref) {
  const [look, setLook] = useState({ x: 0, y: 0 });
  const raf = useRef(0);
  useEffect(() => {
    const move = (e) => {
      cancelAnimationFrame(raf.current);
      raf.current = requestAnimationFrame(() => {
        const el = ref.current; if (!el) return;
        const r = el.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
        const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 220);
        const nx = (dx / d) * 2.4 * k, ny = (dy / d) * 2 * k;
        setLook((p) => (Math.abs(p.x - nx) < 0.15 && Math.abs(p.y - ny) < 0.15 ? p : { x: nx, y: ny }));
      });
    };
    window.addEventListener("mousemove", move, { passive: true });
    return () => { window.removeEventListener("mousemove", move); cancelAnimationFrame(raf.current); };
  }, [ref]);
  return look;
}
