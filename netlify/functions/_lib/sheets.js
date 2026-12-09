const { google } = require("googleapis");

let cachedAuth = null;

function getAuth() {
  if (cachedAuth) return cachedAuth;
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  let raw = (process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || "").trim();

  // Strip accidental wrapping quotes (happens if someone pastes the JSON
  // file's "private_key": "..." value including the outer quote marks).
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    raw = raw.slice(1, -1);
  }

  // Normalize line endings: handle both literal "\n" text (two characters)
  // and real newlines/CRLF, however it ended up after pasting into Netlify.
  let key = raw.includes("\\n") ? raw.replace(/\\n/g, "\n") : raw;
  key = key.replace(/\r\n/g, "\n").trim();

  if (!email) throw new Error("GOOGLE_SERVICE_ACCOUNT_EMAIL is missing.");
  if (!key.includes("BEGIN PRIVATE KEY") || !key.includes("END PRIVATE KEY")) {
    throw new Error(
      "GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY looks malformed — it should start with -----BEGIN PRIVATE KEY----- and end with -----END PRIVATE KEY-----, with no surrounding quote marks."
    );
  }

  cachedAuth = new google.auth.JWT({
    email,
    key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  return cachedAuth;
}

// One signed-in Sheets client is reused between calls (a fresh Google sign-in on every read was slow and used up
// the per-minute quota). It signs in again only when the token is missing or about to expire.
let cachedSheets = null;
async function getClient() {
  const auth = getAuth();
  const exp = auth.credentials && auth.credentials.expiry_date;
  if (!cachedSheets || !exp || exp - Date.now() < 60 * 1000) {
    await auth.authorize();
    cachedSheets = google.sheets({ version: "v4", auth });
  }
  return cachedSheets;
}

// Google answers "too many requests" (429) or a brief server hiccup (5xx) now and then. Retry twice with a short
// wait instead of showing the person an error for something that clears by itself.
async function withRetry(fn, only429) {
  let last;
  for (let i = 0; i < 3; i++) {
    try { return await fn(); }
    catch (err) {
      last = err;
      const code = Number(err && (err.code || (err.response && err.response.status)));
      const tooMany = code === 429 || /quota|rate limit/i.test(String(err && err.message));
      // Adding a row is retried only when Google says it did nothing (429), so a row is never added twice.
      const transient = only429 ? tooMany : tooMany || [500, 502, 503, 504].includes(code) || /ECONNRESET|ETIMEDOUT|socket hang up|EAI_AGAIN/i.test(String(err && err.message));
      if (!transient || i === 2) throw err;
      await new Promise((r) => setTimeout(r, 500 * (i + 1) + Math.floor(Math.random() * 300)));
    }
  }
  throw last;
}

// Reads that arrive within a few seconds of each other (several screens asking for the same tab) share one answer.
// Any write through this module clears the saved answers for that spreadsheet.
const READ_TTL_MS = 5000;
const readCache = new Map(); // "id|range" -> { at, promise }
const tabOfRange = (range) => { const i = String(range).lastIndexOf("!"); return (i < 0 ? String(range) : String(range).slice(0, i)).replace(/^'|'$/g, "").replace(/''/g, "'"); };
const forget = (id, range) => { const tab = tabOfRange(range); for (const k of readCache.keys()) if (k.startsWith(`${id}|`) && tabOfRange(k.slice(id.length + 1)) === tab) readCache.delete(k); };

/** Read a range (e.g. "Sheet1" or "Sheet1!A:Z") and return raw rows (array of arrays). */
async function readRange(spreadsheetId, range) {
  if (!spreadsheetId) throw new Error(`Missing spreadsheet ID for range "${range}"`);
  const key = `${spreadsheetId}|${range}`;
  const hit = readCache.get(key);
  if (hit && Date.now() - hit.at < READ_TTL_MS) return (await hit.promise).map((r) => r.slice());
  const promise = withRetry(async () => {
    const sheets = await getClient();
    const res = await sheets.spreadsheets.values.get({ spreadsheetId, range });
    return res.data.values || [];
  });
  readCache.set(key, { at: Date.now(), promise });
  promise.catch(() => readCache.delete(key));
  return (await promise).map((r) => r.slice());
}

/** Append one row to the end of a sheet/tab. */
async function appendRow(spreadsheetId, range, row) {
  await withRetry(async () => {
    const sheets = await getClient();
    await sheets.spreadsheets.values.append({ spreadsheetId, range, valueInputOption: "RAW", insertDataOption: "INSERT_ROWS", requestBody: { values: [row] } });
  }, true);
  forget(spreadsheetId, range);
}

/** Append several rows in one call (one visit producing multiple peptide lines). */
async function appendRows(spreadsheetId, range, rows) {
  await withRetry(async () => {
    const sheets = await getClient();
    await sheets.spreadsheets.values.append({ spreadsheetId, range, valueInputOption: "RAW", insertDataOption: "INSERT_ROWS", requestBody: { values: rows } });
  }, true);
  forget(spreadsheetId, range);
}

/** Overwrite an exact range (e.g. "Orders!A5:U5") with new values — used to
 * update a specific existing row in place (Orders tab operational fields). */
async function updateRange(spreadsheetId, range, values) {
  await withRetry(async () => {
    const sheets = await getClient();
    await sheets.spreadsheets.values.update({ spreadsheetId, range, valueInputOption: "RAW", requestBody: { values: [values] } });
  });
  forget(spreadsheetId, range);
}

/** Make sure a tab is at least `count` columns wide (new columns are added on the right).
 * A Google Sheet only has as many columns as it was created with, and writing past that fails. */
async function ensureColumns(spreadsheetId, tab, count) {
  const sheets = await getClient();
  const meta = await sheets.spreadsheets.get({ spreadsheetId, fields: "sheets.properties(sheetId,title,gridProperties(columnCount))" });
  const hit = (meta.data.sheets || []).find((s) => s.properties.title === tab);
  if (!hit) return;
  const have = hit.properties.gridProperties.columnCount;
  if (have >= count) return;
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests: [{ appendDimension: { sheetId: hit.properties.sheetId, dimension: "COLUMNS", length: count - have } }] },
  });
}

/** Empty a range without removing the rows (so no other row's position shifts). */
async function clearRange(spreadsheetId, range) {
  await withRetry(async () => {
    const sheets = await getClient();
    await sheets.spreadsheets.values.clear({ spreadsheetId, range });
  });
  forget(spreadsheetId, range);
}

/** 1 -> "A", 15 -> "O" */
function colLetter(n) {
  let s = "";
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

module.exports = { readRange, appendRow, appendRows, updateRange, ensureColumns, clearRange, colLetter };
