import { getUser } from "../_lib/auth.js";

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};
const MAX_PROJECT_LINE_CENTS = Math.floor(Number.MAX_SAFE_INTEGER/30);
const FIRST_PROJECT_TIMELINE_YEAR = 2027;
const INQUIRY_PREFERENCES = new Set([
  "Quotation",
  "Schedule for Product Presentation",
  "Schedule for Product Demonstration",
  "Product Catalog",
  "Product Brochure / Technical Specifications",
  "Information on Upcoming Events, Seminars, and Activities",
  "Others",
]);
const COMMUNICATION_METHODS = new Set(["Email","Phone Call","Viber","In-person Visit"]);
const SATISFACTION_OPTIONS = new Set(["Yes","No","Needs Improvement"]);
const HOSPITAL_TYPES = new Set([
  "Government Hospital",
  "Private Hospital",
  "Specialty Hospital",
  "Diagnostic / Imaging Center",
  "Medical Clinic",
  "Other",
]);
const ACQUIRED_BRANDS = new Set([
  "Mindray – Patient Monitoring",
  "Mindray – Life Support",
  "GE HealthCare – C-arm / Imaging Systems",
  "GE HealthCare – Contrast Media",
  "Baxter – Patient Support Systems (PSS)",
  "Others",
  "None yet",
]);
const PARTNERSHIP_DURATIONS = new Set([
  "Less than 1 year",
  "1–3 years",
  "4–5 years",
  "5–10 years",
  "More than 10 years",
  "Not yet a partner",
]);
const CONSENT_TEXT_VERSION = "vtc-privacy-consent-2026-12-05-v1";
const CONSENT_TEXT = "By submitting this form, I acknowledge that I voluntarily provide my personal information to Variance Trading Corporation for customer database management, market research, business communication, and relevant product and service updates, in accordance with the Data Privacy Act of 2012 (RA 10173).";

function latestProjectTimelineYear() {
  return Math.max(2031, new Date().getUTCFullYear() + 4);
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: JSON_HEADERS,
  });
}

function textValue(value, maxLength) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length <= maxLength ? text : null;
}

function validId(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 64;
}

function catalogSelection(column) {
  return `(SELECT ${column}
    FROM product_categories c
    JOIN products p ON p.category_id=c.id
    JOIN product_models m ON m.product_id=p.id
    WHERE c.id=? AND p.id=? AND m.id=?
      AND c.is_active=1 AND p.is_active=1 AND m.is_active=1
      AND c.solution_type='equipment' AND p.solution_type='equipment'
    LIMIT 1)`;
}

function selectionBindings(item) {
  return [item.category_id, item.product_id, item.product_model_id];
}

function equipmentInsert(env, leadId, item, lineNumber) {
  const selectCategory = catalogSelection("c.name");
  const selectProduct = catalogSelection("p.name");
  const selectModel = catalogSelection("m.model_name");
  const selectModelPrice = catalogSelection("m.price_cents");

  return env.DB.prepare(`INSERT INTO lead_equipment(
      id,lead_id,line_number,category_id,product_id,product_model_id,
      category_name_snapshot,product_name_snapshot,model_name_snapshot,
      model_price_cents_snapshot,quantity,unit_price_cents,subtotal_cents
    ) VALUES(
      ?,?,?,?,?,?,
      ${selectCategory},${selectProduct},${selectModel},
      ${selectModelPrice},?,${selectModelPrice},${selectModelPrice}*?
    )`).bind(
    crypto.randomUUID(),leadId,lineNumber,
    item.category_id,item.product_id,item.product_model_id,
    ...selectionBindings(item),...selectionBindings(item),...selectionBindings(item),
    ...selectionBindings(item),item.quantity,
    ...selectionBindings(item),...selectionBindings(item),item.quantity
  );
}

