// Pep's "understanding" step. The browser sends only the question (patient names already swapped for
// "Patient 1", "Patient 2" ...), the last few chat lines, the doctors' names and today's date. Gemini
// works out WHAT is being asked and answers with a small JSON note such as
//   { "intent": "sales", "period": "month", "month": "2026-10" }
// The app then does the sums itself from the sheets, so numbers are never made up and no practice data
// is sent to Google. For "how do I..." questions Gemini also writes a short plain-language reply.
// Off until BOTH: the GEMINI_API_KEY environment variable exists, and Settings has assistant_ai_enabled = Yes.
// The model comes from assistant_model (with an optional assistant_model_backup) on the Settings tab.
const { verifyRequest } = require("./_lib/auth");
const { json, errorResponse, corsHeaders } = require("./_lib/rows");
const { loadSettings, optSetting } = require("./_lib/settings");

const MAX_QUESTION_CHARS = 600;
const TABS = ["home", "search", "plan", "customblend", "history", "insights", "frontdesk", "ordersoverview", "orders", "ordering", "peptideops", "orderreports", "journal", "import", "export", "admin"];
const INTENTS = ["sales", "doctor", "stage", "patient", "top_peptides", "peptide_ops", "payment_methods", "help", "unknown"];
const PERIODS = ["today", "yesterday", "this_week", "last_week", "this_month", "last_month", "month", "this_quarter", "last_quarter", "this_year", "last_year", "year", "all_time"];
const STAGES = ["pay", "toOrder", "transit", "late", "instr", "quotes", "none"];
const OPS = ["flagged", "workload", "completion"];

const GUIDE = `
You are Pep, the friendly helper inside "The Gajer Practice" clinic app (peptide quotes, orders and sales). Staff ask you questions.
Your job is to work out what the question is about and fill in the JSON fields. You never see the practice's numbers: the app calculates them after you reply, so NEVER put numbers, prices, totals or counts in "reply".

intent:
- "sales": money taken / sales / revenue / how much we made, for a time period. Fill period (and month as YYYY-MM when period is "month", or year as YYYY when period is "year"). If no period is said, use "this_month".
- "doctor": anything about a doctor (patients seen, orders, revenue, what is pending for them). Put their exact name from the DOCTORS list in "doctor", or leave it empty to mean all doctors. If they ask about one kind of order (waiting for payment, yet to order, on the way, late, waiting for instructions, open quotes) also fill "stage".
- "stage": orders in one state across the whole practice: pay = waiting for payment, toOrder = yet to order from the supplier, transit = on the way, late = late from the supplier, instr = waiting for instructions, quotes = quotes to follow up.
- "patient": about one patient. Put the patient exactly as written in the question (for example "Patient 3") in "patient".
- "top_peptides": best sellers. "payment_methods": which ways patients can pay.
- "peptide_ops": the Peptide Ops order sheet (flagged orders, who has how many, completion rate). Fill "ops".
- "help": how to do something in the app. Write a short, friendly, plain-language "reply" (2-5 short sentences, no numbers about the business) and set "tab" to the page to open.
- "unknown": anything else. Write a short friendly "reply" saying what you can help with.
Never give medical advice or dosing; for clinical questions say the doctor decides.

App guide (tabs): Home (today's summary) · Search & Quote, Treatment Plan, Custom Blend (build a protocol and quote; prices come from the sheets) · Patient History (a patient's quotes and visits) · Front Desk (record payments) · Orders (Overview, Patient orders, Peptide orders = the Peptide Ops sheet, Supplier ordering, Reports with the Doctors page) · Insights (sales from the Journal, patients) · Journal (log a sale, refunds) · Catalog (price list, read-only) · Export · Admin (admins: data checks and practice settings).
Tab ids: ${TABS.join(", ")}.
`.trim();

const SCHEMA = {
  type: "OBJECT",
  properties: {
    intent: { type: "STRING", enum: INTENTS },
    period: { type: "STRING", enum: PERIODS },
    month: { type: "STRING", description: "YYYY-MM, only when period is month" },
    year: { type: "STRING", description: "YYYY, only when period is year" },
    doctor: { type: "STRING", description: "exact name from DOCTORS, or empty for all doctors" },
    stage: { type: "STRING", enum: STAGES },
    patient: { type: "STRING" },
    ops: { type: "STRING", enum: OPS },
    reply: { type: "STRING", description: "only for help / unknown; no numbers" },
    tab: { type: "STRING", enum: [...TABS, "none"] },
  },
  required: ["intent"],
};

const clean = (s, n) => String(s == null ? "" : s).slice(0, n);
const pick = (v, list) => (list.includes(v) ? v : undefined);

