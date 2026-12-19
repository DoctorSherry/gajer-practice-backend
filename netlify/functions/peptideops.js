// The Peptide Ops order sheet (the "Peptide Master Sheet"), inside this app: list, add, edit (with a change
// history) and, for admins only, delete. The sheet stays the database. Sheet and tab names, statuses and
// choices all come from the Settings tab, never from code. The daily reminder emails are sent from here too
// (see _lib/peptideReminders.js and the peptide-reminders scheduled function).
const { readRange, appendRow, updateRange, clearRange } = require("./_lib/sheets");
const { verifyRequest } = require("./_lib/auth");
const { json, errorResponse, corsHeaders } = require("./_lib/rows");
const { loadSettings, optSetting, isAdminEmail, saveSetting } = require("./_lib/settings");
const reminders = require("./_lib/peptideReminders");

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

const clean = (v, n = 500) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, n);
// The team list managed inside the app lives on the Settings tab (peptide_ops_team), comma separated.
const teamOf = () => optSetting("peptide_ops_team").split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

// Send the reminder emails now (admins only), from this app. "preview" only describes who would be emailed.
async function sendRemindersNow(preview) {
  try {
    const r = await reminders.run({ dryRun: !!preview });
    return { status: 200, body: { ok: true, preview: !!preview, sent: r.sent, count: r.count, recipients: r.recipients, message: r.message } };
  } catch (err) {
    return { status: 502, body: { error: `${err.message} Nothing was sent.` } };
  }
}

const AUDIT_HEAD = ["Timestamp", "User", "Order Id", "Action", "Field", "Old Value", "New Value"];

async function loadSheet() {
  const sheetId = optSetting("peptide_ops_sheet_id").trim();
  const tab = optSetting("peptide_ops_tab").trim();
  if (!sheetId || !tab) return null;
  const range = `'${tab.replace(/'/g, "''")}'`;
  const rows = await readRange(sheetId, `${range}!A:M`);
  // Data starts under the header row (the row whose first cell is "Status"); fall back to row 3.
  let headerIdx = rows.findIndex((r) => String(r[0] || "").trim().toLowerCase() === "status");
  if (headerIdx === -1) headerIdx = 1;
  return { sheetId, tab, range, rows, headerIdx, firstData: headerIdx + 2 };
}
const rowToOrder = (r, id) => { const o = { id }; COLS.forEach((c, k) => { o[c] = String(r[k] === undefined ? "" : r[k]).trim(); }); return o; };

