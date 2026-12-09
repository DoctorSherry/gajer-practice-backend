// GET /api/config — everything the app needs to know about the practice, read live from the sheets:
//   • Settings + Membership tabs of the App Data sheet (thresholds, time zone, tier rules)
//   • Payment methods and named discounts from the Transaction Journal workbook
// Nothing here is a built-in default: if a source can't be read, the response says which one and why.
const { readRange } = require("./_lib/sheets");
const { verifyRequest } = require("./_lib/auth");
const { json, errorResponse, corsHeaders, rowsToObjects } = require("./_lib/rows");
const { loadSettings, setting, numSetting, optSetting, membershipTiers, isAdminEmail } = require("./_lib/settings");
const { roleOf } = require("./_lib/journal");

const NUMERIC = [
  "pending_payment_alert_days", "shipment_due_soon_days", "pause_limit_days",
  "quote_follow_up_days", "supplier_late_after_days", "dashboard_trend_weeks",
];

let journalCache = null; // { at, paymentMethods, discounts }
const JOURNAL_TTL_MS = 5 * 60 * 1000;

async function loadJournalLists() {
  if (journalCache && Date.now() - journalCache.at < JOURNAL_TTL_MS) return journalCache;
  const id = setting("journal_sheet_id");
  const [payRows, discRows] = await Promise.all([
    readRange(id, setting("journal_payments_tab")),
    readRange(id, setting("journal_discounts_tab")),
  ]);
  const paymentMethods = rowsToObjects(payRows).map((r) => (r.Method || "").toString().trim()).filter(Boolean);
  const discounts = rowsToObjects(discRows)
    .map((r) => ({ name: (r.Name || "").toString().trim(), type: /percent|%|pct/i.test((r.Type || "").toString()) ? "percent" : "amount", value: Number(String(r.Value ?? "").replace(/[^0-9.]/g, "")) || 0 }))
    .filter((d) => d.name && d.value > 0);
  journalCache = { at: Date.now(), paymentMethods, discounts };
  return journalCache;
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: corsHeaders(), body: "" };
  try {
    const who = await verifyRequest(event);
    if (event.httpMethod !== "GET") return json(405, { error: "Method not allowed" });
    await loadSettings();

    const settings = {
      timezone: setting("timezone"),
      clinicName: setting("clinic_name"),
    };
    NUMERIC.forEach((k) => { settings[k] = numSetting(k); });
    // Optional: the practice's monthly revenue goal. Blank in the sheet = no goal ring on the dashboard.
    const goal = Number(optSetting("monthly_revenue_goal").replace(/[^0-9.]/g, ""));
    settings.monthly_revenue_goal = goal > 0 ? goal : null;
    // How often the open app re-reads the sheets (seconds). Blank or 0 = only on open / return.
    const refresh = Number(optSetting("auto_refresh_seconds").replace(/[^0-9.]/g, ""));
    settings.auto_refresh_seconds = refresh >= 15 ? refresh : 0;

    // "Who is online": how often (seconds) the open app checks in. 0 = off (presence_tab blank in Settings).
    const ping = Number(optSetting("presence_ping_seconds").replace(/[^0-9.]/g, "")) || 60;
    settings.presence_ping_seconds = optSetting("presence_tab").trim() ? Math.max(15, ping) : 0;

    const warnings = [];
    let paymentMethods = [], discounts = [];
    try {
      const j = await loadJournalLists();
      paymentMethods = j.paymentMethods; discounts = j.discounts;
      if (!paymentMethods.length) warnings.push("The journal's payment methods tab is empty.");
    } catch (err) {
      warnings.push(`Payment methods and discounts could not be read from the Transaction Journal: ${err.message}. Check that the sheet is shared with the app's service account.`);
    }

    // Who counts as an admin comes from the Settings tab (admin_emails); the list itself is never sent to the browser.
    const isAdmin = isAdminEmail(who.email);
    // The AI helper is offered only when the key exists on Netlify and the Settings tab says Yes.
    const aiAssistant = !!process.env.GEMINI_API_KEY && /^(yes|y|true|on|1)$/i.test(optSetting("assistant_ai_enabled").trim());
    // "restricted" = front-desk-only accounts listed on the journal's StaffAccess tab: they get the sales screens, not the money dashboards or setup lists.
    const journalRole = await roleOf(who.email);
    return json(200, { settings, membership: membershipTiers(), paymentMethods, discounts, warnings: isAdmin ? warnings : [], isAdmin, aiAssistant, journalRole });
  } catch (err) {
    return errorResponse(err);
  }
};
