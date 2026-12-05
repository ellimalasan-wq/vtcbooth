const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { lineItems, exportRows } = require("../lead-data.js");

const baseUrl = process.env.VTCBOOTH_TEST_URL?.replace(/\/+$/, "");
const username = process.env.VTCBOOTH_TEST_USERNAME;
const password = process.env.VTCBOOTH_TEST_PASSWORD;
let catalogs;
let equipmentSelection;
let consumableSelections = [];
const createdLeadIds = [];

async function loadSelections(context) {
  if (!baseUrl) {
    context.skip("Set VTCBOOTH_TEST_URL to an isolated local Pages development server.");
    return false;
  }
  if (catalogs) return true;

  const [equipmentResponse,consumableResponse]=await Promise.all([
    fetch(`${baseUrl}/api/catalog?solution_type=equipment`),
    fetch(`${baseUrl}/api/catalog?solution_type=consumables`),
  ]);
  const [equipmentData,consumableData]=await Promise.all([
    equipmentResponse.json(),consumableResponse.json(),
  ]);
  assert.equal(equipmentResponse.status,200);
  assert.equal(consumableResponse.status,200);
  assert.equal(equipmentData.ok,true);
  assert.equal(consumableData.ok,true);
  assert.equal(equipmentData.solution_type,"equipment");
  assert.equal(consumableData.solution_type,"consumables");
  catalogs={equipment:equipmentData.categories,consumables:consumableData.categories};

  for (const category of catalogs.equipment) {
    for (const product of category.products) {
      if (!equipmentSelection && product.models.length) {
        equipmentSelection = {
          category_id: category.id,
          product_id: product.id,
          product_model_id: product.models[0].id,
          model_price_cents: Number(product.models[0].price_cents),
        };
      }
    }
  }
  for (const category of catalogs.consumables) {
    for (const product of category.products) {
      if (consumableSelections.length < 2) {
        consumableSelections.push({
          category_id: category.id,
          product_id: product.id,
        });
      }
    }
  }
  if (!equipmentSelection) {
    context.skip("The local catalog needs one active model for Equipment API tests.");
    return false;
  }
  if (consumableSelections.length < 2) {
    context.skip("The local Consumables catalog needs two active products for API tests.");
    return false;
  }
  return true;
}

function leadFields() {
  return {
    name: `Local API test ${randomUUID()}`,
    facility: "Synthetic Test Facility",
    mobile: "+63 900 000 0000",
    email: "api-test@example.invalid",
    for_rfq: true,
    for_prf: false,
    remarks: "Automated local-only test",
    privacy_consent: true,
  };
}

async function submit(body) {
  const response = await fetch(`${baseUrl}/api/leads`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...leadFields(), ...body }),
  });
  const data = await response.json();
  if (data.ok && data.lead?.id) createdLeadIds.push(data.lead.id);
  return { response, data };
}

test("Equipment registrations retain multiple server-priced snapshots", async context => {
  if (!await loadSelections(context)) return;
  const item = equipmentSelection;
  const { response, data } = await submit({
    solution_type: "equipment",
    project_timeline: "Q1 2027",
    equipment: [
      { ...item, quantity: 2, unit_price_cents: 1 },
      { ...item, quantity: 1, model_price_cents: 1 },
    ],
  });

  assert.equal(response.status, 201);
  assert.equal(data.lead.solution_type, "equipment");
  assert.equal(data.lead.equipment.length, 2);
  assert.equal(data.lead.equipment[0].unit_price_cents, item.model_price_cents);
  assert.equal(data.lead.equipment[1].unit_price_cents, item.model_price_cents);
  assert.equal(data.lead.total_project_cents, item.model_price_cents * 3);
  assert.deepEqual(data.lead.inquiry_preferences,[]);
  assert.equal(data.lead.preferred_communication_method,null);
  assert.equal(data.lead.privacy_consent, true);
  assert.ok(data.lead.privacy_consent_at);
  assert.equal(data.lead.privacy_consent_text_version,"vtc-privacy-consent-2026-12-05-v1");
  assert.equal(data.lead.privacy_consent_history.length,1);
  assert.equal(data.lead.privacy_consent_history[0].consented_at,data.lead.privacy_consent_at);
});

test("public catalog separates Equipment and Consumables hierarchies", async context => {
  if (!await loadSelections(context)) return;
  assert.ok(catalogs.equipment.length);
  assert.ok(catalogs.consumables.length);
  assert.ok(catalogs.equipment.every(category => category.solution_type === "equipment"));
  assert.ok(catalogs.consumables.every(category => category.solution_type === "consumables"));
  assert.ok(catalogs.equipment.every(category =>
    category.products.every(product => product.solution_type === "equipment")
  ));
  assert.ok(catalogs.consumables.every(category =>
    category.products.every(product => product.solution_type === "consumables" &&
      product.models.length === 0)
  ));
  const invalid = await fetch(`${baseUrl}/api/catalog?solution_type=invalid`);
  assert.equal(invalid.status,400);
});

