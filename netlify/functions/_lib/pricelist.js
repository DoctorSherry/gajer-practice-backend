// Dr. Gajer's staff price list (a Google Sheet she keeps up to date herself). The app reads it live on
// every load and never stores prices of its own. Which sheet and tab come from the Settings tab
// (price_list_sheet_id, price_list_tab). The sheet must be shared with the app's service account.
const { readRange } = require("./sheets");
const { optSetting } = require("./settings");

const money = (v) => {
  const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, ""));
  return String(v == null ? "" : v).trim() !== "" && Number.isFinite(n) ? n : null;
};

/** Turn the sheet's rows into one flat list of { category, name, price, unit, notes }.
 *  A row with one price becomes one item; a row with separate NP/APP and MD prices becomes two ("… — NP/APP" and "… — MD"). */
function parsePriceList(rows) {
  const hi = rows.findIndex((r) => String(r[0] || "").trim().toLowerCase() === "category" && r.some((c) => /service|item/i.test(String(c || ""))));
  if (hi === -1) return { items: [], error: 'The price list tab needs a header row that starts with "Category" and has a "Service / Item" column.' };
  const head = rows[hi].map((h) => String(h || "").toLowerCase());
  const find = (re) => head.findIndex((h) => re.test(h));
  const ix = { name: find(/service|item/), fixed: find(/fixed|standard/), np: find(/\bnp\b/), md: find(/\bmd\b/), unit: find(/unit|package/), notes: find(/notes?/) };
  const items = [];
  let category = "";
  rows.slice(hi + 1).forEach((r) => {
    if (String(r[0] || "").trim()) category = String(r[0]).trim();
    const name = String(r[ix.name] || "").trim();
    if (!name) return;
    const fixed = ix.fixed >= 0 ? money(r[ix.fixed]) : null, np = ix.np >= 0 ? money(r[ix.np]) : null, md = ix.md >= 0 ? money(r[ix.md]) : null;
    const unit = ix.unit >= 0 ? String(r[ix.unit] || "").trim() : "", notes = ix.notes >= 0 ? String(r[ix.notes] || "").trim() : "";
    const base = { category: category || "Other", unit, notes };
    if (fixed !== null) items.push({ ...base, name, price: fixed });
    else {
      if (np !== null) items.push({ ...base, name: `${name} — NP/APP`, price: np });
      if (md !== null) items.push({ ...base, name: `${name} — MD`, price: md });
    }
  });
  return { items };
}

async function loadPriceList() {
  const id = optSetting("price_list_sheet_id").trim(), tab = optSetting("price_list_tab").trim();
  if (!id || !tab) return { items: [], error: "The price list is not set up: add price_list_sheet_id and price_list_tab on the Settings tab." };
  try {
    const out = parsePriceList(await readRange(id, `'${tab.replace(/'/g, "''")}'`));
    return { ...out, url: `https://docs.google.com/spreadsheets/d/${id}/edit` };
  } catch (e) {
    return { items: [], url: `https://docs.google.com/spreadsheets/d/${id}/edit`, error: `Dr. Gajer's price list could not be read (${e.message}). Share the sheet with the app's service account (view access).` };
  }
}

/** What can be sold: everything on Dr. Gajer's list (her price always wins), plus journal items her list does not cover
 *  (peptides priced per quote, supplements, older item names) so past sales still match. */
function mergeProducts(priceItems, inventory) {
  const out = priceItems.map((i) => ({ name: i.name, category: i.category, unit: i.unit, price: i.price, source: "price list", notes: i.notes }));
  const have = new Set(out.map((i) => i.name.toLowerCase()));
  (inventory || []).forEach((i) => { if (!have.has(String(i.name).toLowerCase())) out.push({ name: i.name, category: i.category, unit: i.unit, price: i.price, source: "journal", notes: "" }); });
  return out;
}

module.exports = { parsePriceList, loadPriceList, mergeProducts };
