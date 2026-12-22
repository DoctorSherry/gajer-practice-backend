import React, { useMemo, useState } from "react";
import { usePepLink } from "./pepLink";
import { Wallet, CalendarDays, TrendingUp, Users, Download } from "lucide-react";
import { C, FONT_MONO, money } from "../theme";
import { Card, Kpi, Empty, Help, Chips, Btn } from "./ui";
import { AreaChart, ColumnChart, RankBars } from "./charts";
import { periodTotals, groupRevenue, monthlySeries, dailySeries, categoryReport, revenueOf, collectedOf, uncollectedOf, toCsv } from "./journalLogic";

const monthName = (ym) => new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
const shortMonth = (ym) => new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1).toLocaleDateString("en-US", { month: "short", year: "2-digit" });

const money0 = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A real calendar for one month: every day shows what was sold. Darker = busier. */
function DayCalendar({ weeks, onPick, pickedDay }) {
  const max = Math.max(1, ...weeks.flat().filter((d) => d && !d.future).map((d) => d.total));
  const shade = ["#F6F1E6", "#EFE3C0", "#E3CB8E", "#CDA24A", "#A8781F"];
  const level = (v) => (v <= 0 ? 0 : Math.min(4, 1 + Math.floor((v / max) * 3.999)));
  return (
    <div role="table" aria-label="Sales each day" style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 4 }}>
      {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="text-center text-xs" style={{ color: C.inkSoft }}>{d}</div>)}
      {weeks.flat().map((d, i) => !d || !d.label ? <div key={i} /> : (
        <button type="button" key={i} disabled={d.future} onClick={() => onPick(d.iso)} aria-pressed={pickedDay === d.iso} aria-label={`Show sales on ${d.label}`} title={`${d.label}: ${money(d.total)}${d.future ? "" : " · click to see the sales"}`} className="rounded-md px-1 py-1.5 text-center" style={{ background: d.future ? "transparent" : shade[level(d.total)], border: pickedDay === d.iso ? `2px solid ${C.success}` : `1px solid ${d.today ? C.ink : C.line}`, opacity: d.future ? 0.45 : 1, minHeight: 46, cursor: d.future ? "default" : "pointer", width: "100%" }}>
          <div className="text-xs" style={{ color: level(d.total) >= 3 ? "#FFFFFF" : C.inkSoft }}>{d.n}</div>
          <div style={{ fontFamily: FONT_MONO, fontSize: 11, fontWeight: d.total > 0 ? 600 : 400, color: level(d.total) >= 3 ? "#FFFFFF" : d.total > 0 ? C.ink : C.inkSoft }}>{d.future ? "" : d.total > 0 ? money0(d.total) : "–"}</div>
        </button>
      ))}
    </div>
  );
}


/** Big number = estimated (every sale, like the old journal). The line under it says how much of that is already collected. */
const both = (est, col, unc, fallback) => {
  if (Math.abs(est - col) <= 0.004) return fallback || "all collected";
  const noCharge = est - col - unc; // lines logged as "No Charge (tracking only)" are not money anyone owes
  return `Collected ${money(col)}${unc > 0.004 ? ` · ${money(unc)} to collect` : ""}${noCharge > 0.004 ? ` · ${money(noCharge)} at no charge` : ""}`;
};
const GOLD = "#C09033", GOLD_DK = "#7A5415";
const LOC_COLORS = [C.success, GOLD, "#5F7F8F", "#B5715C"];
const pctOf = (n, d) => (d > 0 ? Math.round((n / d) * 100) : 0);