test("Consumables accept multiple catalog products without model or price fields", async context => {
  if (!await loadSelections(context)) return;
  const { response, data } = await submit({
    solution_type: "consumables",
    consumables: consumableSelections.map((item, index) => ({
      ...item,
      quantity: index + 3,
    })),
    for_prf: true,
    inquiry_preferences: ["Quotation","Others"],
    inquiry_other: "A locally generated follow-up request",
    preferred_communication_method: "Viber",
    customer_satisfaction: "Needs Improvement",
    customer_feedback: "Please share more consumable options.",
    age: 48,
    designation: "Nurse Manager",
    department: "Critical Care",
    hospital_type: "Other",
    hospital_type_other: "Specialty outpatient center",
    existing_client: "Yes",
    acquired_brands: ["Mindray – Patient Monitoring", "Others"],
    brands_other: "Synthetic infusion pump",
    partnership_duration: "1–3 years",
  });

  assert.equal(response.status, 201);
  assert.equal(data.lead.solution_type, "consumables");
  assert.equal(data.lead.project_timeline, null);
  assert.equal(data.lead.consumables.length, 2);
  assert.equal(data.lead.consumables[1].quantity, 4);
  assert.equal("total_project_cents" in data.lead, false);
  assert.equal("unit_price_cents" in data.lead.consumables[0], false);
  assert.equal("model_name" in data.lead.consumables[0], false);
  assert.deepEqual(data.lead.inquiry_preferences,["Quotation","Others"]);
  assert.equal(data.lead.inquiry_other,"A locally generated follow-up request");
  assert.equal(data.lead.preferred_communication_method,"Viber");
  assert.equal(data.lead.customer_satisfaction,"Needs Improvement");
  assert.equal(data.lead.customer_feedback,"Please share more consumable options.");
  assert.equal(data.lead.age, 48);
  assert.equal(data.lead.designation, "Nurse Manager");
  assert.equal(data.lead.department, "Critical Care");
  assert.equal(data.lead.hospital_type, "Other");
  assert.equal(data.lead.hospital_type_other, "Specialty outpatient center");
  assert.equal(data.lead.existing_client, "Yes");
  assert.deepEqual(data.lead.acquired_brands, ["Mindray – Patient Monitoring", "Others"]);
  assert.equal(data.lead.brands_other, "Synthetic infusion pump");
  assert.equal(data.lead.partnership_duration, "1–3 years");
  assert.equal(data.lead.privacy_consent_history[0].consent_text_snapshot,
    "By submitting this form, I acknowledge that I voluntarily provide my personal information to Variance Trading Corporation for customer database management, market research, business communication, and relevant product and service updates, in accordance with the Data Privacy Act of 2012 (RA 10173).");
});

test("mixed Equipment and Consumables submissions are rejected", async context => {
  if (!await loadSelections(context)) return;
  const { response, data } = await submit({
    solution_type: "consumables",
    equipment: [{ ...equipmentSelection, quantity: 1 }],
    consumables: [{ ...consumableSelections[0], quantity: 1 }],
  });

  assert.equal(response.status, 400);
  assert.match(data.error, /cannot mix/i);
});

test("invalid category/product relationships are rejected for Consumables", async context => {
  if (!await loadSelections(context)) return;
  const otherCategory = catalogs.consumables.find(category =>
    category.id !== consumableSelections[0].category_id && category.products.length
  );
  assert.ok(otherCategory);
  const { response } = await submit({
    solution_type: "consumables",
    consumables: [{
      category_id: otherCategory.id,
      product_id: consumableSelections[0].product_id,
      quantity: 1,
    }],
  });
  assert.equal(response.status, 400);
});

test("privacy consent is mandatory and inquiry fields are validated", async context => {
  if (!await loadSelections(context)) return;
  const item=consumableSelections[0];
  const base={
    solution_type:"consumables",
    consumables:[{...item,quantity:1}],
  };
  for(const body of [
    {name:""},
    {mobile:""},
    {privacy_consent:false},
    {inquiry_preferences:["Others"]},
    {inquiry_preferences:[],inquiry_other:"Unexpected text"},
    {inquiry_preferences:["Unknown"]},
    {preferred_communication_method:"Text message"},
    {customer_satisfaction:"Maybe"},
  ]) {
    const {response}=await submit({...base,...body});
    assert.equal(response.status,400,`invalid field ${JSON.stringify(body)} should be rejected`);
  }
});

