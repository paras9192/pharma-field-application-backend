-- Add the raw Marg ERP "STOCK REPORT" (.xls) columns to `products` so an
-- imported stock file can be stored 1:1. These sit alongside the existing
-- pharma fields; the importer populates both where they overlap.
--
-- .xls column            -> products column
--   Code                 -> product_code           (already present)
--   Product Name         -> name                   (already present)
--   Unit                 -> unit
--   Current Stock        -> current_stock
--   Sales Scheme  Deal   -> sales_scheme_deal
--   Sales Scheme  Free   -> sales_scheme_free
--   Purc.Scheme  Deal    -> purchase_scheme_deal
--   Purc.Scheme  Free    -> purchase_scheme_free
--   Cost Price           -> cost_price
--   Value                -> stock_value
--   M.R.P.               -> mrp                     (already present)
--   Purchase Price       -> purchase_price
--   Sales Price          -> sales_price
--   Company              -> company
--   Manufacturer         -> manufacturer            (already present)
--   Rack No.             -> rack_no

ALTER TABLE "products"
    ADD COLUMN IF NOT EXISTS "unit"                  TEXT,
    ADD COLUMN IF NOT EXISTS "current_stock"         INTEGER,
    ADD COLUMN IF NOT EXISTS "sales_scheme_deal"     INTEGER,
    ADD COLUMN IF NOT EXISTS "sales_scheme_free"     INTEGER,
    ADD COLUMN IF NOT EXISTS "purchase_scheme_deal"  INTEGER,
    ADD COLUMN IF NOT EXISTS "purchase_scheme_free"  INTEGER,
    ADD COLUMN IF NOT EXISTS "cost_price"            DECIMAL(12,4),
    ADD COLUMN IF NOT EXISTS "stock_value"           DECIMAL(14,4),
    ADD COLUMN IF NOT EXISTS "purchase_price"        DECIMAL(12,4),
    ADD COLUMN IF NOT EXISTS "sales_price"           DECIMAL(12,4),
    ADD COLUMN IF NOT EXISTS "company"               TEXT,
    ADD COLUMN IF NOT EXISTS "rack_no"               TEXT;