/** The year as twelve tiles: size of the bar = how that month did, a crown on the best one, quarter totals on top, and the change from last year. */
function YearGlance({ rows, year, prevTotal, todayYm, selectedYm, onPick, onQuarter, pickedQuarter }) {
  const total = rows.reduce((n, r) => n + r.total, 0);
  const max = Math.max(1, ...rows.map((r) => r.total));
  const best = rows.reduce((b, r, i) => (r.total > rows[b].total ? i : b), 0);
  const quarters = [0, 1, 2, 3].map((q) => rows.slice(q * 3, q * 3 + 3).reduce((n, r) => n + r.total, 0));
  const change = prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;
  return (
    <Card eyebrow="Year at a glance" title={String(year)}
      right={<div className="text-right"><div style={{ fontFamily: FONT_MONO, fontSize: 22, fontWeight: 700, color: C.ink }}>{money(total)}</div>{change !== null && <div className="text-xs font-medium" style={{ color: change >= 0 ? C.success : C.clay }}>{change >= 0 ? "▲" : "▼"} {Math.abs(change)}% vs {year - 1}</div>}</div>}>
      <div className="grid gap-2 mb-4" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
        {quarters.map((q, i) => (
          <button type="button" key={i} onClick={() => onQuarter(i)} aria-pressed={pickedQuarter === i} aria-label={`Show Q${i + 1} ${year} sales`} title={`Click to see every sale in Q${i + 1}`} className="rounded-lg px-3 py-2 text-left cursor-pointer hover:shadow-md" style={{ background: pickedQuarter === i ? "#E3EFEA" : C.paper, border: pickedQuarter === i ? `2px solid ${C.success}` : `1px solid ${C.line}` }}>
            <div className="flex justify-between text-xs" style={{ color: C.inkSoft }}><span className="font-medium">Q{i + 1}</span><span>{pctOf(q, total)}%</span></div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 13, fontWeight: 600 }}>{money0(q)}</div>
          </button>
        ))}
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(112px, 1fr))" }}>
        {rows.map((r, i) => {
          const future = `${year}-${String(i + 1).padStart(2, "0")}` > todayYm;
          const isBest = total > 0 && i === best && r.total > 0;
          const selected = selectedYm === `${year}-${String(i + 1).padStart(2, "0")}`;
          return (
            <button type="button" key={r.name} onClick={() => onPick(`${year}-${String(i + 1).padStart(2, "0")}`)} aria-pressed={selected} aria-label={`Show ${r.name} ${year} details`} title={`Click to see ${r.name} ${year} in detail: ${money(r.total)}`} className="rounded-lg p-3 relative text-left cursor-pointer transition hover:shadow-md" style={{ background: selected ? "#E3EFEA" : isBest ? "#FBF3DC" : C.card, border: selected ? `2px solid ${C.success}` : `1px solid ${isBest ? GOLD : C.line}`, opacity: future && !selected ? 0.6 : 1, outline: "none" }}>
              <div className="flex items-center justify-between text-xs" style={{ color: C.inkSoft }}><span className="font-medium">{r.name.slice(0, 3)}</span><span style={{ whiteSpace: "nowrap" }}>{isBest && <span style={{ color: GOLD_DK, fontWeight: 700 }}>Best</span>}{selected && <span title="Report below is for this month" style={{ color: C.success, fontWeight: 700, marginLeft: isBest ? 6 : 0 }}>●</span>}</span></div>
              <div className="mt-1" style={{ fontFamily: FONT_MONO, fontSize: 15, fontWeight: 700, color: r.total > 0 ? C.ink : C.inkSoft }}>{future ? "–" : r.total > 0 ? money0(r.total) : "$0"}</div>
              <div className="mt-2 rounded-full overflow-hidden" style={{ height: 5, background: "#EFE9DC" }}><div style={{ width: `${future ? 0 : (r.total / max) * 100}%`, height: "100%", background: isBest ? GOLD_DK : GOLD, borderRadius: 999 }} /></div>
            </button>
          );
        })}
      </div>
      <Help>Click any month for its full report, or a quarter to see every sale in it.</Help>
    </Card>
  );
}

