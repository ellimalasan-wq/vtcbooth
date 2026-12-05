ALTER TABLE product_categories ADD COLUMN solution_type TEXT NOT NULL DEFAULT 'equipment'
  CHECK (solution_type IN ('equipment', 'consumables'));

ALTER TABLE products ADD COLUMN solution_type TEXT NOT NULL DEFAULT 'equipment'
  CHECK (solution_type IN ('equipment', 'consumables'));

CREATE INDEX idx_product_categories_type_active_sort
  ON product_categories(solution_type, is_active, sort_order, name);
CREATE INDEX idx_products_type_category_active_sort
  ON products(solution_type, category_id, is_active, sort_order, name);

CREATE TRIGGER product_categories_solution_type_update
BEFORE UPDATE OF solution_type ON product_categories
WHEN EXISTS (
  SELECT 1 FROM products p
  WHERE p.category_id=OLD.id AND p.solution_type<>NEW.solution_type
)
BEGIN
  SELECT RAISE(ABORT, 'category type must match its products');
END;

CREATE TRIGGER products_solution_type_insert
BEFORE INSERT ON products
WHEN NEW.solution_type<>(SELECT solution_type FROM product_categories WHERE id=NEW.category_id)
BEGIN
  SELECT RAISE(ABORT, 'product type must match its category');
END;

CREATE TRIGGER products_solution_type_update
BEFORE UPDATE OF category_id,solution_type ON products
WHEN NEW.solution_type<>(SELECT solution_type FROM product_categories WHERE id=NEW.category_id)
BEGIN
  SELECT RAISE(ABORT, 'product type must match its category');
END;

CREATE TRIGGER products_consumables_models_update
BEFORE UPDATE OF solution_type ON products
WHEN NEW.solution_type='consumables'
  AND EXISTS (SELECT 1 FROM product_models WHERE product_id=OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'products with models must remain Equipment');
END;

CREATE TRIGGER product_models_equipment_insert
BEFORE INSERT ON product_models
WHEN (SELECT solution_type FROM products WHERE id=NEW.product_id)<>'equipment'
BEGIN
  SELECT RAISE(ABORT, 'product models are only available for Equipment');
END;

CREATE TRIGGER product_models_equipment_update
BEFORE UPDATE OF product_id ON product_models
WHEN (SELECT solution_type FROM products WHERE id=NEW.product_id)<>'equipment'
BEGIN
  SELECT RAISE(ABORT, 'product models are only available for Equipment');
END;

ALTER TABLE leads ADD COLUMN inquiry_preferences_json TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(inquiry_preferences_json) AND json_type(inquiry_preferences_json)='array');
ALTER TABLE leads ADD COLUMN inquiry_other TEXT;
ALTER TABLE leads ADD COLUMN preferred_communication_method TEXT
  CHECK (preferred_communication_method IS NULL OR preferred_communication_method IN
    ('Email', 'Phone Call', 'Viber', 'In-person Visit'));
ALTER TABLE leads ADD COLUMN customer_satisfaction TEXT
  CHECK (customer_satisfaction IS NULL OR customer_satisfaction IN
    ('Yes', 'No', 'Needs Improvement'));
ALTER TABLE leads ADD COLUMN customer_feedback TEXT;
ALTER TABLE leads ADD COLUMN privacy_consent INTEGER NOT NULL DEFAULT 0
  CHECK (privacy_consent IN (0, 1));
ALTER TABLE leads ADD COLUMN privacy_consent_at TEXT;
ALTER TABLE leads ADD COLUMN privacy_consent_text_version TEXT;

CREATE TABLE lead_privacy_consent_history (
  id TEXT NOT NULL PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON UPDATE CASCADE ON DELETE CASCADE,
  consent_status INTEGER NOT NULL CHECK (consent_status=1),
  consented_at TEXT NOT NULL,
  consent_text_version TEXT NOT NULL,
  consent_text_snapshot TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_lead_privacy_consent_history_lead_time
  ON lead_privacy_consent_history(lead_id, consented_at);

ALTER TABLE data_management_operations ADD COLUMN consent_history_count INTEGER NOT NULL DEFAULT 0
  CHECK (consent_history_count>=0);

INSERT OR IGNORE INTO app_settings(key,value) VALUES('privacy_notice_url','');
