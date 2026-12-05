ALTER TABLE leads ADD COLUMN project_timeline TEXT;
ALTER TABLE leads ADD COLUMN for_rfq INTEGER NOT NULL DEFAULT 0
  CHECK (for_rfq IN (0, 1));
ALTER TABLE leads ADD COLUMN for_prf INTEGER NOT NULL DEFAULT 0
  CHECK (for_prf IN (0, 1));
ALTER TABLE leads ADD COLUMN remarks TEXT;

CREATE TABLE lead_equipment (
  id TEXT NOT NULL PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON UPDATE CASCADE ON DELETE CASCADE,
  line_number INTEGER NOT NULL CHECK (line_number > 0),
  category_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  product_model_id TEXT NOT NULL,
  category_name_snapshot TEXT NOT NULL,
  product_name_snapshot TEXT NOT NULL,
  model_name_snapshot TEXT NOT NULL,
  model_price_cents_snapshot INTEGER NOT NULL
    CHECK (model_price_cents_snapshot BETWEEN 0 AND 9007199254740991),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
  unit_price_cents INTEGER NOT NULL
    CHECK (unit_price_cents = model_price_cents_snapshot),
  subtotal_cents INTEGER NOT NULL
    CHECK (subtotal_cents = quantity * unit_price_cents
      AND subtotal_cents BETWEEN 0 AND 300239975158033),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (lead_id, line_number)
);