/** One month: a bar split by location, then a card per category showing its share and what sold inside it. */
function MonthReport({ title, total, collected, uncollected, byLoc, report, onLines, onSummary }) {
  return (
    <Card eyebrow="Month report" title={title}
      right={<div className="flex gap-2"><Btn kind="ghost" onClick={onLines}><Download size={12} className="inline -mt-0.5 mr-1" />All sales</Btn><Btn kind="ghost" onClick={onSummary}><Download size={12} className="inline -mt-0.5 mr-1" />Summary</Btn></div>}>
      <div className="flex items-end justify-between flex-wrap gap-2 mb-2">
        <div className="flex gap-6 flex-wrap">
          <div><div className="text-xs" style={{ color: C.inkSoft }}>Estimated (all sales)</div><div style={{ fontFamily: FONT_MONO, fontSize: 26, fontWeight: 700 }}>{money(total)}</div></div>
          <div><div className="text-xs" style={{ color: C.inkSoft }}>Collected so far</div><div style={{ fontFamily: FONT_MONO, fontSize: 26, fontWeight: 700, color: C.success }}>{money(collected)}</div></div>
          {uncollected > 0.004 && <div><div className="text-xs" style={{ color: C.amber }}>Still to collect</div><div style={{ fontFamily: FONT_MONO, fontSize: 26, fontWeight: 700, color: C.amber }}>{money(uncollected)}</div></div>}
          {total - collected - uncollected > 0.004 && <div><div className="text-xs" style={{ color: C.inkSoft }}>At no charge (tracking)</div><div style={{ fontFamily: FONT_MONO, fontSize: 26, fontWeight: 700, color: C.inkSoft }}>{money(total - collected - uncollected)}</div></div>}
        </div>
        <div className="flex gap-4 flex-wrap">
          {byLoc.map((l, i) => (
            <div key={l.key} className="flex items-center gap-2 text-xs" style={{ color: C.inkSoft }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: LOC_COLORS[i % LOC_COLORS.length] }} />
              <span><b style={{ color: C.ink }}>{l.key}</b> {money(l.revenue)} · {pctOf(l.revenue, total)}%</span>
            </div>
          ))}
        </div>
      </div>
      {total > 0 && byLoc.length > 0 && (
        <div className="flex rounded-full overflow-hidden mb-5" style={{ height: 12, background: "#EFE9DC", gap: 2 }} role="img" aria-label="Share of the month by location">
          {byLoc.filter((l) => l.revenue > 0).map((l, i) => <div key={l.key} title={`${l.key}: ${money(l.revenue)}`} style={{ width: `${(l.revenue / total) * 100}%`, background: LOC_COLORS[i % LOC_COLORS.length] }} />)}
        </div>
      )}
      {report.length === 0 ? <Empty>No sales this month.</Empty> : (
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
          {report.map((c) => {
            const top = Math.max(1, ...c.items.map((i) => i.revenue));
            return (
              <div key={c.category} className="rounded-xl p-4" style={{ background: C.card, border: `1px solid ${C.line}` }}>
                <div className="flex items-baseline justify-between gap-3">
                  <div className="text-sm font-semibold" style={{ color: C.ink }}>{c.category}</div>
                  <div style={{ fontFamily: FONT_MONO, fontWeight: 700 }}>{money(c.revenue)}</div>
                </div>
                <div className="flex items-center gap-2 mt-1.5 mb-3">
                  <div className="flex-1 rounded-full overflow-hidden" style={{ height: 6, background: "#EFE9DC" }}><div style={{ width: `${pctOf(c.revenue, total)}%`, height: "100%", background: GOLD_DK, borderRadius: 999 }} /></div>
                  <span className="text-xs" style={{ color: C.inkSoft, minWidth: 30, textAlign: "right" }}>{pctOf(c.revenue, total)}%</span>
                </div>
                {c.items.map((i) => (
                  <div key={i.name} className="py-1.5" style={{ borderTop: `1px solid ${C.line}` }}>
                    <div className="flex justify-between gap-3 text-sm"><span className="truncate" style={{ color: i.revenue > 0 ? C.ink : C.inkSoft }}>{i.name} <span className="text-xs" style={{ color: C.inkSoft }}>× {Number(i.qty.toFixed(2))}</span></span><span style={{ fontFamily: FONT_MONO, color: i.revenue > 0 ? C.ink : C.inkSoft }}>{i.revenue > 0 ? money(i.revenue) : i.qty <= 0 ? "refunded" : "no charge"}</span></div>
                    {i.revenue > 0 && <div className="rounded-full mt-1" style={{ height: 3, background: "#EFE9DC" }}><div style={{ width: `${Math.max(3, (i.revenue / top) * 100)}%`, height: "100%", background: GOLD, borderRadius: 999 }} /></div>}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

/** The practice's real revenue, from the Transaction Journal. Same totals as the Transaction Journal: every sale line counts and refunds subtract. */
export default function PracticeRevenue({ journal, tz }) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: tz });
  const [year, setYear] = useState("all");
  const [ym, setYm] = useState(today.slice(0, 7));
  const [drill, setDrill] = useState(null); // { id, title, test } - a list of the sales behind whatever was clicked
  function showSales(title, test, id) {
    setDrill((d) => (d && d.id === id ? null : { id, title, test }));
    setTimeout(() => { const el = document.getElementById("sales-drill"); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, 80);
  }
  const tx = journal ? journal.transactions : [];
  const years = useMemo(() => [...new Set(tx.map((t) => (t.date || "").slice(0, 4)).filter(Boolean))].sort().reverse(), [tx]);
  const inYear = useMemo(() => (year === "all" ? tx : tx.filter((t) => (t.date || "").startsWith(year))), [tx, year]);
  const p = useMemo(() => periodTotals(tx, today), [tx, today]);
  const series = useMemo(() => monthlySeries(tx, year === "all" ? null : year), [tx, year]);
  const byLoc = useMemo(() => groupRevenue(inYear, (t) => t.location), [inYear]);
  const byPay = useMemo(() => groupRevenue(inYear, (t) => t.payment).filter((r) => r.lines > 0), [inYear]);
  const byProd = useMemo(() => groupRevenue(inYear, (t) => t.productName).filter((r) => r.revenue !== 0).slice(0, 8), [inYear]);
  const report = useMemo(() => (journal ? categoryReport(tx, journal.products || journal.inventory, ym) : []), [tx, journal, ym]);
  const months = useMemo(() => [...new Set([today.slice(0, 7), ym, ...tx.map((t) => (t.date || "").slice(0, 7)).filter(Boolean)])].sort().reverse(), [tx, today]);
  const days = useMemo(() => dailySeries(tx, ym), [tx, ym]);
  const tableYear = year === "all" ? today.slice(0, 4) : year;
  const yearRows = useMemo(() => {
    const by = new Map(monthlySeries(tx, tableYear).map((r) => [r.ym, r.total]));
    return MONTHS.map((name, i) => ({ name, total: by.get(`${tableYear}-${String(i + 1).padStart(2, "0")}`) || 0 }));
  }, [tx, tableYear]);
  const prevYearTotal = useMemo(() => monthlySeries(tx, String(Number(tableYear) - 1)).reduce((n, r) => n + r.total, 0), [tx, tableYear]);
  const monthTx = useMemo(() => tx.filter((t) => (t.date || "").startsWith(ym)), [tx, ym]);
  const monthByLoc = useMemo(() => groupRevenue(monthTx, (t) => t.location), [monthTx]);
  const weeks = useMemo(() => {
    const [y, m] = ym.split("-").map(Number);
    const lead = new Date(y, m - 1, 1).getDay();
    const cells = [...Array(lead).fill(null), ...days];
    while (cells.length % 7) cells.push(null);
    const out = [];
    for (let i = 0; i < cells.length; i += 7) {
      out.push(cells.slice(i, i + 7).map((d) => (d ? { n: d.day, total: d.total, iso: `${ym}-${String(d.day).padStart(2, "0")}`, label: new Date(y, m - 1, d.day).toLocaleDateString("en-US", { month: "short", day: "numeric" }), today: `${ym}-${String(d.day).padStart(2, "0")}` === today, future: `${ym}-${String(d.day).padStart(2, "0")}` > today } : { total: 0, future: true })));
    }
    return out;
  }, [days, ym, today]);
  if (!journal) return <Empty>Loading the journal…</Empty>;
  if (!tx.length) return <Empty>No sales in the journal yet.</Empty>;

  usePepLink((l) => { if (!l || l.view !== "revenue") return; if (l.year) setYear(l.year); if (l.ym) pickMonth(l.ym); });
  function pickMonth(v) { setYm(v); setTimeout(() => { const el = document.getElementById("month-report"); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 60); }
  const reportTotal = report.reduce((n, c) => n + c.revenue, 0);
  function download(name, csv) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = name; a.click(); }
  function exportLines() {
    download(`Monthly_Report_${ym}.csv`, toCsv(["Date", "ID", "Location", "Customer", "Product", "Price", "Qty", "Discount", "Addendum", "Total", "Payment", "Notes"],
      monthTx.map((t) => [t.date, t.id, t.location, t.customer, t.productName, t.price, t.qty, t.discount, t.addendum, t.total, t.payment, t.notes])));
  }
  function exportReport() {
    const rows = report.flatMap((c) => c.items.map((i) => [c.category, i.name, i.qty, i.revenue]));
    download(`Report_${ym}.csv`, toCsv(["Category", "Product", "Qty sold", "Revenue"], rows));
  }
  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi icon={Wallet} label="Today" value={money(p.today)} tone="good" hint={both(p.today, p.cToday, p.uToday, "Click to see the sales")} onClick={() => showSales(`Today (${today})`, (t) => t.date === today, "k:today")} />
        <Kpi icon={Wallet} label="This month" value={money(p.month)} hint={both(p.month, p.cMonth, p.uMonth, `${p.activeMonth} customers`)} onClick={() => showSales(monthName(today.slice(0, 7)), (t) => (t.date || "").startsWith(today.slice(0, 7)), "k:month")} />
        <Kpi icon={Wallet} label={`This quarter (Q${p.quarterNo})`} value={money(p.quarter)} hint={both(p.quarter, p.cQuarter, p.uQuarter, `${p.activeQuarter} customers`)} onClick={() => { const q0 = (p.quarterNo - 1) * 3; const mm = [1, 2, 3].map((k) => `${today.slice(0, 4)}-${String(q0 + k).padStart(2, "0")}`); showSales(`Q${p.quarterNo} ${today.slice(0, 4)}`, (t) => mm.some((m) => (t.date || "").startsWith(m)), "k:quarter"); }} />
        <Kpi icon={Wallet} label="This year" value={money(p.year)} hint={both(p.year, p.cYear, p.uYear, `${p.activeYear} customers`)} onClick={() => showSales(`All of ${today.slice(0, 4)}`, (t) => (t.date || "").startsWith(today.slice(0, 4)), "k:year")} />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Kpi icon={TrendingUp} label="Where this month is heading" value={money(p.projMonth)} hint={`at today's pace · ${p.daysLeftInMonth} days left`} />
        <Kpi icon={TrendingUp} label={`Where Q${p.quarterNo} is heading`} value={money(p.projQuarter)} hint="at today's pace" />
        <Kpi icon={Users} label="Active customers this year" value={p.activeYear} hint={`${p.activeMonth} this month`} />
      </div>
      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-xs" style={{ color: C.inkSoft }}>Year</span>
        <Chips label="Year" value={year} onChange={setYear} options={[["all", "All time"], ...years.map((y) => [y, y])]} />
      </div>
      <Card eyebrow="Sales" title="By month">
        {series.length < 4
          ? <div style={{ maxWidth: 520 }}><ColumnChart cats height={190} strong={C.success} soft="#8DBBA8" items={series.map((s) => ({ key: s.ym, label: shortMonth(s.ym), detail: monthName(s.ym), value: s.total }))} fmt={money} ariaLabel="Sales by month" onPick={(it) => pickMonth(it.key)} /></div>
          : <AreaChart items={series.map((s) => ({ key: s.ym, label: shortMonth(s.ym), detail: monthName(s.ym), value: s.total }))} fmt={money} ariaLabel="Sales by month" onPick={(it) => pickMonth(it.key)} />}
        <Help>Click a month to open its full report. Same totals as the old Transaction Journal: every sale line counts, no-charge lines are $0, and refunds subtract.</Help>
      </Card>
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
        <Card eyebrow="Where" title="By location"><RankBars rows={byLoc.map((r) => ({ name: r.key, value: r.revenue, note: `${r.lines} ${r.lines === 1 ? "sale" : "sales"}` }))} fmt={money} onPick={(r) => showSales(`${r.name}${year === "all" ? "" : " · " + year}`, (t) => (t.location || "Not recorded") === r.name, "loc:" + r.name)} activeName={drill && drill.id.startsWith("loc:") ? drill.id.slice(4) : null} /></Card>
        <Card eyebrow="How they pay" title="By payment method"><ColumnChart cats height={210} strong={C.success} soft="#8DBBA8" items={byPay.slice(0, 7).map((r) => ({ key: r.key, label: r.key, detail: `${r.key} · ${r.lines} ${r.lines === 1 ? "sale" : "sales"}`, value: r.revenue }))} fmt={money} ariaLabel="Collected by payment method" onPick={(it) => showSales(`Paid by ${it.key}${year === "all" ? "" : " · " + year}`, (t) => (t.payment || "Not recorded") === it.key, "pay:" + it.key)} /></Card>
        <Card eyebrow="What sells" title="Top products and services"><RankBars rows={byProd.map((r) => ({ name: r.key, value: r.revenue }))} fmt={money} onPick={(r) => showSales(`${r.name}${year === "all" ? "" : " · " + year}`, (t) => (t.productName || "Not recorded") === r.name, "prod:" + r.name)} activeName={drill && drill.id.startsWith("prod:") ? drill.id.slice(5) : null} /></Card>
      </div>
      {drill && (() => {
        const list = inYear.filter(drill.test).sort((a, b) => (a.date < b.date ? 1 : -1));
        return (
          <div id="sales-drill" style={{ scrollMarginTop: 80 }}>
            <Card eyebrow="The sales behind it" title={drill.title} right={<Btn kind="ghost" onClick={() => setDrill(null)}>Close</Btn>}>
              {list.length === 0 ? <Empty>No sales found.</Empty> : (
                <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-xs text-left" style={{ color: C.inkSoft }}><th className="py-1.5 pr-3">Date</th><th className="pr-3">Customer</th><th className="pr-3">Product</th><th className="pr-3">Payment</th><th className="pr-3">Location</th><th className="text-right">Total</th></tr></thead>
                  <tbody>{list.slice(0, 200).map((t) => <tr key={t.id} style={{ borderTop: `1px solid ${C.line}` }}><td className="py-1.5 pr-3 whitespace-nowrap">{t.date}</td><td className="pr-3">{t.customer}</td><td className="pr-3">{t.productName}{t.qty && Number(t.qty) !== 1 ? ` × ${t.qty}` : ""}</td><td className="pr-3">{t.payment}</td><td className="pr-3">{t.location}</td><td className="text-right" style={{ fontFamily: FONT_MONO }}>{money(revenueOf(t))}</td></tr>)}</tbody></table></div>
              )}
              <Help>{list.length} {list.length === 1 ? "sale" : "sales"}{list.length > 200 ? " (the 200 newest are shown)" : ""}. Total {money(list.reduce((n, t) => n + revenueOf(t), 0))}. Click it again, or Close, to hide this list.</Help>
            </Card>
          </div>
        );
      })()}
      <Card eyebrow="Day by day" title={monthName(ym)} right={<select value={ym} onChange={(e) => setYm(e.target.value)} className="text-sm px-2 py-1.5 rounded-md" style={{ border: `1px solid ${C.line}`, background: C.card }} aria-label="Month">{months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select>}>
        <DayCalendar weeks={weeks} onPick={(iso) => showSales(new Date(iso + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }), (t) => t.date === iso, "day:" + iso)} pickedDay={drill && drill.id.startsWith("day:") ? drill.id.slice(4) : null} />
        <Help>What was sold each day. Darker means a busier day. Click a day to see every sale.</Help>
      </Card>
      <YearGlance rows={yearRows} year={Number(tableYear)} prevTotal={prevYearTotal} todayYm={today.slice(0, 7)} selectedYm={ym} onPick={pickMonth} onQuarter={(q) => { const mm = [1, 2, 3].map((k) => `${tableYear}-${String(q * 3 + k).padStart(2, "0")}`); showSales(`Q${q + 1} ${tableYear}`, (t) => mm.some((m) => (t.date || "").startsWith(m)), "q:" + q); }} pickedQuarter={drill && drill.id.startsWith("q:") ? Number(drill.id.slice(2)) : null} />
      <div id="month-report" style={{ scrollMarginTop: 80 }}><MonthReport title={monthName(ym)} total={reportTotal} collected={monthTx.reduce((n, t) => n + collectedOf(t), 0)} uncollected={monthTx.reduce((n, t) => n + uncollectedOf(t), 0)} byLoc={monthByLoc} report={report} onLines={exportLines} onSummary={exportReport} /></div>
    </>
  );
}
