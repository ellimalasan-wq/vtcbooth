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

These migrations add catalog structures, an account flag, model storage, and lead snapshot columns. Keep existing users, sessions, settings, products, categories, and leads intact. Back up the intended local database before local migration testing.

### Current production database

All three migrations listed above have already been applied to the current production database. **Do not execute them again against `vtcbooth-prod`.** They are not deployment commands and must not be rerun as part of an application release.

Production Cloudflare Pages uses the D1 binding named `DB`. Configure and verify that binding in the production Pages environment; do not use local D1 configuration for production.

## Local development

Use an isolated local D1 database for development and testing. The local `wrangler.toml` configures the `DB` binding for `vtcbooth-local`; local persistence belongs under `.wrangler/local-vtcbooth-d1`. Apply the three migrations to that local database, in the order above, only if they have not already been applied to that local database.

Use `.dev.vars` for local-only development secrets. Never put production credentials or D1 identifiers in local files or use production data as local test data without authorization.

`wrangler.toml` is local-only: **do not commit it or use it for production deployment.** It contains a synthetic local database ID, not a production D1 ID.

Keep `.dev.vars`, `.wrangler/`, and `.local-dev/` excluded from Git. These paths can contain local secrets, database state, schemas, or backups and must not be included in a commit or deployment artifact.

## Admin Settings

The staff dashboard provides shared product catalog, product model, and booth-link settings. The public visitor form loads active categories, products, and models from D1. When a visitor selects a model, its name and price are stored on the lead as historical snapshots; existing leads without model snapshots continue to display without a selected model.

Admin and Super Admin accounts use the existing authentication system. Both roles can use permitted non-delete Admin Settings functions; only Super Admin can change catalog and model activation status. Lead deletion remains Super Admin-only. Deactivating an account revokes its active sessions.
