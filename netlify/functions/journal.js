// The Transaction Journal, inside this app. One function, chosen by ?type=
//   GET    /api/journal                       -> everything the Journal screens need
//   GET    /api/journal?type=leads            -> website leads + unanswered questions (full access only)
//   POST   /api/journal?type=transaction      -> log a sale / save an edit / save a refund (upsert by id)
//   DELETE /api/journal?type=transaction      -> { ids: [...] }
//   POST|PATCH|DELETE /api/journal?type=customers|inventory|categories|payments|addendums|discounts
// The workbook and tab names come from the Settings tab. Rows are never removed, only emptied,
// so the old Transaction Journal app keeps working on the same sheet.
const { readRange, appendRow, updateRange, clearRange, colLetter } = require("./_lib/sheets");
const { verifyRequest } = require("./_lib/auth");
const { rowsToObjects, toNumber, json, errorResponse, corsHeaders } = require("./_lib/rows");
const { loadSettings, optSetting } = require("./_lib/settings");
const J = require("./_lib/journal");
const { loadPriceList, mergeProducts } = require("./_lib/pricelist");

class Forbidden extends Error { constructor(m) { super(m); this.name = "Forbidden"; this.statusCode = 403; } }

// Simple lists. `key` is the field that names a row; `full` = only full-access staff may change it.
const LISTS = {
  customers: { cols: ["Name", "DOB", "Notes"], key: "Name", full: false,
    from: (r) => ({ name: r.Name, dob: r.DOB || "N/A", notes: r.Notes || "" }),
    to: (f) => [f.name, f.dob || "N/A", f.notes || ""] },
  inventory: { cols: ["Name", "Category", "Unit", "Price"], key: "Name", full: true,
    from: (r) => ({ name: r.Name, category: r.Category, unit: r.Unit, price: toNumber(r.Price) }),
    to: (f) => [f.name, f.category, f.unit, Number(f.price) || 0] },
  categories: { cols: ["Category"], key: "Category", full: true,
    from: (r) => ({ name: r.Category }), to: (f) => [f.name] },
  payments: { cols: ["Method"], key: "Method", full: true,
    from: (r) => ({ name: r.Method }), to: (f) => [f.name] },
  addendums: { cols: ["Name", "Amount"], key: "Name", full: true,
    from: (r) => ({ name: r.Name, amount: toNumber(r.Amount) }), to: (f) => [f.name, Number(f.amount) || 0] },
  discounts: { cols: ["Name", "Type", "Value"], key: "Name", full: true,
    from: (r) => ({ name: r.Name, type: String(r.Type || "").trim().toLowerCase() === "flat" ? "flat" : "percent", value: toNumber(r.Value) }),
    to: (f) => [f.name, String(f.type).toLowerCase() === "flat" ? "flat" : "percent", Number(f.value) || 0] },
};
// Sheets headers are read by name; "Amount " (trailing space) etc. are matched after trimming in rowsToObjects.

const readList = async (kind) => rowsToObjects(await readRange(J.sheetId(), J.tab(kind))).filter((r) => r[LISTS[kind].key] && String(r[LISTS[kind].key]).trim()).map(LISTS[kind].from);

