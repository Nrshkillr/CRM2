# Innoventry backup analysis

This document records what was observed in the real backup used for the local import. It is a source-analysis reference, not a claim of live cloud validation.

## Backup identity

| Item | Value |
|---|---|
| Company | `LIBERTY ENTERPRISES GST` |
| Backup folder | `2026-11-25_21_33_33` |
| Source archive | `C:\Innoventry\backup\LIBERTY ENTERPRISES GST\2026-11-25_21_33_33\backup.sql.zip` |
| Archive SHA-256 | `86c0cc700367a09ed56952dd91e6842064abce552b28a83054a8b8ef0610042a` |
| ZIP entry / inner dump | `backup.h2.sql` |
| Inner dump SHA-256 | `0745fa4cb68c7bcf6699282fc699a03c7074a40829dbd4a7bda822fc9f384d2d` |
| Dump format | H2 1.4.195 SQL script |
| Archive size | 1,351,015 bytes |
| Inner dump size | 12,889,408 bytes |
| Mirror manifest | `storage/mirror/LIBERTY_ENTERPRISES_GST/2026-11-25_21_33_33/manifest.json` |

The archive is copied into `storage/mirror` before parsing. The extracted SQL is written only under `storage/work`. The original path in `C:\Innoventry` is read-only for this pipeline.

## Verification chain

1. Discover dated folders under the configured backup root.
2. Wait until file size and mtime are stable (default 45 seconds, minimum age 30 seconds).
3. Open the ZIP read-only and run a CRC test.
4. Confirm a `.sql` entry exists and its header contains H2 markers.
5. Compute the archive SHA-256 and record it in the mirror manifest.
6. Copy atomically into the mirror; verify the copy hash matches.
7. Extract only the known flat `backup.h2.sql` entry into the work directory.
8. Compute and record the inner dump SHA-256.
9. Parse the copied SQL as text; never execute SQL and never connect to the live H2 database.

## Schema inventory

The dependency-free parser produced `docs/source_schema.json`:

- **316 tables**
- **48,638 rows**
- **zero declared-count mismatches**

The H2 script embeds row-count comments such as `-- 259 +/- SELECT COUNT(*) FROM PUBLIC.AC_LEDGER;`. The parser compares these declared counts with parsed rows and fails the sync if any disagree.

## Verified source-to-CRM mapping

| CRM entity | Source evidence | Notes |
|---|---|---|
| Company | `BA_COMPANY` | Name, GUID, address, GSTIN/PAN field, books-from date |
| Customers | `AC_LEDGER` where `AC_LEDGER_GROUP.NAME = 'Sundry Debtors'` | Wholesale customer type; GSTIN from `AC_LEDGER.VATNUMBER` |
| Suppliers | `AC_LEDGER` where group is `Sundry Creditors` | One supplier in the verified import |
| Contacts / addresses | `BA_CONTACT`, `BA_CITY`, `BA_STATE` | Mobile, email, contact person, address, PIN code |
| Products | `INV_ITEM`, `TS_TAXABLE_ENTITY`, `INV_ITEM_GROUP`, `INV_UNIT`, `INV_MANUFACTURER` | SKU, rates, HSN, category, brand, unit |
| Sales invoices | `AC_ABS_TRANSACTION` with `DTYPE = 'SaleOrderTx'` | **Not** `QuotationTx` and **not** `OpeningBalanceTx` |
| Invoice header amounts | `TS_ABS_TAXABLE_TX.BILLAMOUNT`, `INV_ABS_INV_ORDER_TX.RECEIVEDAMOUNT` / `RETURNAMOUNT` | Outstanding = bill − received − returned |
| Invoice number / date | `AC_ABS_VOUCHER_TX.VOUCHERNUMBER`, `AC_ABS_TRANSACTION.TRANSACTIONDATE` | Status/due date from `AC_TX_STATUS` |
| Invoice items | `TS_TAXABLE_LINE`, `INV_ITEM_LINE`, `TS_TAX_LINE`, `TS_TAX` | `INV_ITEM_LINE.ID = TS_TAXABLE_LINE.ID`; `TS_TAXABLE_LINE.TID` is the invoice ID; `TAXABLEENTITY_ID` is the product ID |
| Customer payments | `AC_PAYMENT_LINE.TID` | Payments are embedded in invoices; the dump has no separate payment date, so the invoice date is used and the record is annotated |
| Cancelled invoices | `AC_DELETEDTRANSACTION`, status text, DTYPE | Marked cancelled rather than deleted |
| Stock snapshot | `INV_STOCK_DETAIL_LINE` | Net movement = `STOCKIN - STOCKOUT`; see limitation below |

Only fields observed in the real backup are mapped. CRM-owned fields are not part of sync payloads.

## Real import results

| Measure | Value |
|---|---:|
| Customers | 226 |
| Suppliers | 1 |
| Products | 338 |
| Sales invoices | 856 |
| Invoice items | 3,759 |
| Customer payments | 441 |
| Sales | Rs 8,723,678 |
| Received | Rs 3,172,969 |
| Outstanding | Rs 5,545,299 |
| Outbox records pending | 1,862 |

Snapshot `LIBERTY ENTERPRISES GST::2026-11-25_21_33_33` has local status `imported`. No Supabase credentials were present, so the outbox remains pending and no cloud sync was validated.

## Data quality findings

- **Payment/received mismatch:** `INV-00656` (received 60,000 plus return 4,560 against 60,000) and `INV-00823` (received 1,700 plus return 850 against 850) are classified as `overpaid`. Amounts are preserved exactly and still need business review.
- **Stock movement:** product stock derived from `INV_STOCK_DETAIL_LINE` has negative net movements for some items. This indicates missing opening-stock reconciliation; treat these values as movement-derived snapshots, not authoritative opening stock.
- **Purchases and returns:** this snapshot contains no usable purchase or return source data. The CRM shows truthful empty states for both sections; no placeholder records are generated.
- **Payment dates:** because payments are embedded in invoice lines, the CRM records the invoice date as the payment date and preserves a source note explaining this.
- **Validation safety:** any declared-count mismatch, unknown invoice customer, missing invoice total, payment referencing an unknown invoice, or negative received amount fails the import rather than producing partial records.

## Re-import behavior

A repeated sync with the same archive checksum returns `duplicate` and does not create a second snapshot. `--force` can reprocess intentionally, but the fixed UUID namespace and deterministic upserts keep remote rows idempotent. Changing the UUID namespace would orphan existing data and must not be done.
