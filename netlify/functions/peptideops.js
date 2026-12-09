// Read-only view of the Peptide Ops order sheet (the "Peptide Master Sheet"), so staff can see
// those orders inside this app. Nothing is written. The sheet and tab names come from the
// Settings tab (peptide_ops_sheet_id, peptide_ops_tab), never from code.
const { readRange } = require("./_lib/sheets");
const { verifyRequest } = require("./_lib/auth");
const { json, errorResponse, corsHeaders } = require("./_lib/rows");
const { loadSettings, optSetting } = require("./_lib/settings");

const COLS = ["status", "dateInitialized", "owner", "ptName", "peptide", "vials", "quote", "payment", "collectionMethod", "ordered", "instructionsSent", "consentsCollected", "notes"];

// "PG=Patrick, MS=Michael" -> { PG: "Patrick", MS: "Michael" } (upper-cased keys)
function parseNames(text) {
  const map = {};
  String(text || "").split(/[,;\n]+/).forEach((pair) => {
    const i = pair.indexOf("=");
    if (i > 0) map[pair.slice(0, i).trim().toUpperCase()] = pair.slice(i + 1).trim();
  });
  return map;
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: corsHeaders(), body: "" };
  try {
    await verifyRequest(event);
    if (event.httpMethod !== "GET") return json(405, { error: "Method not allowed" });
    await loadSettings();
    const sheetId = optSetting("peptide_ops_sheet_id").trim();
    const tab = optSetting("peptide_ops_tab").trim();
    if (!sheetId || !tab) return json(200, { configured: false, orders: [] });

    let rows;
    try {
      rows = await readRange(sheetId, `'${tab.replace(/'/g, "''")}'!A:M`);
    } catch (err) {
      return json(200, { configured: true, error: `The Peptide Ops sheet could not be read: ${err.message}. Check that it is shared with the app's service account.`, orders: [] });
    }
    // Data starts under the header row (the row whose first cell is "Status"); fall back to row 3.
    let headerIdx = rows.findIndex((r) => String(r[0] || "").trim().toLowerCase() === "status");
    if (headerIdx === -1) headerIdx = 1;
    const orders = [];
    rows.slice(headerIdx + 1).forEach((r, i) => {
      if (!r.some((v) => String(v || "").trim() !== "")) return;
      const o = { id: headerIdx + 2 + i };
      COLS.forEach((c, k) => { o[c] = String(r[k] === undefined ? "" : r[k]).trim(); });
      orders.push(o);
    });
    return json(200, { configured: true, orders, ownerNames: parseNames(optSetting("peptide_ops_owner_names")), fetchedAt: new Date().toISOString() });
  } catch (err) {
    return errorResponse(err);
  }
};
