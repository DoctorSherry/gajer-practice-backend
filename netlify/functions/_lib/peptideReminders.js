// Daily Peptide Ops reminders, sent from this app (replaces the old Peptide Ops Apps Script).
// One email per team member listing the open orders assigned to them, an email to the admins about orders
// nobody owns, and (only if a chat link is set up) one summary message in Google Chat.
// Every rule comes from the Settings tab: which statuses count, who gets email, the send hour, the cut-off date.
const { readRange } = require("./sheets");
const { optSetting, saveSetting, loadSettings, tz } = require("./settings");

const csv = (text) => String(text || "").split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
const pairs = (text) => { const m = {}; csv(text).forEach((p) => { const i = p.indexOf("="); if (i > 0) m[p.slice(0, i).trim().toUpperCase()] = p.slice(i + 1).trim(); }); return m; };

// "PG=Patrick, MS=Michael, Unkn=Unassigned" -> [{ key, name, email }]; "Unassigned" is not a person.
function directory() {
  const names = pairs(optSetting("peptide_ops_owner_names"));
  const emails = pairs(optSetting("peptide_ops_owner_emails"));
  const domain = (optSetting("peptide_ops_email_domain").trim() || senderOf().split("@")[1] || "").replace(/^@/, "");
  const people = [];
  Object.keys(names).forEach((key) => {
    const name = names[key];
    if (/^unassigned$/i.test(name) || /^unkn/i.test(key)) return;
    const email = (emails[key] || (domain ? `${name.split(/\s+/)[0].toLowerCase()}@${domain}` : "")).toLowerCase();
    if (email) people.push({ key, name, email });
  });
  return people;
}
function senderOf() { return optSetting("peptide_ops_reminder_sender").trim().toLowerCase(); }
function appUrl() { return optSetting("peptide_ops_app_url").trim() || "https://gajer-practice.netlify.app"; }

function findPerson(people, rawOwner) {
  const v = String(rawOwner || "").trim().toLowerCase();
  if (!v) return null;
  return people.find((p) => v === p.key.toLowerCase() || v === p.name.toLowerCase() || v.split(/\s+/)[0] === p.name.split(/\s+/)[0].toLowerCase()) || null;
}

// The patient cell starts with a date of birth; reminders carry the name only.
const patientLabel = (pt) => String(pt || "").replace(/^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\s*/, "").trim() || "Unnamed patient";

function parseDate(v) {
  const s = String(v || "").trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  const d = m ? new Date(Date.UTC(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1] - 1, +m[2])) : new Date(s);
  return isNaN(d.getTime()) ? null : d;
}
const ageDays = (d, now) => (d ? Math.max(0, Math.floor((now.getTime() - d.getTime()) / 86400000)) : null);
const ageLabel = (d, now) => (d ? `${ageDays(d, now)}d open` : "age unknown");

/** Local date parts in the practice's time zone (the timezone setting). */
function localParts(now, zone) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" });
  const p = {}; f.formatToParts(now).forEach((x) => { p[x.type] = x.value; });
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), weekday: p.weekday };
}

/** Is today's automatic send due right now? */
function isDue(now, opts) {
  const lp = localParts(now, opts.zone);
  if (opts.weekdaysOnly && (lp.weekday === "Sat" || lp.weekday === "Sun")) return { due: false, why: "weekend" };
  if (lp.hour < opts.hour) return { due: false, why: "too early" };
  if (opts.lastSent === lp.date) return { due: false, why: "already sent today" };
  return { due: true, today: lp.date };
}

async function loadOrders() {
  const sheetId = optSetting("peptide_ops_sheet_id").trim();
  const tab = optSetting("peptide_ops_tab").trim();
  if (!sheetId || !tab) throw new Error("Peptide Ops is not set up in the Settings tab.");
  const rows = await readRange(sheetId, `'${tab.replace(/'/g, "''")}'!A:M`);
  let h = rows.findIndex((r) => String(r[0] || "").trim().toLowerCase() === "status");
  if (h === -1) h = 1;
  const orders = [];
  rows.slice(h + 1).forEach((r, i) => {
    if (!r.some((v) => String(v || "").trim() !== "")) return;
    orders.push({ id: h + 2 + i, status: String(r[0] || "").trim(), dateInitialized: String(r[1] || "").trim(), owner: String(r[2] || "").trim(), ptName: String(r[3] || "").trim() });
  });
  return orders;
}

/** The "orders since" date from Settings (null = no cut-off). Orders started before it count as done and are not shown or reminded about. */
function sinceDate() { return parseDate(optSetting("peptide_ops_orders_since")); }
/** Keep an order when it has no readable date (never hide something by mistake) or it started on/after the cut-off. */
function onOrAfterCutoff(order) { const since = sinceDate(); if (!since) return true; const d = parseDate(order.dateInitialized); return !d || d >= since; }

