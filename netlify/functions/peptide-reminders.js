// Runs every hour (see netlify.toml). It does nothing unless automatic reminders are switched on in the
// Settings tab and it is the configured send hour on a send day; then it emails each team member their
// open Peptide Ops orders, once per day.
const { loadSettings, clearSettingsCache } = require("./_lib/settings");
const { runScheduled } = require("./_lib/peptideReminders");

exports.handler = async () => {
  try {
    clearSettingsCache();
    await loadSettings();
    const out = await runScheduled();
    console.log("peptide-reminders:", JSON.stringify(out));
    return { statusCode: 200, body: JSON.stringify(out) };
  } catch (err) {
    console.error("peptide-reminders failed:", err.message);
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};
