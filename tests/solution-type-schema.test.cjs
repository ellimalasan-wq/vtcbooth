const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const root = path.join(__dirname, "..");
const baseSchema = `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'superadmin')),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE leads (
    id TEXT PRIMARY KEY,
    ts TEXT NOT NULL,
    name TEXT NOT NULL,
    facility TEXT,
    mobile TEXT NOT NULL,
    email TEXT,
    category TEXT NOT NULL,
    product TEXT NOT NULL,
    volume TEXT,
    notes TEXT,
    priority TEXT NOT NULL DEFAULT 'Warm',
    event TEXT,
    source TEXT
  );
  CREATE TABLE audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`;
const priorMigrations = [
  "add_catalog_settings.sql",
  "add_staff_role.sql",
  "add_product_models.sql",
  "add_lead_equipment.sql",
  "add_data_management.sql",
];
const solutionMigration = fs.readFileSync(
  path.join(root, "migrations", "add_solution_types.sql"),
  "utf8"
);
const customerMigration = fs.readFileSync(
  path.join(root, "migrations", "add_catalog_types_and_customer_preferences.sql"),
  "utf8"
);
const hospitalProfileMigration = fs.readFileSync(
  path.join(root, "migrations", "add_hospital_profile.sql"),
  "utf8"
);

function databaseWithPriorHistory() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(baseSchema);
  for (const migration of priorMigrations) {
    db.exec(fs.readFileSync(path.join(root, "migrations", migration), "utf8"));
  }
  db.prepare(`INSERT INTO leads(
    id,ts,name,mobile,category,product,model_name_snapshot,model_price_cents_snapshot,
    project_timeline,for_rfq,for_prf,remarks
  ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    "legacy-equipment", "2026-01-01T00:00:00.000Z", "Historical lead", "1234567",
    "Imaging Solution", "Portable Ultrasound System", "Historical model", 250000,
    "Q1 2027", 1, 0, "Historical equipment inquiry"
  );
  db.prepare(`INSERT INTO lead_equipment(
    id,lead_id,line_number,category_id,product_id,product_model_id,
    category_name_snapshot,product_name_snapshot,model_name_snapshot,
    model_price_cents_snapshot,quantity,unit_price_cents,subtotal_cents
  ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    "historical-equipment-line", "legacy-equipment", 1, "cat-imaging",
    "prod-portable-ultrasound-system", "historical-model-id", "Imaging Solution",
    "Portable Ultrasound System", "Historical model", 250000, 1, 250000, 250000
  );
  db.exec(solutionMigration);
  db.exec(customerMigration);
  db.exec(hospitalProfileMigration);
  return db;
}

function insertLead(db, id, type) {
  db.prepare(`INSERT INTO leads(id,ts,name,mobile,category,product,solution_type)
    VALUES(?,?,?,?,?,?,?)`).run(
    id, "2026-01-02T00:00:00.000Z", id, "1234567", "Imaging Solution",
    "Portable Ultrasound System", type
  );
}

function insertConsumable(db, id, leadId = "consumables-lead") {
  db.prepare(`INSERT INTO lead_consumables(
    id,lead_id,line_number,category_id,product_id,category_name_snapshot,
    product_name_snapshot,quantity
  ) VALUES(?,?,?,?,?,?,?,?)`).run(
    id, leadId, 1, "cat-imaging", "prod-portable-ultrasound-system",
    "Historical category", "Historical consumable", 25
  );
}

test("solution migration defaults existing leads to Equipment and preserves snapshots", () => {
  const db = databaseWithPriorHistory();
  try {
    const lead = db.prepare("SELECT solution_type FROM leads WHERE id=?")
      .get("legacy-equipment");
    const equipment = db.prepare("SELECT model_name_snapshot,subtotal_cents FROM lead_equipment WHERE id=?")
      .get("historical-equipment-line");
    const receiptColumn = db.prepare("PRAGMA table_info(data_management_operations)")
      .all().find(column => column.name === "consumable_count");
    const consentReceiptColumn = db.prepare("PRAGMA table_info(data_management_operations)")
      .all().find(column => column.name === "consent_history_count");

    assert.equal(lead.solution_type, "equipment");
    assert.equal(equipment.model_name_snapshot, "Historical model");
    assert.equal(equipment.subtotal_cents, 250000);
    assert.equal(receiptColumn.dflt_value, "0");
    assert.equal(consentReceiptColumn.dflt_value, "0");
  } finally {
    db.close();
  }
});

test("existing catalog records default to Equipment and separate type hierarchy is enforced", () => {
  const db = databaseWithPriorHistory();
  try {
    assert.equal(db.prepare("SELECT solution_type FROM product_categories WHERE id='cat-imaging'")
      .get().solution_type, "equipment");
    assert.equal(db.prepare("SELECT solution_type FROM products WHERE id='prod-portable-ultrasound-system'")
      .get().solution_type, "equipment");
    db.prepare(`INSERT INTO product_categories(id,name,solution_type)
      VALUES('consumables-category','Test Consumables','consumables')`).run();
    db.prepare(`INSERT INTO products(id,category_id,solution_type,name)
      VALUES('consumables-product','consumables-category','consumables','Test Gloves')`).run();
    assert.throws(() => db.prepare(`INSERT INTO products(id,category_id,solution_type,name)
      VALUES('wrong-type-product','cat-imaging','consumables','Wrong Type')`).run());
    assert.throws(() => db.prepare(`INSERT INTO product_models(
      id,product_id,model_name,price_cents
    ) VALUES('consumables-model','consumables-product','Not Allowed',1)`).run());
    assert.throws(() => db.prepare(`UPDATE product_categories SET solution_type='consumables'
      WHERE id='cat-imaging'`).run());
  } finally {
    db.close();
  }
});