function flaggedStatuses() {
  const own = csv(optSetting("peptide_ops_flagged_statuses"));
  if (own.length) return own;
  return csv(optSetting("peptide_ops_statuses")).filter((s) => !/^complete/i.test(s));
}

/** Work out who would be told what. Sends nothing. */
async function plan(now = new Date()) {
  const people = directory();
  const statuses = flaggedStatuses().map((s) => s.toLowerCase());
  const all = (await loadOrders()).filter((o) => statuses.includes(o.status.toLowerCase()));
  const flagged = all.filter(onOrAfterCutoff);
  const groups = {}; const unassigned = [];
  flagged.forEach((o) => {
    const p = findPerson(people, o.owner);
    if (!p) { unassigned.push(o); return; }
    (groups[p.key] = groups[p.key] || { person: p, orders: [] }).orders.push(o);
  });
  return { groups, unassigned, total: flagged.length, skippedOld: all.length - flagged.length, now };
}

function emailFor(person, orders, now) {
  const n = orders.length;
  const lines = orders.map((o) => ` • ${o.status} — ${patientLabel(o.ptName)} (row ${o.id}, ${ageLabel(parseDate(o.dateInitialized), now)})`).join("\n");
  return {
    to: person.email,
    subject: `Peptide Ops: you have ${n} pending order${n === 1 ? "" : "s"}`,
    text: `Hi ${person.name.split(/\s+/)[0]},\n\nThese orders are flagged and assigned to you:\n\n${lines}\n\nOpen the app to resolve them: ${appUrl()}\n\n— Peptide Ops (automatic reminder)`,
  };
}

function adminEmails() { return csv(optSetting("admin_emails").replace(/\s+/g, ",")).map((e) => e.toLowerCase()); }

function unassignedEmail(orders, now, to) {
  const lines = orders.map((o) => ` • ${o.status} — ${patientLabel(o.ptName)} (row ${o.id}, ${ageLabel(parseDate(o.dateInitialized), now)})`).join("\n");
  return { to, subject: `Peptide Ops: ${orders.length} pending order${orders.length === 1 ? "" : "s"} have no owner`, text: `These flagged orders have no owner the app recognizes. Please assign one:\n\n${lines}\n\n${appUrl()}` };
}

const rfc2822 = (from, m) => {
  const enc = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=`);
  return Buffer.from([`From: ${from}`, `To: ${m.to}`, `Subject: ${enc(m.subject)}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", Buffer.from(m.text, "utf8").toString("base64")].join("\r\n")).toString("base64url");
};

