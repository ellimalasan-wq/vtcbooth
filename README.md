# vtcbooth

## Database migrations and data safety

The application does not run database migrations automatically. Apply migrations deliberately to the intended D1 database, in the order below, and only once per database. Preserve existing production data; do not drop, recreate, or replace production tables as a deployment shortcut.

### Required migration order

1. `migrations/add_catalog_settings.sql`
   - Creates `product_categories`, `products`, and `app_settings`, with their indexes.
   - Seeds the initial categories and products using `INSERT OR IGNORE`; existing rows are not overwritten.
2. `migrations/add_staff_role.sql`
   - Adds the `users.is_staff` flag while retaining the existing `users.role` constraint.
   - Existing accounts default to `is_staff = 0`; this migration does not create Staff accounts.
3. `migrations/add_product_models.sql`
   - Creates `product_models` and its indexes, including case-insensitive model-name uniqueness per product.
   - Adds nullable `model_name_snapshot` and `model_price_cents_snapshot` columns to `leads`. Existing lead records are not rewritten.
4. `migrations/add_lead_equipment.sql`
   - Adds nullable project timeline/remarks fields and independent RFQ/PRF flags to `leads`.
   - Creates `lead_equipment`, with a cascading lead relationship and independent catalog-name/price snapshots. Catalog identifiers deliberately have no catalog foreign keys.
5. `migrations/add_data_management.sql`
   - Creates short-lived Super Admin confirmation challenges and persistent operation receipts used to prevent replay and return atomic affected counts.
6. `migrations/add_solution_types.sql`
   - Adds an Equipment-defaulted `leads.solution_type`, snapshot-only consumable line items, and database guards that prevent mixing line types.
   - Extends local reset receipts to count consumable rows. Catalog identifiers on consumable snapshots deliberately have no catalog foreign keys.
7. `migrations/add_catalog_types_and_customer_preferences.sql`
   - Adds Equipment-defaulted solution types to catalog categories/products and database guards that keep products with their category type.
   - Adds optional customer inquiry/feedback fields and required-consent metadata/history without rewriting historical leads.
   - Adds a consent-history count to lead-reset receipts and a configurable Privacy Notice URL setting.
8. `migrations/add_hospital_profile.sql`
   - Adds optional customer age, designation, department, and hospital-profile fields with safe defaults for historical leads.
   - Constrains profile choices and stores acquired brands as a JSON array; existing lead and consent snapshots remain unchanged.

These additive migrations preserve existing lead records, catalog data, users, sessions, settings, and audit history. Back up the intended local database before local migration testing.

### Migration-first deployment sequence

Do not deploy the application code that depends on these schema changes until every required migration has been successfully applied and verified on the intended database:

1. Make and verify a restorable backup before changing the database.
2. Verify the migration history and current schema. Apply only migrations that are still pending, in the order listed above.
3. Confirm each migration completed successfully, then verify the expected tables, columns, constraints, and indexes exist. Do not treat a partially applied migration as success.
4. Deploy the matching application code only after all required schema changes are verified.

If application deployment fails, roll back the application to a version compatible with the expanded schema. Do not drop the new tables or columns as an automatic rollback; use the verified backup only through a separately reviewed recovery procedure. Never restore over a database without confirming the target and recovery impact.

### Current production database

The original three migrations listed above were already present in production. Following the approved production rollout on 2026-12-05, the lead-equipment, data-management, solution-type, typed-catalog/customer-preference, and hospital-profile migrations were applied in the documented order and verified. All eight migrations are now present in production; do not reapply them. Any future production migration requires separate review and approval.

Production Cloudflare Pages uses the D1 binding named `DB`. Configure and verify that binding in the production Pages environment; do not use local D1 configuration for production.

## Local development

Use an isolated local D1 database for development and testing. The local `wrangler.toml` configures the `DB` binding for `vtcbooth-local`; local persistence belongs under `.wrangler/local-vtcbooth-d1`. Apply the eight migrations to that local database, in the order above, only if they have not already been applied to that local database.

Use `.dev.vars` for local-only development secrets. Never put production credentials or D1 identifiers in local files or use production data as local test data without authorization.

`wrangler.toml` is local-only: **do not commit it or use it for production deployment.** It contains a synthetic local database ID, not a production D1 ID.

Keep `.dev.vars`, `.wrangler/`, and `.local-dev/` excluded from Git. These paths can contain local secrets, database state, schemas, or backups and must not be included in a commit or deployment artifact.

## Admin Settings

The staff dashboard provides shared Equipment and Consumables catalogs, Equipment model/price settings, booth-link settings, and a configurable Privacy Notice URL. Admin and Super Admin can manage both catalog types; existing activation controls and audit behavior remain in place. The public visitor form loads the matching active category/product list for the selected type. The server verifies each selected hierarchy, derives Equipment prices from active model records, and stores inquiry-time names and prices separately from catalog data. Legacy leads and catalog records default to Equipment.

Admin and Super Admin accounts use the existing authentication system. Both roles can use permitted non-delete Admin Settings functions; only Super Admin can change catalog and model activation status. Lead deletion remains Super Admin-only. Deactivating an account revokes its active sessions.

The Super Admin-only Data Management view provides independent lead and catalog clear operations. Each operation requires a fresh preview, current-password reauthentication, exact typed confirmation, and a one-time challenge; the affected counts and audit entry are written atomically with the deletion. Catalog snapshots on lead equipment and consumables have no catalog foreign keys and therefore survive catalog clearing.

Each registration selects either Equipment or Consumables from separate typed catalogs. Equipment keeps model and server-verified price snapshots; Consumables keeps category/product-name snapshots and quantity only. The database and API reject mixed line types and mismatched catalog hierarchy, and legacy leads/catalog entries default to Equipment.

Customer inquiry preferences, preferred communication method, optional satisfaction/feedback, and data-privacy consent are stored with new leads. The consent statement is versioned and snapshotted in consent history; existing leads retain their legacy values and are marked as having no recorded consent. Admin Settings controls the optional public Privacy Notice link.