test("new customer fields default safely and consent history preserves exact text snapshots", () => {
  const db = databaseWithPriorHistory();
  try {
    const legacy = db.prepare(`SELECT inquiry_preferences_json,privacy_consent,
      privacy_consent_at,privacy_consent_text_version,age,designation,department,
      hospital_type,existing_client,acquired_brands_json,partnership_duration
      FROM leads WHERE id=?`)
      .get("legacy-equipment");
    assert.equal(legacy.inquiry_preferences_json, "[]");
    assert.equal(legacy.privacy_consent, 0);
    assert.equal(legacy.privacy_consent_at, null);
    assert.equal(legacy.privacy_consent_text_version, null);
    assert.equal(legacy.age, null);
    assert.equal(legacy.designation, null);
    assert.equal(legacy.department, null);
    assert.equal(legacy.hospital_type, null);
    assert.equal(legacy.existing_client, null);
    assert.equal(legacy.acquired_brands_json, "[]");
    assert.equal(legacy.partnership_duration, null);

    assert.throws(() => db.prepare("UPDATE leads SET age=131 WHERE id=?")
      .run("legacy-equipment"));
    assert.throws(() => db.prepare("UPDATE leads SET hospital_type='Clinic' WHERE id=?")
      .run("legacy-equipment"));
    assert.throws(() => db.prepare("UPDATE leads SET acquired_brands_json='{}' WHERE id=?")
      .run("legacy-equipment"));

    insertLead(db, "consent-lead", "consumables");
    const exactConsent = "Exact user-facing consent statement.";
    db.prepare(`UPDATE leads SET privacy_consent=1,privacy_consent_at=?,
      privacy_consent_text_version=? WHERE id=?`).run(
      "2026-12-05T12:00:00.000Z", "consent-v1", "consent-lead"
    );
    db.prepare(`INSERT INTO lead_privacy_consent_history(
      id,lead_id,consent_status,consented_at,consent_text_version,consent_text_snapshot
    ) VALUES(?,?,1,?,?,?)`).run(
      "consent-history-1", "consent-lead", "2026-12-05T12:00:00.000Z",
      "consent-v1", exactConsent
    );
    db.exec("DELETE FROM product_models; DELETE FROM products; DELETE FROM product_categories;");
    const history = db.prepare(`SELECT consent_text_snapshot FROM lead_privacy_consent_history
      WHERE lead_id='consent-lead'`).get();
    assert.equal(history.consent_text_snapshot, exactConsent);
    assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
  } finally {
    db.close();
  }
});

test("consumable rows have quantity-only snapshots and no catalog foreign keys", () => {
  const db = databaseWithPriorHistory();
  try {
    insertLead(db, "consumables-lead", "consumables");
    insertConsumable(db, "consumable-line");
    const columns = db.prepare("PRAGMA table_info(lead_consumables)").all()
      .map(column => column.name);
    const foreignKeys = db.prepare("PRAGMA foreign_key_list(lead_consumables)").all();

    assert.deepEqual(columns, [
      "id", "lead_id", "line_number", "category_id", "product_id",
      "category_name_snapshot", "product_name_snapshot", "quantity", "created_at",
    ]);
    assert.deepEqual(foreignKeys.map(key => key.table), ["leads"]);
    assert.throws(() => db.prepare(`INSERT INTO lead_consumables(
      id,lead_id,line_number,category_id,product_id,category_name_snapshot,
      product_name_snapshot,quantity
    ) VALUES('bad-quantity','consumables-lead',2,'cat','prod','cat','prod',0)`).run());
  } finally {
    db.close();
  }
});

test("database triggers prevent mixing line types and changing populated lead types", () => {
  const db = databaseWithPriorHistory();
  try {
    insertLead(db, "consumables-lead", "consumables");
    assert.throws(() => db.prepare(`INSERT INTO lead_equipment(
      id,lead_id,line_number,category_id,product_id,product_model_id,
      category_name_snapshot,product_name_snapshot,model_name_snapshot,
      model_price_cents_snapshot,quantity,unit_price_cents,subtotal_cents
    ) VALUES('wrong-equipment-line','consumables-lead',1,'c','p','m','c','p','m',1,1,1,1)`).run());
    assert.throws(() => {
      insertConsumable(db, "wrong-consumable-line", "legacy-equipment");
    });
    assert.throws(() => db.prepare(
      "UPDATE leads SET solution_type='consumables' WHERE id='legacy-equipment'"
    ).run());
  } finally {
    db.close();
  }
});

test("catalog clearing preserves historical equipment and consumable snapshots", () => {
  const db = databaseWithPriorHistory();
  try {
    insertLead(db, "consumables-lead", "consumables");
    insertConsumable(db, "consumable-line");
    db.exec("DELETE FROM product_models; DELETE FROM products; DELETE FROM product_categories;");

    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM lead_equipment")
      .get().count, 1);
    assert.equal(db.prepare("SELECT category_name_snapshot,product_name_snapshot,quantity FROM lead_consumables")
      .get().product_name_snapshot, "Historical consumable");
    assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
  } finally {
    db.close();
  }
});

test("deleting a lead cascades to both kinds of line items", () => {
  const db = databaseWithPriorHistory();
  try {
    insertLead(db, "consumables-lead", "consumables");
    insertConsumable(db, "consumable-line");
    db.prepare("DELETE FROM leads WHERE id=?").run("consumables-lead");
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM lead_consumables")
      .get().count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM lead_privacy_consent_history")
      .get().count, 0);
    db.prepare("DELETE FROM leads WHERE id=?").run("legacy-equipment");
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM lead_equipment")
      .get().count, 0);
  } finally {
    db.close();
  }
});
