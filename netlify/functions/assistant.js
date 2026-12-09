// "Ask anything" helper for staff. The browser sends the question plus a read-only summary of the
// data it already loaded, with patient names swapped for aliases (Patient 1, Patient 2 ...), and
// this function asks Gemini to answer from that summary only. Nothing is written anywhere.
// It stays off until BOTH are true: the GEMINI_API_KEY environment variable exists on Netlify, and
// the Settings tab has assistant_ai_enabled = Yes. The model comes from assistant_model on the Settings tab.
const { verifyRequest } = require("./_lib/auth");
const { json, errorResponse, corsHeaders } = require("./_lib/rows");
const { loadSettings, optSetting } = require("./_lib/settings");

const MAX_CONTEXT_CHARS = 60000;
const MAX_QUESTION_CHARS = 1500;

const APP_GUIDE = `
You are the built-in helper for staff of a clinic, inside the "Peptide Protocol & Pricing" app. You answer questions about how to use the app and about the practice numbers in the DATA SNAPSHOT.
Rules:
- Use only the DATA SNAPSHOT and this guide. If the answer is not there, say you can't see it and say where in the app to look. Never guess or invent numbers, prices, doses or patients.
- You are read-only. You cannot change anything. Explain which tab to open and which button to press instead.
- Never give medical advice, dosing recommendations or diagnoses. For clinical questions say the doctor decides.
- Never calculate or change prices yourself. Prices come from the app's Quote screens.
- Patients appear as aliases such as "Patient 3". Use the alias exactly as written. Never try to guess real names.
- Keep answers short, in plain language, with line breaks or short lists when it helps. Money as $1,234.50.
- If a tab is relevant, end with the tab name on its own line like: OPEN: orders  (allowed values: home, search, plan, customblend, history, insights, frontdesk, orders, ordering, peptideops, import, export, admin, membership).

App guide (tabs on the left):
- Home / Search / Plan / Custom blend: pick a patient, search a peptide, build a protocol (dose, how often, how long) and the app prices it from the vendor sheet. Add to plan, then save the quote.
- Patient History: a patient's saved quotes and visits. Choose a quote to make it a purchase, revise it or export it.
- Orders (chips at the top): "Patient orders" lists every line with status; "Supplier ordering" is the to-order / ordered / in transit / late / received workflow with supplier order number, expected arrival and actual cost; "Peptide Ops" is the read-only view of the older Peptide Master Sheet.
- Front Desk: shows visits waiting for payment. Record the payment method (a "No Charge" or "Not collected" method is not counted as revenue), then the order moves on.
- Insights: sales, orders and supply charts for the owner. Revenue counts only money actually collected.
- Membership: tiers with monthly peptide slots and a discount percent.
- Catalog: read-only price list and protocols loaded from the sheets. Prices are changed in the sheet, never in the app.
- Admin (admins only): data gaps and setup warnings.
- The round logo button at the top switches Patient mode (hides staff tabs and prices) for showing a screen to a patient.
- Everything shown is read from the practice's Google Sheets when the app opens; use refresh/reload to sync again.
`.trim();

function clean(s, n) { return String(s == null ? "" : s).slice(0, n); }

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: corsHeaders(), body: "" };
  try {
    await verifyRequest(event);
    if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });
    await loadSettings();

    const key = process.env.GEMINI_API_KEY || "";
    const on = /^(yes|y|true|on|1)$/i.test(optSetting("assistant_ai_enabled").trim());
    if (!key || !on) {
      return json(200, { enabled: false, reply: "The AI helper is not switched on yet. An admin needs to add the Gemini key and set assistant_ai_enabled to Yes in the Settings tab." });
    }

    let body;
    try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "Bad request" }); }
    const question = clean(body.question, MAX_QUESTION_CHARS).trim();
    if (!question) return json(400, { error: "Ask a question first." });
    const snapshot = clean(body.snapshot, MAX_CONTEXT_CHARS);
    const history = (Array.isArray(body.history) ? body.history : []).slice(-6)
      .map((m) => ({ role: m.from === "me" ? "user" : "model", parts: [{ text: clean(m.text, 1500) }] }))
      .filter((m) => m.parts[0].text);

    const notes = optSetting("assistant_notes").trim();
    const system = `${APP_GUIDE}${notes ? `\n\nPractice notes from the Settings tab:\n${clean(notes, 3000)}` : ""}\n\nDATA SNAPSHOT (read-only, taken when the user asked):\n${snapshot || "(none)"}`;
    const model = optSetting("assistant_model").trim().replace(/[^a-zA-Z0-9._-]/g, "");
    if (!model) return json(200, { enabled: true, failed: true, reply: "The AI helper needs a model name: add assistant_model on the Settings tab." });

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [...history, { role: "user", parts: [{ text: question }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 900 },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const why = data && data.error && data.error.message ? data.error.message : `status ${res.status}`;
      return json(200, { enabled: true, failed: true, reply: `The AI helper couldn't answer just now (${clean(why, 160)}).` });
    }
    const text = ((data.candidates || [])[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
    return json(200, { enabled: true, reply: text || "I couldn't come up with an answer. Try asking in a different way." });
  } catch (err) {
    return errorResponse(err);
  }
};