async function listWrite(kind, method, body, role) {
  const cfg = LISTS[kind];
  if (cfg.full && role !== "full") throw new Forbidden("Your account is limited to logging sales. Ask an admin for full access if you need this.");
  const id = J.sheetId(), range = J.tab(kind), last = colLetter(cfg.cols.length);
  const objects = rowsToObjects(await readRange(id, range));
  const nameOf = (r) => String(r[cfg.key] || "").trim().toLowerCase();
  const name = String(body.name || "").trim();
  if (method === "POST") {
    if (!name) return [400, { error: "A name is required." }];
    const original = String(body.originalName || "").trim();
    if (original) { // edit (rename allowed)
      const i = objects.findIndex((r) => nameOf(r) === original.toLowerCase());
      if (i === -1) return [404, { error: `"${original}" was not found.` }];
      if (kind === "inventory" && (body.price === undefined || isNaN(Number(body.price)))) return [400, { error: "A valid price is required." }];
      // Restricted staff never see dates of birth, so what they send back is blank: keep the one already on file.
      const keep = kind === "customers" && role !== "full" ? { dob: objects[i].DOB || "N/A" } : {};
      await updateRange(id, `${range}!A${i + 2}:${last}${i + 2}`, cfg.to({ ...body, ...keep, name }));
      return [200, { ...body, ...keep, name }];
    }
    if (objects.some((r) => nameOf(r) === name.toLowerCase())) return [409, { error: "That name already exists." }];
    if (kind === "inventory" && (!body.category || body.price === undefined || isNaN(Number(body.price)))) return [400, { error: "Name, category and a valid price are required." }];
    await appendRow(id, range, cfg.to({ ...body, name }));
    return [201, { ...body, name }];
  }
  if (method === "DELETE") {
    const i = objects.findIndex((r) => nameOf(r) === name.toLowerCase());
    if (i === -1) return [404, { error: `"${name}" was not found.` }];
    await clearRange(id, `${range}!A${i + 2}:${last}${i + 2}`);
    return [200, { deleted: name }];
  }
  return [405, { error: "Method not allowed" }];
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: corsHeaders(), body: "" };
  try {
    const staff = await verifyRequest(event);
    await loadSettings();
    const role = await J.roleOf(staff.email);
    const type = (event.queryStringParameters || {}).type || "";
    const method = event.httpMethod;
    const body = method === "GET" ? {} : JSON.parse(event.body || "{}");

    if (method === "GET" && !type) {
      const [rows, inventory, customers, categories, payments, addendums, discounts, priceList] = await Promise.all([
        readRange(J.sheetId(), J.tab("transactions")), readList("inventory"), readList("customers"), readList("categories"),
        readList("payments"), readList("addendums"), readList("discounts"), loadPriceList(),
      ]);
      const transactions = rowsToObjects(rows).filter((r) => r.TxnID).map(J.txnFromRow);
      return json(200, {
        role, email: staff.email,
        defaultLocation: J.defaultLocation(), locations: J.locations(),
        priceList: priceList.items, priceListError: priceList.error || "", priceListUrl: priceList.url || "",
        products: mergeProducts(priceList.items, inventory),
        transactions, inventory,
        customers: customers.map((c) => (role === "full" ? c : { name: c.name, dob: "", notes: c.notes })),
        categories: categories.map((c) => c.name), payments: payments.map((c) => c.name), addendums, discounts,
      });
    }

    if (method === "GET" && type === "leads") {
      if (role !== "full") throw new Forbidden("Leads are limited to full-access staff.");
      const read = async (k) => { try { return await readRange(J.sheetId(), J.tab(k)); } catch { return []; } };
      const [lr, qr] = await Promise.all([read("leads"), read("questions")]);
      const leads = rowsToObjects(lr).filter((r) => r.Name || r.Email).map((r) => ({ at: r.Timestamp || "", name: r.Name || "", email: r.Email || "", phone: r.Phone || "", location: r.Location || "", page: r["Page URL"] || "" }));
      const questions = rowsToObjects(qr).filter((r) => r.Question).map((r) => ({ at: r.Timestamp || "", question: r.Question || "", page: r["Page URL"] || "" }));
      return json(200, { leads, questions });
    }

    if (type === "transaction") {
      if (method === "POST") {
        const { date, customer, productName, payment } = body;
        if (!date || !customer || !productName || !payment) return json(400, { error: "Date, customer, product and payment method are required." });
        const record = {
          id: body.id || J.newTxnId(), date, location: J.locations().includes(body.location) ? body.location : J.defaultLocation(),
          customer, productName, price: body.price, qty: body.qty, discount: body.discount, addendum: body.addendum,
          total: body.total, payment, notes: body.notes, isRefund: !!body.isRefund, loggedBy: staff.email, loggedAt: new Date().toISOString(),
        };
        const { created } = await J.saveTransaction(record);
        return json(created ? 201 : 200, J.txnFromRow({ TxnID: record.id, Date: record.date, Location: record.location, Customer: record.customer, Product: record.productName, Price: record.price, Qty: record.qty, Discount: record.discount, Addendum: record.addendum, Total: record.total, Payment: record.payment, Notes: record.notes, IsRefund: record.isRefund ? "TRUE" : "FALSE", LoggedBy: record.loggedBy, LoggedAt: record.loggedAt }));
      }
      if (method === "DELETE") {
        const ids = Array.isArray(body.ids) ? body.ids : body.id ? [body.id] : [];
        if (!ids.length) return json(400, { error: "Nothing was selected to delete." });
        const objects = rowsToObjects(await readRange(J.sheetId(), J.tab("transactions")));
        const set = new Set(ids);
        const rowNums = objects.map((r, i) => (set.has(r.TxnID) ? i + 2 : null)).filter((n) => n !== null);
        for (const n of rowNums) await clearRange(J.sheetId(), `${J.tab("transactions")}!A${n}:${J.TXN_LAST}${n}`);
        return json(200, { deleted: rowNums.length });
      }
    }

    if (LISTS[type]) {
      if (method === "GET") return json(200, { items: await readList(type) });
      if (method === "PATCH") body.originalName = body.originalName || body.name;
      const [code, out] = await listWrite(type, method === "PATCH" ? "POST" : method, body, role);
      return json(code, out);
    }
    return json(400, { error: "Unknown request." });
  } catch (err) {
    return errorResponse(err);
  }
};