// Sends one email through the Gmail API as the sender in Settings, using the app's own Google service account
// (a Workspace admin must allow that account to send mail once; see the error text below if they have not).
async function gmailSend(from, m) {
  const { google } = require("googleapis");
  let key = (process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || "").trim().replace(/^["']|["']$/g, "");
  key = (key.includes("\\n") ? key.replace(/\\n/g, "\n") : key).replace(/\r\n/g, "\n");
  const auth = new google.auth.JWT({ email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL, key, scopes: ["https://www.googleapis.com/auth/gmail.send"], subject: from });
  try {
    await google.gmail({ version: "v1", auth }).users.messages.send({ userId: "me", requestBody: { raw: rfc2822(from, m) } });
  } catch (err) {
    const msg = String((err && (err.message || (err.response && err.response.data && err.response.data.error_description))) || "");
    if (/unauthorized_client|not authorized|delegation|invalid_grant/i.test(msg)) {
      const e = new Error(`Google has not yet allowed this app to send email as ${from}. A Google Workspace admin needs to authorize the app's service account for the "gmail.send" permission once (Admin console, Security, API controls, Domain-wide delegation).`);
      e.setup = true; throw e;
    }
    throw err;
  }
}

async function chatPost(groups, unassigned) {
  const url = (process.env.PEPTIDE_OPS_CHAT_WEBHOOK_URL || "").trim();
  if (!url) return "not set up";
  const keys = Object.keys(groups).sort();
  const counts = (os) => { const c = {}; os.forEach((o) => { c[o.status] = (c[o.status] || 0) + 1; }); return Object.keys(c).sort().map((k) => `${c[k]} ${k}`).join(", "); };
  const build = (mention) => {
    if (!keys.length && !unassigned.length) return `*Peptide Ops — daily check*\nNo orders pending. Nothing needs follow-up today.\n${appUrl()}`;
    const lines = keys.map((k) => `• ${mention ? `<users/${groups[k].person.email}>` : groups[k].person.name} — ${groups[k].orders.length} pending (${counts(groups[k].orders)})`);
    if (unassigned.length) lines.push(`• Unassigned — ${unassigned.length} pending (${counts(unassigned)})`);
    return `*Peptide Ops — pending orders*\n${lines.join("\n")}\nResolve them here: ${appUrl()}`;
  };
  const send = (text) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json; charset=UTF-8" }, body: JSON.stringify({ text }) });
  let r = await send(build(true));
  if (!r.ok) r = await send(build(false));
  return r.ok ? "sent" : `failed (${r.status})`;
}

/**
 * Send (or, with dryRun, only describe) the reminders.
 * deps.sendMail(from, message) can be swapped out in tests.
 */
async function run({ dryRun = false, now = new Date(), deps = {} } = {}) {
  const sendMail = deps.sendMail || gmailSend;
  const from = senderOf();
  const p = await plan(now);
  const summary = { count: p.total, skippedOld: p.skippedOld, owners: Object.keys(p.groups).length, unassigned: p.unassigned.length, recipients: [], failed: [], chat: "skipped", sent: false, dryRun };
  Object.keys(p.groups).forEach((k) => summary.recipients.push(p.groups[k].person.name));
  if (p.total === 0) {
    // Nobody is emailed, but the team chat still gets its regular "no orders pending" note.
    summary.message = "Nothing is flagged right now, so no emails were needed.";
    if (!dryRun) { try { summary.chat = await chatPost({}, []); } catch { summary.chat = "failed"; } if (summary.chat === "sent") summary.message += " The team chat was told: no orders pending."; }
    return summary;
  }
  if (dryRun) { summary.message = describe(summary, true); return summary; }
  if (!from) throw new Error('Reminders have no sender yet. Put the sending address (for example email@yourdomain) in the peptide_ops_reminder_sender row on the Settings tab.');

  summary.recipients = [];
  for (const k of Object.keys(p.groups)) {
    const g = p.groups[k];
    try { await sendMail(from, emailFor(g.person, g.orders, now)); summary.recipients.push(g.person.name); }
    catch (err) { if (err.setup) throw err; summary.failed.push(g.person.name); }
  }
  if (p.unassigned.length) {
    for (const to of adminEmails()) { try { await sendMail(from, unassignedEmail(p.unassigned, now, to)); } catch (err) { if (err.setup) throw err; } }
  }
  try { summary.chat = await chatPost(p.groups, p.unassigned); } catch { summary.chat = "failed"; }
  summary.sent = summary.recipients.length > 0;
  summary.message = describe(summary, false);
  return summary;
}

function describe(s, dry) {
  const who = s.recipients.join(", ") || "nobody";
  const old = s.skippedOld ? ` ${s.skippedOld} older order${s.skippedOld === 1 ? " is" : "s are"} left out because they started before the cut-off date.` : "";
  const un = s.unassigned ? ` ${s.unassigned} order${s.unassigned === 1 ? " has" : "s have"} no owner and ${dry ? "would be" : "was"} reported to the admins.` : "";
  const bad = s.failed.length ? ` These could not be emailed: ${s.failed.join(", ")}.` : "";
  return `${dry ? "Would email" : "Emailed"} ${s.recipients.length} team member${s.recipients.length === 1 ? "" : "s"} (${who}) about ${s.count} pending order${s.count === 1 ? "" : "s"}.${un}${old}${bad}`;
}

/** The hourly automatic run: does nothing unless reminders are switched on and today's send is due. */
async function runScheduled({ now = new Date(), deps = {} } = {}) {
  if (!/^(yes|true|on|1)$/i.test(optSetting("peptide_ops_reminders_enabled").trim())) return { skipped: "Automatic reminders are switched off in Settings." };
  const hour = Number(optSetting("peptide_ops_reminder_hour").trim());
  if (!Number.isFinite(hour) || optSetting("peptide_ops_reminder_hour").trim() === "") return { skipped: "peptide_ops_reminder_hour is not set in Settings." };
  const d = isDue(now, { zone: tz(), hour, weekdaysOnly: !/^(no|false|off|0)$/i.test(optSetting("peptide_ops_reminder_weekdays_only").trim()), lastSent: optSetting("peptide_ops_reminder_last_sent").trim() });
  if (!d.due) return { skipped: d.why };
  // Mark the day first so a slow or retried run can never email people twice.
  await saveSetting("peptide_ops_reminder_last_sent", d.today, "The last day the automatic reminders went out (the app fills this in; do not edit).");
  await loadSettings(); // saving clears the cached settings; read them again before sending
  try { return await run({ now, deps }); }
  catch (err) {
    // Nothing went out, so let the next hourly run try again today.
    try { await saveSetting("peptide_ops_reminder_last_sent", "", "The last day the automatic reminders went out (the app fills this in; do not edit)."); } catch { /* best effort */ }
    throw err;
  }
}

module.exports = { sinceDate, onOrAfterCutoff, run, runScheduled, plan, isDue, directory, findPerson, patientLabel, parseDate, localParts, flaggedStatuses };
