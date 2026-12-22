// Admin-only: fix a catalog row whose Strength cell cannot be read as milligrams, straight from the Data checks
// page. It writes the corrected strength into that one cell of the supplier price sheet (nothing else is
// touched), and the next catalog read picks it up. Prices, doses and every pricing rule stay exactly as they are.
const { readRange, updateRange, colLetter } = require("./_lib/sheets");
const { verifyRequest } = require("./_lib/auth");
const { loadSettings, isAdminEmail } = require("./_lib/settings");
const { parseStrengthInfo, toNumber, json, errorResponse, corsHeaders } = require("./_lib/rows");

const NAME_KEYS = ["product", "peptide", "name", "item", "product name", "peptide name"];
const FORMAT_KEYS = ["format", "delivery", "type", "delivery format"];
const STRENGTH_KEYS = ["strength", "size", "strength (mg)", "strength_mg", "mg", "volume"];
const PRICE_KEYS = ["price", "wholesale", "cost", "wholesale price", "office cost"];
const col = (headers, keys) => headers.findIndex((h) => keys.includes(h));
const unreadable = (v) => { const i = parseStrengthInfo(v); return !(i.strengthMg > 0) && i.unitRecognized !== false; };

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: corsHeaders(), body: "" };
  try {
    const who = await verifyRequest(event);
    await loadSettings();
    if (!isAdminEmail(who.email)) return json(403, { error: "Only admins can fix catalog rows." });
    if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });
    const body = JSON.parse(event.body || "{}");
    const name = String(body.name || "").trim().toLowerCase();
    const format = String(body.format || "Vial").trim().toLowerCase();
    const strength = String(body.strength || "").trim().replace(/[\u0000-\u001F]/g, "").slice(0, 40);
    if (!name) return json(400, { error: "Which product is this for?" });
    const info = parseStrengthInfo(strength);
    if (!/\d\s*(mg|mcg)\b/i.test(strength) || !(info.strengthMg > 0)) return json(400, { error: 'Type the strength as a number with mg, for example "10mg" (or "500mcg").' });

    const sheetId = process.env.VENDOR_SHEET_ID;
    const range = process.env.VENDOR_RANGE || "Sheet1";
    const tab = range.split("!")[0].replace(/^'|'$/g, "");
    const rows = await readRange(sheetId, range);
    const headers = (rows[0] || []).map((h) => String(h || "").trim().toLowerCase());
    const iName = col(headers, NAME_KEYS), iFormat = col(headers, FORMAT_KEYS), iStrength = col(headers, STRENGTH_KEYS), iPrice = col(headers, PRICE_KEYS);
    if (iName === -1 || iStrength === -1) return json(422, { error: "The supplier sheet has no Product or Strength column the app can find, so it can't be fixed from here." });

    const hits = [];
    rows.slice(1).forEach((r, k) => {
      const rowName = String(r[iName] || "").trim().toLowerCase();
      const rowFormat = String((iFormat === -1 ? "Vial" : r[iFormat]) || "Vial").trim().toLowerCase();
      const price = iPrice === -1 ? 1 : toNumber(r[iPrice]);
      if (rowName === name && rowFormat === format && price > 0 && unreadable(r[iStrength])) hits.push(k + 2); // sheet row number
    });
    if (hits.length === 0) return json(404, { error: "That row no longer needs fixing, or it was changed in the sheet. Tap Check again." });
    if (hits.length > 1) return json(409, { error: "More than one row has this name, so I can't tell which to fix. Please fix it in the sheet." });

    try {
      await updateRange(sheetId, `'${tab.replace(/'/g, "''")}'!${colLetter(iStrength + 1)}${hits[0]}`, [strength]);
    } catch (err) {
      if (/permission|forbidden|403|protected|not have/i.test(String(err && err.message))) return json(403, { error: "The app's Google account can only read the supplier sheet. Share that sheet with the app's service account as an Editor to fix rows from here." });
      throw err;
    }
    console.log(`catalogfix: ${who.email} set strength of row ${hits[0]} (${body.name}, ${body.format}) to "${strength}"`);
    return json(200, { ok: true, row: hits[0] });
  } catch (err) {
    return errorResponse(err);
  }
};
