// Shared helpers for the Transaction Journal workbook (the "Master Journal Data" sheet).
// Which workbook and which tabs come from the Settings tab; the column layouts below are the
// journal's own fixed headers (the old Transaction Journal app and this app share them).
const { readRange, appendRow, updateRange, clearRange, colLetter } = require("./sheets");
const { rowsToObjects, toNumber } = require("./rows");
const { setting, optSetting, isAdminEmail } = require("./settings");

// Every tab name lives on the Settings tab. Required ones name the missing key when it is blank;
// optional ones (staff access, leads, questions) simply switch that feature off when blank.
const TAB_KEYS = {
  transactions: "journal_transactions_tab", inventory: "journal_inventory_tab", customers: "journal_customers_tab",
  categories: "journal_categories_tab", payments: "journal_payments_tab", addendums: "journal_addendums_tab",
  discounts: "journal_discounts_tab", staff: "journal_staff_tab", leads: "journal_leads_tab", questions: "journal_questions_tab",
};
const OPTIONAL = new Set(["staff", "leads", "questions"]);
const sheetId = () => setting("journal_sheet_id");
const tab = (kind) => (OPTIONAL.has(kind) ? optSetting(TAB_KEYS[kind]).trim() : setting(TAB_KEYS[kind]));
const csvSetting = (key) => optSetting(key).split(/[,;]+/).map((x) => x.trim()).filter(Boolean);
/** Locations from the Settings tab (journal_locations); the first is the default unless journal_default_location says otherwise. */
const locations = () => csvSetting("journal_locations");
const defaultLocation = () => optSetting("journal_default_location").trim() || locations()[0] || "";

const TXN_COLS = ["TxnID", "Date", "Location", "Customer", "Product", "Price", "Qty", "Discount", "Addendum", "Total", "Payment", "Notes", "IsRefund", "LoggedBy", "LoggedAt"];
const TXN_LAST = colLetter(TXN_COLS.length);

function txnToRow(f) {
  return [
    f.id, f.date, f.location || defaultLocation(), f.customer, f.productName,
    Number(f.price) || 0, Number(f.qty) || 0, f.discount || "None", f.addendum || "None",
    Number(f.total) || 0, f.payment, f.notes || "",
    f.isRefund ? "TRUE" : "FALSE", f.loggedBy || "", f.loggedAt || "",
  ];
}
function txnFromRow(r) {
  return {
    id: r.TxnID, date: r.Date, location: r.Location || defaultLocation(), customer: r.Customer, productName: r.Product,
    price: toNumber(r.Price), qty: toNumber(r.Qty), discount: r.Discount || "None", addendum: r.Addendum || "None",
    total: toNumber(r.Total), payment: r.Payment, notes: r.Notes || "",
    isRefund: String(r.IsRefund).toUpperCase() === "TRUE", loggedBy: r.LoggedBy || "", loggedAt: r.LoggedAt || "",
  };
}
const newTxnId = () => "TXN-" + Math.random().toString(36).substring(2, 8).toUpperCase();

/** "full" or "restricted". Only people listed as Restricted on the journal's StaffAccess tab are limited; admins are always full. */
async function roleOf(email) {
  if (isAdminEmail(email)) return "full";
  if (!tab("staff")) return "full";
  try {
    const rows = await readRange(sheetId(), `${tab("staff")}!A2:B`);
    const hit = (rows || []).find((r) => String(r[0] || "").trim().toLowerCase() === String(email || "").trim().toLowerCase());
    return hit && String(hit[1] || "").trim().toLowerCase() === "restricted" ? "restricted" : "full";
  } catch { return "full"; }
}

/** Add or update (by id) one journal line. Returns the saved record. */
async function saveTransaction(record) {
  const id = sheetId();
  const range = tab("transactions");
  const objects = rowsToObjects(await readRange(id, range));
  const idx = objects.findIndex((r) => r.TxnID === record.id);
  if (idx >= 0) {
    record.loggedBy = objects[idx].LoggedBy || record.loggedBy;
    record.loggedAt = objects[idx].LoggedAt || record.loggedAt;
    const n = idx + 2;
    await updateRange(id, `${range}!A${n}:${TXN_LAST}${n}`, txnToRow(record));
  } else {
    await appendRow(id, range, txnToRow(record));
  }
  return { record, created: idx < 0 };
}

// Like the Transaction Journal: a "No Charge" visit is saved with a $0 total; a "Not Collected" sale keeps its full total (and stays highlighted until paid).
const noCashMethod = (m) => /^\s*no charge/i.test(String(m || ""));
const firstPart = (p) => String(p || "").split(/\s*\\\s*/)[0].trim();

/** When Front Desk records a payment, write the matching journal line (one per order line; the id is derived from the line so a retry updates instead of duplicating). */
async function logPaymentToJournal({ line, method, who, dateISO }) {
  const inv = rowsToObjects(await readRange(sheetId(), tab("inventory"))).filter((r) => r.Name);
  const base = firstPart(line.peptide).toLowerCase();
  const item = inv.find((r) => String(r.Name).trim().toLowerCase() === base);
  const misc = setting("journal_misc_product");
  const price = Number(line.patientPrice) || 0;
  const free = noCashMethod(method);
  const notes = ["Logged by the pricing app", line.visitId ? `visit ${line.visitId}` : "", item ? "" : String(line.peptide || "").replace(/\s*\\\s*/g, " · "), free ? "no money collected" : ""].filter(Boolean).join(" · ");
  const record = {
    id: "APP-" + String(line.lineId || "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 40),
    date: dateISO,
    location: defaultLocation(),
    customer: line.patient,
    productName: item ? item.Name : misc,
    price, qty: 1, discount: "None", addendum: "None",
    total: free ? 0 : price,
    payment: method, notes, isRefund: false,
    loggedBy: who, loggedAt: new Date().toISOString(),
  };
  return saveTransaction(record);
}

module.exports = { locations, defaultLocation, csvSetting, TAB_KEYS, sheetId, tab, TXN_COLS, TXN_LAST, txnToRow, txnFromRow, newTxnId, roleOf, saveTransaction, logPaymentToJournal, noCashMethod, clearRange, colLetter };
