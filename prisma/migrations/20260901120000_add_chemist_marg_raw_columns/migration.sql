-- Chemist: raw Marg ERP "PARTIES DETAILS" (.xls) columns, stored 1:1 from the
-- bulk import. All nullable TEXT, verbatim values (no cleaning/validation).

ALTER TABLE "chemists"
  ADD COLUMN "marg_type"       TEXT,
  ADD COLUMN "marg_ledger"     TEXT,
  ADD COLUMN "marg_city"       TEXT,
  ADD COLUMN "marg_group"      TEXT,
  ADD COLUMN "marg_address1"   TEXT,
  ADD COLUMN "marg_address2"   TEXT,
  ADD COLUMN "marg_address3"   TEXT,
  ADD COLUMN "marg_pin"        TEXT,
  ADD COLUMN "marg_contact"    TEXT,
  ADD COLUMN "marg_phone1"     TEXT,
  ADD COLUMN "marg_mobile"     TEXT,
  ADD COLUMN "marg_resi"       TEXT,
  ADD COLUMN "marg_licence"    TEXT,
  ADD COLUMN "marg_tin"        TEXT,
  ADD COLUMN "marg_stno"       TEXT,
  ADD COLUMN "marg_panno"      TEXT,
  ADD COLUMN "marg_mr"         TEXT,
  ADD COLUMN "marg_area"       TEXT,
  ADD COLUMN "marg_rout"       TEXT,
  ADD COLUMN "marg_crdays"     TEXT,
  ADD COLUMN "marg_cramount"   TEXT,
  ADD COLUMN "marg_limitbill"  TEXT,
  ADD COLUMN "marg_limitday"   TEXT,
  ADD COLUMN "marg_limittype"  TEXT,
  ADD COLUMN "marg_freez"      TEXT;