/** Keeps only the fields and values the app understands. */
function tidy(raw, doctors) {
  const o = raw && typeof raw === "object" ? raw : {};
  const out = { intent: pick(o.intent, INTENTS) || "unknown" };
  const period = pick(o.period, PERIODS); if (period) out.period = period;
  if (/^\d{4}-\d{2}$/.test(String(o.month || ""))) out.month = o.month;
  if (/^\d{4}$/.test(String(o.year || ""))) out.year = o.year;
  const doc = doctors.find((d) => d.toLowerCase() === String(o.doctor || "").toLowerCase()); if (doc) out.doctor = doc;
  const stage = pick(o.stage, STAGES); if (stage && stage !== "none") out.stage = stage;
  if (/^Patient \d+$/.test(String(o.patient || "").trim())) out.patient = String(o.patient).trim();
  const ops = pick(o.ops, OPS); if (ops) out.ops = ops;
  if (o.reply && (out.intent === "help" || out.intent === "unknown")) out.reply = clean(o.reply, 900);
  const tab = pick(o.tab, TABS); if (tab) out.tab = tab;
  return out;
}

async function callGemini(model, key, system, contents) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { temperature: 0.1, maxOutputTokens: 600, responseMimeType: "application/json", responseSchema: SCHEMA },
    }),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: corsHeaders(), body: "" };
  try {
    await verifyRequest(event);
    if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });
    await loadSettings();

    const key = process.env.GEMINI_API_KEY || "";
    const on = /^(yes|y|true|on|1)$/i.test(optSetting("assistant_ai_enabled").trim());
    if (!key || !on) return json(200, { enabled: false, reply: "The AI helper is not switched on yet. An admin needs to add the Gemini key and set assistant_ai_enabled to Yes in the Settings tab." });

    let body;
    try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "Bad request" }); }
    const question = clean(body.question, MAX_QUESTION_CHARS).trim();
    if (!question) return json(400, { error: "Ask a question first." });
    const doctors = (Array.isArray(body.doctors) ? body.doctors : []).map((d) => clean(d, 80)).filter(Boolean).slice(0, 40);
    const today = /^\d{4}-\d{2}-\d{2}$/.test(String(body.today || "")) ? body.today : new Date().toISOString().slice(0, 10);
    const history = (Array.isArray(body.history) ? body.history : []).slice(-6)
      .map((m) => ({ role: m.from === "me" ? "user" : "model", parts: [{ text: clean(m.text, 400) }] }))
      .filter((m) => m.parts[0].text);
    // Gemini wants turns to alternate and start with the user.
    const turns = []; history.forEach((m) => { if (!turns.length && m.role !== "user") return; if (turns.length && turns[turns.length - 1].role === m.role) turns[turns.length - 1] = m; else turns.push(m); });
    if (turns.length && turns[turns.length - 1].role === "user") turns.pop();

    const notes = optSetting("assistant_notes").trim();
    const system = `${GUIDE}\n\nTODAY: ${today}\nDOCTORS: ${doctors.join("; ") || "(none listed)"}${notes ? `\n\nPractice notes:\n${clean(notes, 1500)}` : ""}`;
    const contents = [...turns, { role: "user", parts: [{ text: question }] }];

    const models = [optSetting("assistant_model"), optSetting("assistant_model_backup")].map((m) => String(m || "").trim().replace(/[^a-zA-Z0-9._-]/g, "")).filter(Boolean);
    if (!models.length) return json(200, { enabled: true, failed: true, reply: "The AI helper needs a model name: add assistant_model on the Settings tab." });

    let last = null;
    for (const model of models) {
      for (let attempt = 0; attempt < 2; attempt++) {
        last = await callGemini(model, key, system, contents);
        if (last.ok) {
          const text = ((last.data.candidates || [])[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
          let parsed = null;
          try { parsed = JSON.parse(text); } catch { const m = text.match(/\{[\s\S]*\}/); if (m) { try { parsed = JSON.parse(m[0]); } catch { parsed = null; } } }
          if (parsed) return json(200, { enabled: true, model, intent: tidy(parsed, doctors) });
          break; // a reply that isn't JSON: try the backup model
        }
        if (last.status !== 500 && last.status !== 503) break; // only retry when Google is busy
        await new Promise((r) => setTimeout(r, 700));
      }
    }
    const why = last && last.data && last.data.error && last.data.error.message ? last.data.error.message : `status ${last ? last.status : "?"}`;
    const limit = last && last.status === 429;
    return json(200, { enabled: true, failed: true, limit, reply: limit ? "I've used up today's free AI questions, so I can only answer the usual questions until tomorrow." : `The AI helper couldn't answer just now (${clean(why, 160)}).` });
  } catch (err) {
    return errorResponse(err);
  }
};
