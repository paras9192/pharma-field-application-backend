# Products API — Frontend contract

All endpoints require `Authorization: Bearer <accessToken>`.

**Permissions**
- **Read** (`GET /products`, `GET /products/:id`) — any authenticated user.
- **Write** (create, update, inventory, delete, image add/delete) — `SUPER_ADMIN` and `ADMIN` only. Others get `403`.

Base path: `/products`

---

## Enums

| Enum | Values |
|---|---|
| `dosageForm` | `TABLET` `CAPSULE` `SYRUP` `SUSPENSION` `INJECTION` `OINTMENT` `CREAM` `GEL` `DROPS` `POWDER` `SACHET` `INHALER` `SPRAY` `OTHER` |
| `drugSchedule` | `OTC` `SCHEDULE_H` `SCHEDULE_H1` `SCHEDULE_X` `OTHER` |

---

## Product object (response shape)

```jsonc
{
  "id": "uuid",
  "name": "Amoxicillin 500mg",
  "productCode": "AMX-500-CAP",      // unique
  "description": "Broad-spectrum antibiotic",   // or null

  "dosageForm": "CAPSULE",            // enum or null
  "composition": "Amoxicillin Trihydrate 500mg", // or null
  "packSize": "10x10 capsules",       // or null
  "unitOfMeasure": "STRIP",           // or null
  "manufacturer": "ABC Pharma Ltd",   // or null
  "marketedBy": "XYZ Healthcare",     // or null
  "hsnCode": "30049099",              // or null
  "barcode": "8901234567890",         // or null

  "rate": "85.50",                    // string (Decimal) — base price / PTR
  "mrp": "120.00",                    // string or null
  "gstRate": "12.00",                 // string or null  (percent)

  "inventory": 340,                   // integer, running stock count
  "reorderLevel": 50,                 // integer or null — low-stock threshold

  "drugSchedule": "SCHEDULE_H",       // enum or null
  "prescriptionRequired": true,       // default true
  "storageInstructions": "Store below 25°C, protect from light", // or null
  "isSampleAllowed": false,           // default false

  "isActive": true,                   // false = deactivated (soft delete)

  "createdBy": { "id": "uuid", "name": "Admin User" },
  "updatedBy": { "id": "uuid", "name": "Admin User" }, // or null

  "images": [
    {
      "id": 12,
      "url": "https://<bucket>.s3.../products/....jpg",
      "filename": "amox-front.jpg",
      "createdAt": "2026-08-29T10:12:00.000Z",
      "uploadedBy": { "id": "uuid", "name": "Admin User" }
    }
  ],

  "createdAt": "2026-08-29T10:00:00.000Z",
  "updatedAt": "2026-08-29T10:12:00.000Z"
}
```

> **Money fields (`rate`, `mrp`, `gstRate`) come back as strings** (Prisma `Decimal`). Parse with `Number(x)` / a decimal lib for display and math.

---

## 1. POST /products  — create  *(admin)*

**Body**

| Field | Type | Required | Rules |
|---|---|---|---|
| `name` | string | ✅ | max 200 |
| `productCode` | string | ✅ | max 64, **must be unique** |
| `description` | string | — | max 2000 |
| `dosageForm` | enum | — | see table |
| `composition` | string | — | max 500 |
| `packSize` | string | — | max 100 |
| `unitOfMeasure` | string | — | max 50 |
| `manufacturer` | string | — | max 200 |
| `marketedBy` | string | — | max 200 |
| `hsnCode` | string | — | max 20 |
| `barcode` | string | — | max 64 |
| `rate` | number | ✅ | > 0, max 2 decimals |
| `mrp` | number | — | > 0, max 2 decimals |
| `gstRate` | number | — | ≥ 0, max 2 decimals |
| `inventory` | integer | — | ≥ 0, default `0` |
| `reorderLevel` | integer | — | ≥ 0 |
| `drugSchedule` | enum | — | see table |
| `prescriptionRequired` | boolean | — | default `true` |
| `storageInstructions` | string | — | max 300 |
| `isSampleAllowed` | boolean | — | default `false` |

**Request**
```jsonc
{
  "name": "Amoxicillin 500mg",
  "productCode": "AMX-500-CAP",
  "rate": 85.5,
  "mrp": 120,
  "gstRate": 12,
  "dosageForm": "CAPSULE",
  "composition": "Amoxicillin Trihydrate 500mg",
  "packSize": "10x10 capsules",
  "inventory": 340,
  "reorderLevel": 50,
  "drugSchedule": "SCHEDULE_H"
}
```

