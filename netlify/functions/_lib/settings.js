// Practice settings, read from the "Settings" tab of the App Data sheet (and the "Membership" tab),
// so nothing about the practice's rules is written into the code. Edit the sheet; the app picks the
// change up within a minute. If the tab can't be read the app says so instead of guessing a value.
const { readRange } = require("./sheets");

const TTL_MS = 60 * 1000;
let cache = null;      // { values, membership, at }
let inflight = null;

function sheetId() {
  const id = process.env.APP_DATA_SHEET_ID;
  if (!id) throw new Error("APP_DATA_SHEET_ID is not set.");
  return id;
}

async function fetchAll() {
  const [settingsRows, tierRows] = await Promise.all([
    readRange(sheetId(), "Settings"),
    readRange(sheetId(), "Membership"),
  ]);
  const values = {};
  settingsRows.slice(1).forEach((r) => {
    const k = (r[0] || "").toString().trim();
    if (k && /^[a-z0-9_]+$/.test(k)) values[k] = (r[1] ?? "").toString().trim();
  });
  const th = (tierRows[0] || []).map((h) => (h || "").toString().trim().toLowerCase());
  const col = (name) => th.findIndex((h) => h.startsWith(name));
  const iTier = col("tier"), iLabel = col("label"), iSlots = col("peptide slots"), iPct = col("peptide discount");
  if ([iTier, iLabel, iSlots, iPct].includes(-1)) {
    throw new Error('The Membership tab needs the columns: Tier, Label, Peptide slots per month, Peptide discount %.');
  }
  const membership = tierRows.slice(1)
    .filter((r) => (r[iTier] ?? "").toString().trim() !== "")
    .map((r) => ({
      tier: Number(r[iTier]),
      label: (r[iLabel] || "").toString().trim(),
      slots: Number(r[iSlots]) || 0,
      percentOff: Number(String(r[iPct] ?? "0").replace("%", "")) || 0,
    }))
    .sort((a, b) => a.tier - b.tier);
  if (!membership.length) throw new Error("The Membership tab has no tiers.");
  return { values, membership, at: Date.now() };
}

/** Load (or reuse for a minute) the settings. Falls back to the last good copy if the sheet hiccups. */
async function loadSettings() {
  if (cache && Date.now() - cache.at < TTL_MS) return cache;
  if (!inflight) {
    inflight = fetchAll()
      .then((c) => { cache = c; return c; })
      .catch((err) => {
        if (cache) return cache;
        throw new Error(`Practice settings could not be read from the Settings tab: ${err.message}`);
      })
      .finally(() => { inflight = null; });
  }
  return inflight;
}

function need() {
  if (!cache) throw new Error("Settings were used before they were loaded.");
  return cache;
}

/** A required text setting. Throws a plain message naming the missing key. */
function setting(key) {
  const v = need().values[key];
  if (v === undefined || v === "") throw new Error(`The Settings tab has no value for "${key}".`);
  return v;
}

/** A required numeric setting (whole or decimal, never negative). */
function numSetting(key) {
  const n = Number(setting(key));
  if (!Number.isFinite(n) || n < 0) throw new Error(`The setting "${key}" must be a number (it is "${setting(key)}").`);
  return n;
}

/** An optional text setting: "" when the row is missing or empty (never throws). */
function optSetting(key) {
  return ((cache && cache.values[key]) || "").toString();
}

/** True when this signed-in email is listed in the admin_emails setting (comma, semicolon or space separated). Nobody is an admin until the setting lists them. */
function isAdminEmail(email) {
  const mail = (email || "").toString().trim().toLowerCase();
  if (!mail) return false;
  return optSetting("admin_emails").split(/[,;\s]+/).map((e) => e.trim().toLowerCase()).filter(Boolean).includes(mail);
}

/** Forget the cached copy so the next read sees a change made through the app straight away. */
function clearSettingsCache() { cache = null; }

/** Change one Settings row (the Value column). Rows are added by editing the sheet; this only updates, or appends when the key is missing. */
async function saveSetting(key, value, description) {
  const { updateRange, appendRow } = require("./sheets");
  const rows = await readRange(sheetId(), "Settings");
  const i = rows.findIndex((r, n) => n > 0 && (r[0] || "").toString().trim() === key);
  if (i === -1) await appendRow(sheetId(), "Settings", [key, value, description || ""]);
  else await updateRange(sheetId(), `Settings!B${i + 1}`, [value]);
  clearSettingsCache();
}

const tz = () => setting("timezone");
const membershipTiers = () => need().membership;

module.exports = { clearSettingsCache, saveSetting, loadSettings, setting, optSetting, isAdminEmail, numSetting, tz, membershipTiers };
