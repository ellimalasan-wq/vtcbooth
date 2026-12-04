CREATE TABLE product_models (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  model_name TEXT NOT NULL,
  model_code TEXT NULL,
  description TEXT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX idx_product_models_product_model_name
  ON product_models(product_id, model_name COLLATE NOCASE);

CREATE INDEX idx_product_models_product_active_sort_name
  ON product_models(product_id, is_active, sort_order, model_name);

ALTER TABLE leads ADD COLUMN model_name_snapshot TEXT;

ALTER TABLE leads ADD COLUMN model_price_cents_snapshot INTEGER
  CHECK (model_price_cents_snapshot IS NULL OR model_price_cents_snapshot >= 0);
