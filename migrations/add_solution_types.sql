ALTER TABLE leads ADD COLUMN solution_type TEXT NOT NULL DEFAULT 'equipment'
  CHECK (solution_type IN ('equipment', 'consumables'));

ALTER TABLE data_management_operations ADD COLUMN consumable_count INTEGER NOT NULL DEFAULT 0
  CHECK (consumable_count >= 0);

CREATE TABLE lead_consumables (
  id TEXT NOT NULL PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON UPDATE CASCADE ON DELETE CASCADE,
  line_number INTEGER NOT NULL CHECK (line_number > 0),
  category_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  category_name_snapshot TEXT NOT NULL,
  product_name_snapshot TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (lead_id, line_number)
);

CREATE INDEX idx_lead_consumables_lead_line
  ON lead_consumables(lead_id, line_number);

CREATE TRIGGER lead_equipment_solution_type_insert
BEFORE INSERT ON lead_equipment
WHEN (SELECT solution_type FROM leads WHERE id = NEW.lead_id) <> 'equipment'
BEGIN
  SELECT RAISE(ABORT, 'equipment lines require an equipment lead');
END;

CREATE TRIGGER lead_equipment_solution_type_update
BEFORE UPDATE OF lead_id ON lead_equipment
WHEN (SELECT solution_type FROM leads WHERE id = NEW.lead_id) <> 'equipment'
BEGIN
  SELECT RAISE(ABORT, 'equipment lines require an equipment lead');
END;

CREATE TRIGGER lead_consumables_solution_type_insert
BEFORE INSERT ON lead_consumables
WHEN (SELECT solution_type FROM leads WHERE id = NEW.lead_id) <> 'consumables'
BEGIN
  SELECT RAISE(ABORT, 'consumable lines require a consumables lead');
END;

CREATE TRIGGER lead_consumables_solution_type_update
BEFORE UPDATE OF lead_id ON lead_consumables
WHEN (SELECT solution_type FROM leads WHERE id = NEW.lead_id) <> 'consumables'
BEGIN
  SELECT RAISE(ABORT, 'consumable lines require a consumables lead');
END;

CREATE TRIGGER leads_solution_type_update
BEFORE UPDATE OF solution_type ON leads
WHEN (NEW.solution_type <> OLD.solution_type AND (
  (NEW.solution_type = 'equipment' AND EXISTS (
    SELECT 1 FROM lead_consumables WHERE lead_id = OLD.id
  )) OR
  (NEW.solution_type = 'consumables' AND EXISTS (
    SELECT 1 FROM lead_equipment WHERE lead_id = OLD.id
  ))
))
BEGIN
  SELECT RAISE(ABORT, 'solution type cannot conflict with existing line items');
END;