function consumableInsert(env, leadId, item, lineNumber) {
  const activeSelection = `FROM product_categories c
    JOIN products p ON p.category_id=c.id
    WHERE c.id=? AND p.id=? AND c.is_active=1 AND p.is_active=1
      AND c.solution_type='consumables' AND p.solution_type='consumables'
    LIMIT 1`;
  return env.DB.prepare(`INSERT INTO lead_consumables(
      id,lead_id,line_number,category_id,product_id,
      category_name_snapshot,product_name_snapshot,quantity
    ) VALUES(
      ?,?,?,?,?,(SELECT c.name ${activeSelection}),
      (SELECT p.name ${activeSelection}),?
    )`).bind(
    crypto.randomUUID(),leadId,lineNumber,item.category_id,item.product_id,
    item.category_id,item.product_id,item.category_id,item.product_id,item.quantity
  );
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ ok: false, error: "Database binding missing." }, 500);

  const origin = request.headers.get("Origin");
  if (origin) {
    try {
      if (new URL(origin).origin !== new URL(request.url).origin) {
        return json({ ok: false, error: "Origin not allowed." }, 403);
      }
    } catch {
      return json({ ok: false, error: "Invalid origin." }, 403);
    }
  }

  if (!(request.headers.get("Content-Type") || "").toLowerCase().includes("application/json")) {
    return json({ ok: false, error: "JSON required." }, 415);
  }
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 32768) return json({ ok: false, error: "Request too large." }, 413);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "Invalid request." }, 400);
  }

  const solutionType = Object.prototype.hasOwnProperty.call(body, "solution_type")
    ? body.solution_type
    : "equipment";
  if (solutionType !== "equipment" && solutionType !== "consumables") {
    return json({ ok: false, error: "Choose Equipment or Consumables." }, 400);
  }
  const lineField = solutionType === "equipment" ? "equipment" : "consumables";
  const otherLineField = solutionType === "equipment" ? "consumables" : "equipment";
  if (body[otherLineField] !== undefined && body[otherLineField] !== null &&
      (!Array.isArray(body[otherLineField]) || body[otherLineField].length > 0)) {
    return json({ ok: false, error: "A registration cannot mix Equipment and Consumables." }, 400);
  }

  const lead = {
    name: textValue(body.name, 120),
    facility: textValue(body.facility ?? "", 180),
    mobile: textValue(body.mobile, 40),
    email: textValue(body.email ?? "", 254)?.toLowerCase(),
    designation: textValue(body.designation ?? "", 120),
    department: textValue(body.department ?? "", 160),
    hospitalTypeOther: textValue(body.hospital_type_other ?? "", 200),
    brandsOther: textValue(body.brands_other ?? "", 500),
    timeline: solutionType === "equipment" ? textValue(body.project_timeline, 32) : null,
    remarks: textValue(body.remarks ?? "", 2000),
    event: textValue(body.event ?? "", 180),
    inquiryOther: textValue(body.inquiry_other ?? "", 500),
    customerFeedback: textValue(body.customer_feedback ?? "", 2000),
  };
  if ([lead.name, lead.facility, lead.mobile, lead.email, lead.remarks, lead.event,
    lead.inquiryOther, lead.customerFeedback, lead.designation, lead.department,
    lead.hospitalTypeOther, lead.brandsOther]
    .some(value => value === null)) {
    return json({ ok: false, error: "One or more fields exceed the allowed length." }, 400);
  }
  const age = body.age === undefined || body.age === null || body.age === ""
    ? null
    : body.age;
  if (age !== null && (!Number.isInteger(age) || age < 0 || age > 130)) {
    return json({ ok: false, error: "Age must be a whole number between 0 and 130." }, 400);
  }
  const hospitalType = body.hospital_type ?? "";
  if (hospitalType !== "" &&
      (typeof hospitalType !== "string" || !HOSPITAL_TYPES.has(hospitalType))) {
    return json({ ok: false, error: "Choose a valid healthcare institution type." }, 400);
  }
  if (hospitalType === "Other" && !lead.hospitalTypeOther) {
    return json({ ok: false, error: "Specify the healthcare institution type." }, 400);
  }
  if (hospitalType !== "Other" && lead.hospitalTypeOther) {
    return json({ ok: false, error: "Institution type details require Other." }, 400);
  }
  const existingClient = body.existing_client ?? "";
  if (existingClient !== "" && existingClient !== "Yes" && existingClient !== "No") {
    return json({ ok: false, error: "Choose Yes or No for existing client status." }, 400);
  }
  const acquiredBrands = body.acquired_brands === undefined ? [] : body.acquired_brands;
  if (!Array.isArray(acquiredBrands) || acquiredBrands.length > ACQUIRED_BRANDS.size ||
      acquiredBrands.some(value => typeof value !== "string" || !ACQUIRED_BRANDS.has(value)) ||
      new Set(acquiredBrands).size !== acquiredBrands.length) {
    return json({ ok: false, error: "Choose valid, non-duplicate acquired brands." }, 400);
  }
  if (acquiredBrands.includes("None yet") && acquiredBrands.length > 1) {
    return json({ ok: false, error: "None yet cannot be selected with other brands." }, 400);
  }
  if (acquiredBrands.includes("Others") && !lead.brandsOther) {
    return json({ ok: false, error: "Specify the other acquired brand or product." }, 400);
  }
  if (!acquiredBrands.includes("Others") && lead.brandsOther) {
    return json({ ok: false, error: "Other brand details require Others." }, 400);
  }
  const partnershipDuration = body.partnership_duration ?? "";
  if (partnershipDuration !== "" &&
      (typeof partnershipDuration !== "string" ||
        !PARTNERSHIP_DURATIONS.has(partnershipDuration))) {
    return json({ ok: false, error: "Choose a valid partnership duration." }, 400);
  }
  const inquiryPreferences=body.inquiry_preferences===undefined?[]:body.inquiry_preferences;
  if(!Array.isArray(inquiryPreferences)||inquiryPreferences.length>INQUIRY_PREFERENCES.size||
    inquiryPreferences.some(value=>typeof value!=="string"||!INQUIRY_PREFERENCES.has(value))||
    new Set(inquiryPreferences).size!==inquiryPreferences.length) {
    return json({ok:false,error:"Choose valid, non-duplicate inquiry preferences."},400);
  }
  if(inquiryPreferences.includes("Others")&&!lead.inquiryOther) {
    return json({ok:false,error:"Describe your other inquiry preference."},400);
  }
  if(!inquiryPreferences.includes("Others")&&lead.inquiryOther) {
    return json({ok:false,error:"Other inquiry text requires the Others preference."},400);
  }
  const communication=body.preferred_communication_method??null;
  if(communication!==null&&communication!==""&&
    (typeof communication!=="string"||!COMMUNICATION_METHODS.has(communication))) {
    return json({ok:false,error:"Choose a valid preferred communication method."},400);
  }
  const satisfaction=body.customer_satisfaction??null;
  if(satisfaction!==null&&satisfaction!==""&&
    (typeof satisfaction!=="string"||!SATISFACTION_OPTIONS.has(satisfaction))) {
    return json({ok:false,error:"Choose a valid customer satisfaction response."},400);
  }
  if(body.privacy_consent!==true) {
    return json({ok:false,error:"You must agree to the collection and processing of your personal information."},400);
  }
  if (!lead.name || !lead.mobile) {
    return json({ ok: false, error: "Full name and contact number are required." }, 400);
  }
  if (lead.mobile.replace(/\D/g, "").length < 7) {
    return json({ ok: false, error: "Invalid contact number." }, 400);
  }
  if (lead.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) {
    return json({ ok: false, error: "Invalid email address." }, 400);
  }
  if (solutionType === "equipment") {
    const timelineMatch = /^Q[1-4] (\d{4})$/.exec(lead.timeline);
    const timelineYear = timelineMatch ? Number(timelineMatch[1]) : null;
    if (timelineYear === null || timelineYear < FIRST_PROJECT_TIMELINE_YEAR ||
        timelineYear > latestProjectTimelineYear()) {
      return json({ ok: false, error: "Choose a valid project timeline quarter." }, 400);
    }
  }
  if (typeof body.for_rfq !== "boolean" || typeof body.for_prf !== "boolean") {
    return json({ ok: false, error: "RFQ and PRF selections must be provided." }, 400);
  }

  const submittedLines = body[lineField];
  const lineLabel = solutionType === "equipment" ? "equipment" : "consumable";
  if (!Array.isArray(submittedLines) || submittedLines.length < 1 || submittedLines.length > 30) {
    return json({ ok: false, error: `Add between one and 30 ${lineLabel} entries.` }, 400);
  }

  const lines = [];
  for (const item of submittedLines) {
    if (!item || typeof item !== "object" || Array.isArray(item) ||
        !validId(item.category_id) || !validId(item.product_id) ||
        !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000000) {
      return json({
        ok: false,
        error: solutionType === "equipment"
          ? "Each equipment entry needs a valid category, product, model, and quantity."
          : "Each consumable entry needs a valid category, product, and estimated quantity.",
      }, 400);
    }
    if (solutionType === "equipment" && !validId(item.product_model_id)) {
      return json({ ok: false, error: "Each equipment entry needs a valid category, product, model, and quantity." }, 400);
    }
    lines.push({
      category_id: item.category_id,
      product_id: item.product_id,
      quantity: item.quantity,
      ...(solutionType === "equipment" ? { product_model_id: item.product_model_id } : {}),
    });
  }

  const id = crypto.randomUUID();
  const ts = new Date().toISOString();
  const consentedAt=ts;
  try {
    const user = await getUser(request, env);
    if (user?.role === "staff") {
      return json({ ok: false, error: "Staff accounts cannot submit visitor registrations." }, 403);
    }

    let totalProjectCents=0;
    if (solutionType === "equipment") {
      for (const item of lines) {
        const model = await env.DB.prepare(`SELECT m.price_cents
          FROM product_categories c
          JOIN products p ON p.category_id=c.id
          JOIN product_models m ON m.product_id=p.id
          WHERE c.id=? AND p.id=? AND m.id=?
            AND c.is_active=1 AND p.is_active=1 AND m.is_active=1
            AND c.solution_type='equipment' AND p.solution_type='equipment'`)
          .bind(item.category_id,item.product_id,item.product_model_id).first();
        const priceCents = Number(model?.price_cents);
        const subtotalCents=priceCents*item.quantity;
        if (!model || !Number.isSafeInteger(priceCents) || priceCents < 0 ||
            !Number.isSafeInteger(subtotalCents) || subtotalCents>MAX_PROJECT_LINE_CENTS ||
            !Number.isSafeInteger(totalProjectCents+subtotalCents)) {
          return json({
            ok: false,
            error: "A selected catalog item is unavailable or its price is invalid. Refresh and try again.",
          }, 400);
        }
        totalProjectCents+=subtotalCents;
      }
    } else {
      for (const item of lines) {
        const product = await env.DB.prepare(`SELECT c.name AS category_name,p.name AS product_name
          FROM product_categories c
          JOIN products p ON p.category_id=c.id
          WHERE c.id=? AND p.id=? AND c.is_active=1 AND p.is_active=1
            AND c.solution_type='consumables' AND p.solution_type='consumables'`)
          .bind(item.category_id,item.product_id).first();
        if (!product) {
          return json({
            ok: false,
            error: "A selected category and product combination is unavailable. Refresh and try again.",
          }, 400);
        }
        item.category_name = product.category_name;
        item.product_name = product.product_name;
      }
    }

    const first = lines[0];
    let leadInsert;
    if (solutionType === "equipment") {
      leadInsert = env.DB.prepare(`INSERT INTO leads(
          id,ts,name,facility,mobile,email,category,product,volume,notes,
          priority,event,source,solution_type,model_name_snapshot,model_price_cents_snapshot,
          project_timeline,for_rfq,for_prf,remarks,inquiry_preferences_json,inquiry_other,
          preferred_communication_method,customer_satisfaction,customer_feedback,
          privacy_consent,privacy_consent_at,privacy_consent_text_version,
          age,designation,department,hospital_type,hospital_type_other,existing_client,
          acquired_brands_json,brands_other,partnership_duration
        )
        SELECT ?,?,?,?,?,?,c.name,p.name,NULL,NULL,'Warm',?,'qr','equipment',m.model_name,
          m.price_cents,?,?,?,?,?,?,?,?,?,1,?,?, ?,?,?,?,?,?,?,?,?
        FROM product_categories c
        JOIN products p ON p.category_id=c.id
        JOIN product_models m ON m.product_id=p.id
        WHERE c.id=? AND p.id=? AND m.id=?
          AND c.is_active=1 AND p.is_active=1 AND m.is_active=1
          AND c.solution_type='equipment' AND p.solution_type='equipment'`)
        .bind(id,ts,lead.name,lead.facility,lead.mobile,lead.email,lead.event,
          lead.timeline,Number(body.for_rfq),Number(body.for_prf),lead.remarks,
          JSON.stringify(inquiryPreferences),lead.inquiryOther||null,
          communication||null,satisfaction||null,lead.customerFeedback||null,
          consentedAt,CONSENT_TEXT_VERSION,
          age,lead.designation||null,lead.department||null,hospitalType||null,
          lead.hospitalTypeOther||null,existingClient||null,JSON.stringify(acquiredBrands),
          lead.brandsOther||null,partnershipDuration||null,
          first.category_id,first.product_id,first.product_model_id);
    } else {
      leadInsert = env.DB.prepare(`INSERT INTO leads(
          id,ts,name,facility,mobile,email,category,product,volume,notes,
          priority,event,source,solution_type,model_name_snapshot,model_price_cents_snapshot,
          project_timeline,for_rfq,for_prf,remarks,inquiry_preferences_json,inquiry_other,
          preferred_communication_method,customer_satisfaction,customer_feedback,
          privacy_consent,privacy_consent_at,privacy_consent_text_version,
          age,designation,department,hospital_type,hospital_type_other,existing_client,
          acquired_brands_json,brands_other,partnership_duration
        )
        SELECT ?,?,?,?,?,?,c.name,p.name,NULL,NULL,'Warm',?,'qr','consumables',
          NULL,NULL,NULL,?,?,?,?,?,?,?,?,1,?,?, ?,?,?,?,?,?,?,?,?
        FROM product_categories c
        JOIN products p ON p.category_id=c.id
        WHERE c.id=? AND p.id=? AND c.is_active=1 AND p.is_active=1
          AND c.solution_type='consumables' AND p.solution_type='consumables'`)
        .bind(id,ts,lead.name,lead.facility,lead.mobile,lead.email,lead.event,
          Number(body.for_rfq),Number(body.for_prf),lead.remarks,
          JSON.stringify(inquiryPreferences),lead.inquiryOther||null,
          communication||null,satisfaction||null,lead.customerFeedback||null,
          consentedAt,CONSENT_TEXT_VERSION,
          age,lead.designation||null,lead.department||null,hospitalType||null,
          lead.hospitalTypeOther||null,existingClient||null,JSON.stringify(acquiredBrands),
          lead.brandsOther||null,partnershipDuration||null,
          first.category_id,first.product_id);
    }

    const statements = [
      leadInsert,
      env.DB.prepare(`INSERT INTO lead_privacy_consent_history(
        id,lead_id,consent_status,consented_at,consent_text_version,consent_text_snapshot
      ) VALUES(?,?,1,?,?,?)`).bind(
        crypto.randomUUID(),id,consentedAt,CONSENT_TEXT_VERSION,CONSENT_TEXT
      ),
    ];
    lines.forEach((item,index) => statements.push(
      solutionType === "equipment"
        ? equipmentInsert(env,id,item,index+1)
        : consumableInsert(env,id,item,index+1)
    ));
    statements.push(env.DB.prepare(`SELECT id,ts,name,facility,mobile,email,category,product,
        volume,notes,priority,event,source,solution_type,model_name_snapshot,
        model_price_cents_snapshot,project_timeline,for_rfq,for_prf,remarks,
        inquiry_preferences_json,inquiry_other,preferred_communication_method,
        customer_satisfaction,customer_feedback,privacy_consent,privacy_consent_at,
        privacy_consent_text_version,age,designation,department,hospital_type,
        hospital_type_other,existing_client,acquired_brands_json,brands_other,
        partnership_duration
      FROM leads WHERE id=?`).bind(id));
    statements.push(solutionType === "equipment"
      ? env.DB.prepare(`SELECT id,line_number,category_id,product_id,product_model_id,
          category_name_snapshot,product_name_snapshot,model_name_snapshot,
          model_price_cents_snapshot,quantity,unit_price_cents,subtotal_cents
        FROM lead_equipment WHERE lead_id=? ORDER BY line_number`).bind(id)
      : env.DB.prepare(`SELECT id,line_number,category_id,product_id,
          category_name_snapshot,product_name_snapshot,quantity
        FROM lead_consumables WHERE lead_id=? ORDER BY line_number`).bind(id));

    const results = await env.DB.batch(statements);
    const firstRow = results[results.length-2]?.results?.[0];
    const savedLines = results[results.length-1]?.results || [];
    if (!firstRow || savedLines.length !== lines.length) {
      throw new Error(`Saved ${lineLabel} rows could not be verified in the creation transaction.`);
    }

    const responseLead = {
      id:firstRow.id,ts:firstRow.ts,name:firstRow.name,facility:firstRow.facility,
      mobile:firstRow.mobile,email:firstRow.email,category:firstRow.category,
      product:firstRow.product,volume:firstRow.volume,notes:firstRow.notes,
      priority:firstRow.priority,event:firstRow.event,source:firstRow.source,
      solution_type:firstRow.solution_type,
      model_name_snapshot:firstRow.model_name_snapshot,
      model_price_cents_snapshot:firstRow.model_price_cents_snapshot,
      project_timeline:firstRow.project_timeline,
      for_rfq:Number(firstRow.for_rfq)===1,for_prf:Number(firstRow.for_prf)===1,
      remarks:firstRow.remarks,
      inquiry_preferences:JSON.parse(firstRow.inquiry_preferences_json||"[]"),
      inquiry_other:firstRow.inquiry_other,
      preferred_communication_method:firstRow.preferred_communication_method,
      customer_satisfaction:firstRow.customer_satisfaction,
      customer_feedback:firstRow.customer_feedback,
      privacy_consent:Number(firstRow.privacy_consent)===1,
      privacy_consent_at:firstRow.privacy_consent_at,
      privacy_consent_text_version:firstRow.privacy_consent_text_version,
      age:firstRow.age,
      designation:firstRow.designation,
      department:firstRow.department,
      hospital_type:firstRow.hospital_type,
      hospital_type_other:firstRow.hospital_type_other,
      existing_client:firstRow.existing_client,
      acquired_brands:JSON.parse(firstRow.acquired_brands_json||"[]"),
      brands_other:firstRow.brands_other,
      partnership_duration:firstRow.partnership_duration,
      privacy_consent_history:[{
        consent_status:true,
        consented_at:consentedAt,
        consent_text_version:CONSENT_TEXT_VERSION,
        consent_text_snapshot:CONSENT_TEXT,
      }],
    };
    if (solutionType === "equipment") {
      const savedEquipment = savedLines.map(row => ({
        id:row.id,
        line_number:Number(row.line_number),
        category_id:row.category_id,
        product_id:row.product_id,
        product_model_id:row.product_model_id,
        category_name:row.category_name_snapshot,
        product_name:row.product_name_snapshot,
        model_name:row.model_name_snapshot,
        model_price_cents:Number(row.model_price_cents_snapshot),
        quantity:Number(row.quantity),
        unit_price_cents:Number(row.unit_price_cents),
        subtotal_cents:Number(row.subtotal_cents),
      }));
      responseLead.equipment = savedEquipment;
      responseLead.total_project_cents = savedEquipment.reduce(
        (sum,item)=>sum+item.subtotal_cents,0
      );
    } else {
      responseLead.consumables = savedLines.map(row => ({
        id:row.id,
        line_number:Number(row.line_number),
        category_id:row.category_id,
        product_id:row.product_id,
        category_name:row.category_name_snapshot,
        product_name:row.product_name_snapshot,
        quantity:Number(row.quantity),
      }));
    }
    return json({
      ok: true,
      message: "Registration received.",
      lead:responseLead,
    }, 201);
  } catch (error) {
    const message = String(error?.message || "");
    if (message.includes("NOT NULL constraint failed") ||
        message.includes("CHECK constraint failed") ||
        message.includes("FOREIGN KEY constraint failed")) {
      return json({
        ok: false,
        error: "A selected catalog item changed or became unavailable. Refresh and try again.",
      }, 400);
    }
    console.error("lead registration", error);
    return json({ ok: false, error: "Unable to save registration." }, 500);
  }
}

export async function onRequestGet() {
  return json({ ok: false, error: "Lead Bank access requires staff authentication." }, 401);
}
