CREATE TABLE IF NOT EXISTS product_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES product_categories(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  name TEXT NOT NULL COLLATE NOCASE,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (category_id, name)
);

CREATE INDEX IF NOT EXISTS idx_product_categories_active_sort
  ON product_categories(is_active, sort_order, name);
CREATE INDEX IF NOT EXISTS idx_products_category_active_sort
  ON products(category_id, is_active, sort_order, name);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO product_categories (id, name, sort_order) VALUES
  ('cat-imaging', 'Imaging Solution', 10),
  ('cat-diagnostic', 'Diagnostic Solution', 20),
  ('cat-patient-care', 'Patient Care Solution', 30),
  ('cat-surgical-or', 'Surgical & OR Solution', 40),
  ('cat-laboratory', 'Laboratory Solution', 50),
  ('cat-sterilization-infection-control', 'Sterilization & Infection Control', 60),
  ('cat-medical-disposables-consumables', 'Medical Disposables & Consumables', 70);

INSERT OR IGNORE INTO products (id, category_id, name, sort_order) VALUES
  ('prod-portable-ultrasound-system', 'cat-imaging', 'Portable Ultrasound System', 10),
  ('prod-digital-x-ray-unit', 'cat-imaging', 'Digital X-Ray Unit', 20),
  ('prod-doppler-ultrasound', 'cat-imaging', 'Doppler Ultrasound', 30),
  ('prod-imaging-workstation-pacs', 'cat-imaging', 'Imaging Workstation (PACS)', 40),
  ('prod-12-lead-ecg-machine', 'cat-diagnostic', '12-Lead ECG Machine', 10),
  ('prod-pulse-oximeter', 'cat-diagnostic', 'Pulse Oximeter', 20),
  ('prod-fetal-doppler', 'cat-diagnostic', 'Fetal Doppler', 30),
  ('prod-blood-pressure-monitor', 'cat-diagnostic', 'Blood Pressure Monitor', 40),
  ('prod-capnograph', 'cat-diagnostic', 'Capnograph', 50),
  ('prod-multi-parameter-patient-monitor', 'cat-patient-care', 'Multi-Parameter Patient Monitor', 10),
  ('prod-icu-hospital-bed', 'cat-patient-care', 'ICU / Hospital Bed', 20),
  ('prod-infusion-syringe-pumps', 'cat-patient-care', 'Infusion & Syringe Pumps', 30),
  ('prod-surgical-suction-machine', 'cat-patient-care', 'Surgical Suction Machine', 40),
  ('prod-wheelchair', 'cat-patient-care', 'Wheelchair', 50),
  ('prod-electrosurgical-unit', 'cat-surgical-or', 'Electrosurgical Unit', 10),
  ('prod-led-operating-lamp', 'cat-surgical-or', 'LED Operating Lamp', 20),
  ('prod-anesthesia-machine', 'cat-surgical-or', 'Anesthesia Machine', 30),
  ('prod-surgical-instrument-sets', 'cat-surgical-or', 'Surgical Instrument Sets', 40),
  ('prod-rapid-test-kits', 'cat-laboratory', 'Rapid Test Kits', 10),
  ('prod-hematology-analyzer', 'cat-laboratory', 'Hematology Analyzer', 20),
  ('prod-glucose-test-strips', 'cat-laboratory', 'Glucose Test Strips', 30),
  ('prod-specimen-collection-supplies', 'cat-laboratory', 'Specimen Collection Supplies', 40),
  ('prod-tabletop-autoclave', 'cat-sterilization-infection-control', 'Tabletop Autoclave', 10),
  ('prod-sterilization-pouches-rolls', 'cat-sterilization-infection-control', 'Sterilization Pouches & Rolls', 20),
  ('prod-uv-sterilizer-cabinet', 'cat-sterilization-infection-control', 'UV Sterilizer Cabinet', 30),
  ('prod-disinfectant-solutions', 'cat-sterilization-infection-control', 'Disinfectant Solutions', 40),
  ('prod-syringes-needles', 'cat-medical-disposables-consumables', 'Syringes & Needles', 10),
  ('prod-iv-cannulas-giving-sets', 'cat-medical-disposables-consumables', 'IV Cannulas & Giving Sets', 20),
  ('prod-nitrile-examination-gloves', 'cat-medical-disposables-consumables', 'Nitrile Examination Gloves', 30),
  ('prod-wound-care-dressings', 'cat-medical-disposables-consumables', 'Wound Care Dressings', 40),
  ('prod-surgical-face-masks', 'cat-medical-disposables-consumables', 'Surgical Face Masks', 50);