**Response `201`** → full Product object (with empty `images: []`).

**Errors**
- `400` — `"A product with this product code already exists"`
- `400` — validation errors (array of messages)
- `403` — not an admin

---

## 2. GET /products  — list

**Query params** (all optional)

| Param | Type | Notes |
|---|---|---|
| `page` | int | default `1` |
| `limit` | int | default `20`, max `100` |
| `search` | string | case-insensitive match on `name`, `productCode`, `composition`, `manufacturer`, `barcode` |
| `isActive` | `"true"` / `"false"` | filter by status; omit to get all |
| `dosageForm` | enum | exact match |
| `lowStock` | `"true"` | only products where `reorderLevel` is set and `inventory <= reorderLevel` |

**Response `200`**
```jsonc
{
  "data": [ /* Product objects */ ],
  "meta": { "total": 128, "page": 1, "limit": 20, "totalPages": 7 }
}
```

> Note: when `lowStock=true`, the filter is applied to the current page after fetching, so `meta.total` reflects the filtered page count rather than the whole catalog. For a full low-stock report, page through until `data` is empty.

---

## 3. GET /products/:id  — detail

**Response `200`** → full Product object (includes `images`).
**Errors** — `404` `"Product not found"`.

---

## 4. PATCH /products/:id  — update  *(admin)*

Send only the fields that changed. Same field names / rules as create — **all optional here** — plus:

| Field | Type | Notes |
|---|---|---|
| `isActive` | boolean | `false` to deactivate, `true` to re-activate |

Changing `productCode` to one already used by another product → `400`.

**Response `200`** → updated Product object. `updatedBy` is set to the caller.

---

## 5. PATCH /products/:id/inventory  — adjust stock  *(admin)*

Applies a **signed delta** to `inventory` (atomic-ish; use this instead of PATCH for stock moves).

**Body**
```jsonc
{
  "delta": 100,                       // required, non-zero integer. negative to remove stock
  "reason": "Stock received from warehouse"  // optional, max 300
}
```

**Response `200`** → updated Product object.

**Errors**
- `400` — `delta` is `0` or missing
- `400` — `"Adjustment would drive stock below zero"`
- `404` — product not found

> `reason` is accepted but not persisted yet (no stock-ledger table). It's there so the FE contract is stable when a ledger lands.

---

## 6. DELETE /products/:id  — deactivate  *(admin)*

Soft delete — sets `isActive = false`. The product is **not** removed and still appears in `GET /products` unless you filter `isActive=true`.

**Response `200`**
```json
{ "message": "Product deactivated successfully" }
```
To restore: `PATCH /products/:id` with `{ "isActive": true }`.

---

## 7. Product photos — 3-step upload flow

Same presigned-S3 flow used elsewhere in the app. **Admin only.**

### Step 1 — ask for presigned URLs
`POST /uploads/presign`
```jsonc
{
  "purpose": "products",
  "files": [
    { "filename": "amox-front.jpg", "contentType": "image/jpeg", "size": 834221 }
  ]
}
```
- Max **10 files** per request, **10 MB** each.
- Allowed `contentType`: `image/jpeg` `image/png` `image/webp` `image/heic` `image/heif` `image/gif` `application/pdf`.

**Response `201`**
```jsonc
{
  "expiresIn": 600,
  "files": [
    { "key": "products/<userId>/1724925000000-123456.jpg",
      "url": "https://<bucket>.s3.amazonaws.com/products/...?X-Amz-Signature=..." }
  ]
}
```

### Step 2 — PUT each file straight to S3
```
PUT <url>
Content-Type: image/jpeg        // must match what you sent in step 1
body: <raw file bytes>
```
No auth header on this request. Must start within `expiresIn` seconds (10 min).

### Step 3 — attach the keys to the product
`POST /products/:id/images`
```jsonc
{
  "files": [
    { "key": "products/<userId>/1724925000000-123456.jpg", "filename": "amox-front.jpg" }
  ]
}
```
- `1`–`10` files.
- Keys are verified server-side (must exist in S3 and have been uploaded by the same user via `purpose: "products"`).