async function audit(sheetId, who, id, action, field, oldV, newV) {
  const tab = optSetting("peptide_ops_audit_tab").trim();
  if (!tab) return; // no history tab named in Settings: edits still save, there is just no trail
  try { await appendRow(sheetId, `'${tab}'`, [new Date().toISOString(), who, id, action, field, oldV, newV]); } catch { /* the trail is best effort and must never block the real edit */ }
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: corsHeaders(), body: "" };
  try {
    const who = await verifyRequest(event);
    await loadSettings();
    const admin = isAdminEmail(who.email);
    const method = event.httpMethod;
    const qs = event.queryStringParameters || {};

    // ---- change history for one order ----
    if (method === "GET" && qs.history) {
      const sheetId = optSetting("peptide_ops_sheet_id").trim();
      const tab = optSetting("peptide_ops_audit_tab").trim();
      let rows = [];
      if (!tab) return json(200, { history: [], note: "No history tab is named in Settings (peptide_ops_audit_tab)." });
      try { rows = await readRange(sheetId, `'${tab}'!A:G`); } catch { return json(200, { history: [] }); }
      const want = Number(qs.history);
      const history = rows.slice(1).filter((r) => Number(r[2]) === want).reverse().slice(0, 50)
        .map((r) => ({ at: String(r[0] || ""), user: r[1] || "", action: r[3] || "", field: r[4] || "", oldValue: r[5] || "", newValue: r[6] || "" }));
      return json(200, { history });
    }

    if (method === "GET") {
      const sheetId = optSetting("peptide_ops_sheet_id").trim();
      const tab = optSetting("peptide_ops_tab").trim();
      if (!sheetId || !tab) return json(200, { configured: false, orders: [] });
      let sh;
      try {
        sh = await loadSheet();
      } catch (err) {
        return json(200, { configured: true, error: `The Peptide Ops sheet could not be read: ${err.message}. Check that it is shared with the app's service account.`, orders: [] });
      }
      const orders = [];
      let hiddenOld = 0;
      sh.rows.slice(sh.headerIdx + 1).forEach((r, i) => {
        if (!r.some((v) => String(v || "").trim() !== "")) return;
        const o = rowToOrder(r, sh.firstData + i);
        // Orders that started before the "orders since" date in Settings count as done and are not shown.
        if (!reminders.onOrAfterCutoff(o)) { hiddenOld++; return; }
        orders.push(o);
      });
      const since = reminders.sinceDate();
      const statuses = [...new Set([...optSetting("peptide_ops_statuses").split(/[,;]+/).map((x) => x.trim()).filter(Boolean), ...orders.map((o) => o.status).filter(Boolean)])];
      const yesNo = optSetting("peptide_ops_yes_no").split(/[,;]+/).map((x) => x.trim()).filter(Boolean);
      return json(200, { configured: true, orders, statuses, yesNo, isAdmin: admin, ownerNames: parseNames(optSetting("peptide_ops_owner_names")), team: teamOf(), since: since ? since.toISOString().slice(0, 10) : "", hiddenOld, canRemind: admin, remindersOn: /^(yes|true|on|1)$/i.test(optSetting("peptide_ops_reminders_enabled").trim()), fetchedAt: new Date().toISOString() });
    }

    // ---- team list and reminders (admins only) ----
    if (method === "POST" && event.body && /"action"\s*:/.test(event.body)) {
      const act = JSON.parse(event.body);
      if (!["addTeam", "removeTeam", "sendReminders", "previewReminders"].includes(act.action)) return json(400, { error: "Unknown action." });
      if (!admin) return json(403, { error: "Only admins can do that." });
      if (act.action === "sendReminders" || act.action === "previewReminders") { const r = await sendRemindersNow(act.action === "previewReminders"); return json(r.status, r.body); }
      const name = clean(act.name, 60).replace(/[,;]/g, " ").replace(/\s+/g, " ").trim();
      if (!name) return json(400, { error: "Enter a name." });
      let team = teamOf();
      if (act.action === "addTeam") { if (!team.some((t) => sameName(t, name))) team.push(name); }
      else team = team.filter((t) => !sameName(t, name));
      await saveSetting("peptide_ops_team", team.join(", "), "Team members you can pick as the owner of a Peptide Ops order (added and removed on the Peptide Ops page by an admin). Separate with commas.");
      return json(200, { ok: true, team });
    }

    // ---- add / edit / delete (the spreadsheet stays the database) ----
    const sh = await loadSheet();
    if (!sh) return json(400, { error: "Peptide Ops is not set up in the Settings tab." });
    const body = JSON.parse(event.body || "{}");
    const pick = (f) => { const out = {}; COLS.forEach((c) => { if (f && f[c] !== undefined) out[c] = clean(f[c], c === "notes" ? 1500 : 300); }); return out; };

    if (method === "POST") {
      const f = pick(body.fields);
      if (!f.ptName && !f.peptide) return json(400, { error: "Enter at least the patient name or the peptide." });
      const stamp = `[added via app by ${who.email} on ${new Date().toLocaleDateString("en-US")}]`;
      f.notes = f.notes ? `${f.notes} ${stamp}` : stamp;
      await appendRow(sh.sheetId, `${sh.range}!A:M`, COLS.map((c) => f[c] ?? ""));
      const after = await loadSheet();
      const id = after.firstData + after.rows.slice(after.headerIdx + 1).length - 1;
      await audit(sh.sheetId, who.email, id, "Created", "", "", "");
      return json(201, { ok: true, id });
    }

    const id = Number(body.id);
    if (!id || id < sh.firstData) return json(400, { error: "That is not a valid order." });
    const existingRow = sh.rows[id - 1];
    if (!existingRow || !existingRow.some((v) => String(v || "").trim() !== "")) return json(404, { error: `Row ${id} no longer has an order. Reload the list.` });
    const last = "M";

    if (method === "PATCH") {
      const f = pick(body.fields);
      const merged = COLS.map((c, k) => (f[c] !== undefined ? f[c] : String(existingRow[k] === undefined ? "" : existingRow[k])));
      await updateRange(sh.sheetId, `${sh.range}!A${id}:${last}${id}`, merged);
      for (let k = 0; k < COLS.length; k++) {
        const o = String(existingRow[k] === undefined ? "" : existingRow[k]), n = String(merged[k]);
        if (o !== n) await audit(sh.sheetId, who.email, id, "Updated", COLS[k], o, n);
      }
      return json(200, { ok: true, order: rowToOrder(merged, id) });
    }

    if (method === "DELETE") {
      if (!admin) return json(403, { error: "Only admins can delete an order." });
      await clearRange(sh.sheetId, `${sh.range}!A${id}:${last}${id}`);
      await audit(sh.sheetId, who.email, id, "Deleted", "", "", "");
      return json(200, { ok: true });
    }
    return json(405, { error: "Method not allowed" });
  } catch (err) {
    return errorResponse(err);
  }
};
