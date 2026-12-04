
import { getUser } from "../_lib/auth.js";

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: JSON_HEADERS,
  });
}

function cleanText(value, maxLength = 500) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

// PUBLIC VISITOR REGISTRATION
export async function onRequestPost({ request, env }) {
  if (!env.DB) {
    return json({
      ok: false,
      error: "Database binding missing"
    }, 500);
  }

  const origin = request.headers.get("Origin");

  if (origin) {
    try {
      if (new URL(origin).origin !== new URL(request.url).origin) {
        return json({ ok: false, error: "Origin not allowed" }, 403);
      }
    } catch {
      return json({ ok: false, error: "Invalid origin" }, 403);
    }
  }

  if (!(request.headers.get("Content-Type") || "")
      .toLowerCase().includes("application/json")) {
    return json({ ok: false, error: "JSON required" }, 415);
  }

  const length = Number(request.headers.get("Content-Length") || 0);

  if (length > 16384) {
    return json({ ok: false, error: "Request too large" }, 413);
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON" }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "Invalid request" }, 400);
  }

  const lead = {
    name: cleanText(body.name, 120),
    facility: cleanText(body.facility, 180),
    mobile: cleanText(body.mobile, 40),
    email: cleanText(body.email, 254).toLowerCase(),
    category: cleanText(body.category, 120),
    product: cleanText(body.product, 180),
    volume: cleanText(body.volume, 120),
    notes: cleanText(body.notes, 2000),
    priority: cleanText(body.priority, 10) || "Warm",
    event: cleanText(body.event, 180),
  };
  let productModelId=null;
  if (body.product_model_id !== undefined && body.product_model_id !== null) {
    if (typeof body.product_model_id !== "string" ||
        !body.product_model_id.trim() ||
        body.product_model_id.trim().length > 64) {
      return json({ ok: false, error: "Invalid product model" }, 400);
    }
    productModelId=body.product_model_id.trim();
  }

  if (!lead.name || !lead.mobile ||
      !lead.category || !lead.product) {
    return json({
      ok: false,
      error: "Name, mobile, category and product are required"
    }, 400);
  }

  if (lead.mobile.replace(/\D/g, "").length < 7) {
    return json({ ok: false, error: "Invalid mobile number" }, 400);
  }

  if (lead.email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) {
    return json({ ok: false, error: "Invalid email" }, 400);
  }

  if (!["Hot", "Warm", "Cold"].includes(lead.priority)) {
    return json({ ok: false, error: "Invalid priority" }, 400);
  }

  const id = crypto.randomUUID();
  const ts = new Date().toISOString();

  try {
    const user = await getUser(request, env);
    if (user?.role === "staff") {
      return json({ ok: false, error: "Staff accounts cannot submit visitor registrations." }, 403);
    }

    const result=await env.DB.prepare(`
      INSERT INTO leads (
        id, ts, name, facility, mobile, email,
        category, product, volume, notes,
        priority, event, source, model_name_snapshot, model_price_cents_snapshot
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, m.model_name, m.price_cents
      FROM products p
      JOIN product_categories c ON c.id=p.category_id
      LEFT JOIN product_models m
        ON m.id=? AND m.product_id=p.id AND m.is_active=1
      WHERE c.name=? COLLATE NOCASE AND p.name=? COLLATE NOCASE
        AND c.is_active=1 AND p.is_active=1
        AND (? IS NULL OR m.id IS NOT NULL)
      LIMIT 1
    `).bind(
      id,
      ts,
      lead.name,
      lead.facility,
      lead.mobile,
      lead.email,
      lead.category,
      lead.product,
      lead.volume,
      lead.notes,
      lead.priority,
      lead.event,
      "qr",
      productModelId,
      lead.category,
      lead.product,
      productModelId
    ).run();
    if(!result.meta?.changes)return json({
      ok:false,
      error:"The selected category, product or model is no longer available. Please refresh and try again."
    },400);

    return json({
      ok: true,
      message: "Registration received",
      lead: { id, ts, ...lead, product_model_id:productModelId }
    }, 201);

  } catch (error) {
    console.error("lead registration",error);
    return json({
      ok: false,
      error: "Unable to save registration"
    }, 500);
  }
}

// Lead Bank retrieval remains protected until authentication is implemented.
export async function onRequestGet() {
  return json({
    ok: false,
    error: "Staff authentication is not yet enabled"
  }, 401);
}