**Response `200`** → full Product object with the new `images`.

**Errors**
- `400` — one or more keys failed verification (not uploaded, wrong purpose, or wrong user)
- `403` — not an admin
- `404` — product not found

### Delete an image
`DELETE /products/:id/images/:imageId`  *(admin)*  — `imageId` is the numeric `images[].id`.
```json
{ "message": "Image deleted" }
```
Removes both the DB row and the S3 object. `404` if that image isn't on that product.

---

## 8. POST /products/import  — bulk import / sync from Marg stock report  *(admin)*

Upload a Marg ERP **stock report `.xls`** (e.g. `stock_81.xls`). Products are
**upserted by `productCode`** — new codes are created, existing ones have their
`inventory`, `rate`, `mrp`, `name`, `packSize`, `unitOfMeasure`, `dosageForm` and
`marketedBy` refreshed. Nothing is deleted or deactivated.

**Request** — `multipart/form-data`, field name **`file`**, max 15 MB.
```
POST /products/import
Content-Type: multipart/form-data
file: <stock_81.xls>
```

**Response `201`**
```jsonc
{
  "reportDate": "29-08-2026",     // parsed from "STOCK REPORT AS ON DATE ..."
  "totalDataRows": 1556,
  "uniqueCodes": 1556,
  "created": 1550,
  "updated": 6,
  "skipped": { "blank": 3, "noCode": 0 },
  "errorCount": 0,
  "errors": []                    // up to 50 { productCode, error }
}
```

**Column mapping** (Marg → Product)

| Marg column | Product field | Transform |
|---|---|---|
| Code | `productCode` | trimmed as-is (spaces / lowercase kept — matches Marg) |
| Product Name | `name` | strip leading `*`, collapse spaces, split trailing pack token |
| *(name tail)* | `packSize` | e.g. `10*10`, `100ML` pulled off the name when present |
| Unit | `unitOfMeasure` | `Pcs`/`PCS`/`1PCS`… → `PCS`; others uppercased |
| Current Stock | `inventory` | rounded to int; **negative → 0** |
| Sales Price | `rate` | if `0` → falls back to **M.R.P.**, then `0` |
| M.R.P. | `mrp` | `0` → `null` (kept as-is on re-import) |
| Company | `marketedBy` | junk values (`BLANK`, `ZZZZZZ 105`…) → `null` |
| *(name keywords)* | `dosageForm` | best-effort: `TAB→TABLET`, `INJ→INJECTION`, `SYP→SYRUP`, `DRP→DROPS`, … (~60% classified, rest `null`) |

Every `.xls` column is **also stored verbatim** (no clamping / normalisation) so the
imported stock file is preserved 1:1:

| Marg column | Product field | Type |
|---|---|---|
| Unit | `unit` | string |
| Current Stock | `currentStock` | int (raw — negatives kept) |
| Sales Scheme → Deal / Free | `salesSchemeDeal` / `salesSchemeFree` | int |
| Purc.Scheme → Deal / Free | `purchaseSchemeDeal` / `purchaseSchemeFree` | int |
| Cost Price | `costPrice` | decimal(12,4) |
| Value | `stockValue` | decimal(14,4) (raw — negatives kept) |
| Purchase Price | `purchasePrice` | decimal(12,4) |
| Sales Price | `salesPrice` | decimal(12,4) |
| Company | `company` | string (raw, un-filtered) |
| Manufacturer | `manufacturer` | string |
| Rack No. | `rackNo` | string |

Product photos live on the separate `images[]` relation (`POST /products/:id/images`);
`isActive` is the active / inactive flag; the importing admin is recorded as `createdBy`
(and `updatedBy` on re-import).

**Errors**
- `400` — no file / wrong field name, or file isn't a recognisable Marg stock report (no `Code` / `Product Name` header row)
- `403` — not an admin
- `413` — file over 15 MB

> Products imported this way have `dosageForm`, `drugSchedule`, `composition`,
> `hsnCode`, `gstRate`, `reorderLevel` etc. empty unless inferred — an admin can
> fill those in via `PATCH /products/:id`.

---

## Not yet available (planned)

- `productId` linkage on order items / visit products / daily reports — those still use free-text product names for now.
- Batch + expiry tracking (`ProductBatch`) — `inventory` is a single running count today.
- Automatic low-stock notifications to admins.