test("hospital profile fields validate enums, Other text, and acquired-brand combinations", async context => {
  if (!await loadSelections(context)) return;
  const item=consumableSelections[0];
  const base={
    solution_type:"consumables",
    consumables:[{...item,quantity:1}],
  };
  for(const profile of [
    {age:-1},
    {age:2.5},
    {age:131},
    {hospital_type:"Clinic"},
    {hospital_type:"Other"},
    {hospital_type_other:"Unexpected text"},
    {existing_client:"Maybe"},
    {acquired_brands:["None yet","Mindray – Life Support"]},
    {acquired_brands:["Others"]},
    {brands_other:"Unexpected text"},
    {partnership_duration:"Several years"},
  ]) {
    const {response}=await submit({...base,...profile});
    assert.equal(response.status,400,`invalid profile ${JSON.stringify(profile)} should be rejected`);
  }
});

test("catalog products cannot be submitted through the other solution type", async context => {
  if (!await loadSelections(context)) return;
  const consumable=consumableSelections[0];
  const consumableAsEquipment=await submit({
    solution_type:"equipment",
    project_timeline:"Q1 2027",
    equipment:[{
      ...consumable,
      product_model_id:equipmentSelection.product_model_id,
      quantity:1,
    }],
  });
  assert.equal(consumableAsEquipment.response.status,400);

  const equipmentAsConsumable=await submit({
    solution_type:"consumables",
    consumables:[{
      category_id:equipmentSelection.category_id,
      product_id:equipmentSelection.product_id,
      quantity:1,
    }],
  });
  assert.equal(equipmentAsConsumable.response.status,400);
});

test("invalid and fractional quantities are rejected", async context => {
  if (!await loadSelections(context)) return;
  for (const quantity of [0, 1.5, 1000001]) {
    const { response } = await submit({
      solution_type: "consumables",
      consumables: [{ ...consumableSelections[0], quantity }],
    });
    assert.equal(response.status, 400, `quantity ${quantity} should be rejected`);
  }
});

test("Lead Bank and exports preserve both solution types and their fields", {
  skip: !baseUrl || !username || !password
    ? "Set local test URL and synthetic staff credentials to exercise Lead Bank."
    : false,
}, async context => {
  if (!await loadSelections(context)) return;
  assert.ok(createdLeadIds.length >= 2, "registration tests should create both solution types");

  const loginResponse = await fetch(`${baseUrl}/api/auth`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "login", username, password }),
  });
  const login = await loginResponse.json();
  assert.equal(loginResponse.status, 200);
  assert.equal(login.ok, true);
  const cookie = loginResponse.headers.getSetCookie()[0]?.split(";", 1)[0];
  assert.ok(cookie);

  const response = await fetch(`${baseUrl}/api/admin/leads?limit=1000`, {
    headers: { cookie },
  });
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.ok, true);

  const testLeads = data.leads.filter(lead => createdLeadIds.includes(lead.id));
  const equipment = testLeads.find(lead => lead.solution_type === "equipment");
  const consumables = testLeads.find(lead =>
    lead.solution_type === "consumables" && lead.age === 48
  );
  assert.ok(equipment?.equipment.length);
  assert.ok(consumables?.consumables.length);
  assert.equal(lineItems(consumables)[0].quantity, 3);
  assert.deepEqual(consumables.inquiry_preferences,["Quotation","Others"]);
  assert.equal(consumables.preferred_communication_method,"Viber");
  assert.equal(consumables.customer_satisfaction,"Needs Improvement");
  assert.equal(consumables.age,48);
  assert.equal(consumables.designation,"Nurse Manager");
  assert.equal(consumables.department,"Critical Care");
  assert.deepEqual(consumables.acquired_brands,["Mindray – Patient Monitoring","Others"]);
  assert.equal(consumables.brands_other,"Synthetic infusion pump");
  assert.equal(consumables.privacy_consent,true);
  assert.equal(consumables.privacy_consent_history[0].consent_text_version,
    "vtc-privacy-consent-2026-12-05-v1");

  const rows = exportRows([equipment, consumables]);
  assert.ok(rows.some(row => row["Solution Type"] === "Equipment" &&
    row["Price Per Unit (PHP)"] !== ""));
  assert.ok(rows.some(row => row["Solution Type"] === "Consumables" &&
    row["Price Per Unit (PHP)"] === "" && row["Equipment Subtotal (PHP)"] === ""));
  assert.ok(rows.some(row => row["Solution Type"] === "Consumables" &&
    row["Inquiry Preferences"] === "Quotation | Others" &&
    row["Consent Text Version"] === "vtc-privacy-consent-2026-12-05-v1"));
  const consumableExport=rows.find(row=>row["Solution Type"]==="Consumables");
  assert.equal(consumableExport.Age,48);
  assert.equal(consumableExport["Designation / Position"],"Nurse Manager");
  assert.equal(consumableExport["Healthcare Institution Type"],"Other");
  assert.equal(consumableExport["Acquired Brands / Products"],
    "Mindray – Patient Monitoring | Others");
});
