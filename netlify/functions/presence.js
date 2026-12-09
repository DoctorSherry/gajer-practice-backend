// "Who is online": each open copy of the app checks in about once a minute and gets back everyone seen
// recently. Check-ins are kept on a tab of the App Data sheet named in Settings (presence_tab), so nothing
// is stored in code or on a server. Blank presence_tab = feature off. How long counts as "online" comes
// from presence_window_seconds. Only name and last-seen time are kept (no patient information).
const { readRange, appendRow, updateRange } = require("./_lib/sheets");
const { verifyRequest } = require("./_lib/auth");
const { json, errorResponse, corsHeaders } = require("./_lib/rows");
const { loadSettings, optSetting } = require("./_lib/settings");

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: corsHeaders(), body: "" };
  try {
    const who = await verifyRequest(event);
    if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });
    await loadSettings();
    const tab = optSetting("presence_tab").trim();
    if (!tab) return json(200, { enabled: false, online: [] });
    const sheetId = process.env.APP_DATA_SHEET_ID;
    const windowMs = (Number(optSetting("presence_window_seconds").replace(/[^0-9.]/g, "")) || 150) * 1000;
    const range = `'${tab.replace(/'/g, "''")}'`;
    const now = Date.now();
    const email = String(who.email || "").toLowerCase();
    let rows;
    try { rows = await readRange(sheetId, `${range}!A:C`); }
    catch (err) { return json(200, { enabled: false, online: [], note: `The presence tab "${tab}" could not be read: ${err.message}` }); }
    const stamp = new Date(now).toISOString();
    const at = rows.findIndex((r, i) => i > 0 && String(r[0] || "").toLowerCase() === email);
    if (at === -1) await appendRow(sheetId, `${range}!A:C`, [email, who.name || email, stamp]);
    else await updateRange(sheetId, `${range}!A${at + 1}:C${at + 1}`, [email, who.name || email, stamp]);
    const seen = new Map(rows.slice(1).map((r) => [String(r[0] || "").toLowerCase(), { name: r[1] || r[0], at: Date.parse(r[2]) }]));
    seen.set(email, { name: who.name || email, at: now });
    const online = [...seen.entries()]
      .filter(([, v]) => Number.isFinite(v.at) && now - v.at <= windowMs)
      .map(([e, v]) => ({ email: e, name: v.name, secondsAgo: Math.max(0, Math.round((now - v.at) / 1000)) }))
      .sort((a, b) => a.secondsAgo - b.secondsAgo);
    return json(200, { enabled: true, online });
  } catch (err) {
    return errorResponse(err);
  }
};
