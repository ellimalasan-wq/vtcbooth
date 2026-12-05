const test = require("node:test");
const assert = require("node:assert/strict");
const { lineItems, exportRows, solutionType } = require("../lead-data.js");

test("equipment lines retain model and price details for Lead Bank display", () => {
  const lead = {
    solution_type: "equipment",
    category: "Imaging",
    product: "Ultrasound",
    equipment: [{
      category_name: "Imaging",
      product_name: "Ultrasound",
      model_name: "Model A",
      quantity: 2,
      unit_price_cents: 12500,
      subtotal_cents: 25000,
    }],
  };

  assert.deepEqual(lineItems(lead), [{
    ...lead.equipment[0],
    solution_type: "equipment",
  }]);
});

test("consumable lines expose quantity without any pricing or model data", () => {
  const lead = {
    solution_type: "consumables",
    consumables: [{
      category_name: "Consumables",
      product_name: "Gloves",
      quantity: 12,
    }],
  };

  const [line] = lineItems(lead);
  assert.equal(solutionType(lead), "consumables");
  assert.equal(line.quantity, 12);
  assert.equal("model_name" in line, false);
  assert.equal("unit_price_cents" in line, false);
  assert.equal("subtotal_cents" in line, false);
});

test("legacy leads without line rows remain equipment entries", () => {
  const lead = {
    category: "Imaging",
    product: "Legacy product",
    model_name_snapshot: "Historical model",
    model_price_cents_snapshot: 9876,
  };

  assert.equal(solutionType(lead), "equipment");
  assert.equal(lineItems(lead)[0].legacy, true);
  assert.equal(lineItems(lead)[0].model_name, "Historical model");
});

test("exports include solution type while leaving consumable prices blank", () => {
  const rows = exportRows([
    {
      id: "c-1",
      ts: "2026-01-01T00:00:00.000Z",
      name: "Test",
      mobile: "1234567",
      solution_type: "consumables",
      category: "Consumables",
      product: "Gloves",
      consumables: [{
        category_name: "Consumables",
        product_name: "Gloves",
        quantity: 8,
      }],
      for_rfq: true,
      for_prf: false,
      remarks: "Monthly supply",
    },
  ]);

  assert.equal(rows.length, 1);
  assert.equal(rows[0]["Solution Type"], "Consumables");
  assert.equal(rows[0].Quantity, 8);
  assert.equal(rows[0]["For RFQ"], "Yes");
  assert.equal(rows[0].Remarks, "Monthly supply");
  assert.equal(rows[0]["Product Model"], "");
  assert.equal(rows[0]["Price Per Unit (PHP)"], "");
  assert.equal(rows[0]["Equipment Subtotal (PHP)"], "");
  assert.equal(rows[0]["Total Project (PHP)"], "");
  assert.equal(rows[0]["Privacy Consent"], "Not recorded");
  assert.equal(rows[0].Age, "");
  assert.equal(rows[0]["Acquired Brands / Products"], "");
});

test("exports include inquiry preferences, customer feedback, and consent history", () => {
  const [row]=exportRows([{
    id:"consented-lead",
    ts:"2026-12-05T12:00:00.000Z",
    name:"Synthetic Visitor",
    mobile:"1234567",
    solution_type:"equipment",
    category:"Imaging",
    product:"Equipment",
    equipment:[{
      category_name:"Imaging",
      product_name:"Equipment",
      model_name:"Model A",
      quantity:1,
      unit_price_cents:500,
      subtotal_cents:500,
    }],
    inquiry_preferences:["Quotation","Others"],
    inquiry_other:"Request a custom quote",
    preferred_communication_method:"Viber",
    customer_satisfaction:"Needs Improvement",
    customer_feedback:"Please provide more details.",
    privacy_consent:true,
    privacy_consent_at:"2026-12-05T12:00:00.000Z",
    privacy_consent_text_version:"consent-v1",
    privacy_consent_history:[{
      consent_status:true,
      consented_at:"2026-12-05T12:00:00.000Z",
      consent_text_version:"consent-v1",
      consent_text_snapshot:"Exact consent snapshot.",
    }],
  }]);

  assert.equal(row["Inquiry Preferences"],"Quotation | Others");
  assert.equal(row["Other Inquiry Preference"],"Request a custom quote");
  assert.equal(row["Preferred Communication Method"],"Viber");
  assert.equal(row["Customer Satisfaction"],"Needs Improvement");
  assert.equal(row["Customer Feedback"],"Please provide more details.");
  assert.equal(row["Privacy Consent"],"Agreed");
  assert.equal(row["Consent Text Version"],"consent-v1");
  assert.equal(row["Consent Statement"],"Exact consent snapshot.");
  assert.match(row["Consent History"],/Agreed @ 2026-12-05/);
});

test("exports include optional customer and hospital profile fields", () => {
  const [row]=exportRows([{
    id:"profile-lead",
    ts:"2026-12-05T12:00:00.000Z",
    name:"Synthetic Visitor",
    facility:"Synthetic Medical Center",
    mobile:"1234567",
    age:41,
    designation:"Clinical Director",
    department:"Imaging",
    hospital_type:"Other",
    hospital_type_other:"Specialty clinic",
    existing_client:"Yes",
    acquired_brands:["Mindray – Patient Monitoring","Others"],
    brands_other:"Synthetic brand",
    partnership_duration:"1–3 years",
    category:"Consumables",
    product:"Test product",
    solution_type:"consumables",
    consumables:[{
      category_name:"Consumables",
      product_name:"Test product",
      quantity:2,
    }],
  }]);

  assert.equal(row.Age,41);
  assert.equal(row["Designation / Position"],"Clinical Director");
  assert.equal(row.Department,"Imaging");
  assert.equal(row["Healthcare Institution Type"],"Other");
  assert.equal(row["Other Institution Type"],"Specialty clinic");
  assert.equal(row["Existing VTC Client"],"Yes");
  assert.equal(row["Acquired Brands / Products"],
    "Mindray – Patient Monitoring | Others");
  assert.equal(row["Other Acquired Brands / Products"],"Synthetic brand");
  assert.equal(row["Partnership Duration"],"1–3 years");
});
