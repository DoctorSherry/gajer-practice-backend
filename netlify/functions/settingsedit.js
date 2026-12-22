// Admin-only: read and change the practice settings (the Settings tab of the App Data sheet) from inside the app.
// Only the Value column of rows that already exist can be changed, so nobody can invent a rule from here, and the
// Membership tab (tiers and discounts) is never touched. Changes are written to the sheet and picked up within a minute.
const { readRange, updateRange } = require("./_lib/sheets");
const { verifyRequest } = require("./_lib/auth");
const { loadSettings, isAdminEmail, clearSettingsCache } = require("./_lib/settings");
const { json, errorResponse, corsHeaders } = require("./_lib/rows");

const HIDDEN = new Set(["peptide_ops_reminder_last_sent"]); // filled in by the app itself
const sheetId = () => process.env.APP_DATA_SHEET_ID;
const cell = (v) => String(v == null ? "" : v);

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: corsHeaders(), body: "" };
  try {
    const who = await verifyRequest(event);
    await loadSettings();
    if (!isAdminEmail(who.email)) return json(403, { error: "Only admins can see or change settings." });
    const rows = await readRange(sheetId(), "Settings");
    if (event.httpMethod === "GET") {
      const settings = rows.slice(1).map((r) => ({ key: cell(r[0]).trim(), value: cell(r[1]), about: cell(r[2]) })).filter((s) => /^[a-z0-9_]+$/.test(s.key) && !HIDDEN.has(s.key));
      return json(200, { settings });
    }
    if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });
    const body = JSON.parse(event.body || "{}");
    const key = cell(body.key).trim();
    const value = cell(body.value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, 2000);
    if (HIDDEN.has(key)) return json(403, { error: "The app fills that one in itself." });
    const i = rows.findIndex((r, n) => n > 0 && cell(r[0]).trim() === key);
    if (i === -1) return json(404, { error: `There is no setting called "${key}". New settings are added in the sheet.` });
    const old = cell(rows[i][1]).trim();
    if (/^\d+(\.\d+)?$/.test(old) && value !== "" && !/^\d+(\.\d+)?$/.test(value)) return json(400, { error: `"${key}" is a number (it is ${old} now). Type a number.` });
    await updateRange(sheetId(), `Settings!B${i + 1}`, [value]);
    clearSettingsCache();
    console.log(`settingsedit: ${who.email} changed ${key} from "${old}" to "${value}"`);
    return json(200, { ok: true, key, value });
  } catch (err) {
    return errorResponse(err);
  }
};
