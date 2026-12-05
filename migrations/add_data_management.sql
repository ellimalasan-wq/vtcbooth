CREATE TABLE data_management_challenges (
  token_hash TEXT NOT NULL PRIMARY KEY,
  actor_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  operation TEXT NOT NULL CHECK (operation IN ('clear_leads', 'clear_catalog')),
  expires_at_ms INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (actor_user_id, operation)
);

CREATE TABLE data_management_operations (
  token_hash TEXT NOT NULL PRIMARY KEY,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  operation TEXT NOT NULL CHECK (operation IN ('clear_leads', 'clear_catalog')),
  lead_count INTEGER NOT NULL DEFAULT 0 CHECK (lead_count >= 0),
  equipment_count INTEGER NOT NULL DEFAULT 0 CHECK (equipment_count >= 0),
  category_count INTEGER NOT NULL DEFAULT 0 CHECK (category_count >= 0),
  product_count INTEGER NOT NULL DEFAULT 0 CHECK (product_count >= 0),
  model_count INTEGER NOT NULL DEFAULT 0 CHECK (model_count >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
