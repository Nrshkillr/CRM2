"""Map an inspected Innoventry H2 dump to CRM records.

The mapping is deliberately explicit.  A field is only mapped when it was
observed in a real Innoventry 3.2.2 backup.  Anything that the source does not
own (dispatch status, courier information, CRM notes, ...) is left for the CRM.

Source-owned values are put in ``data`` payloads that the sync engine upserts
without touching CRM-owned columns.
"""
from __future__ import annotations

import datetime as _dt
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

from .h2dump import Dump

CUSTOMER_GROUP = "Sundry Debtors"
SUPPLIER_GROUP = "Sundry Creditors"
SALE_DTYPES = {"SaleOrderTx", "SaleInvoiceTx", "SaleTx", "SaleBillTx"}
PURCHASE_DTYPES = {"PurchaseOrderTx", "PurchaseInvoiceTx", "PurchaseTx", "PurchaseBillTx"}
RETURN_DTYPES = {"SaleReturnTx", "CreditNoteTx", "CrNoteTx", "PurchaseReturnTx", "DebitNoteTx"}


def money(value: Any) -> float:
    if value in (None, ""):
        return 0.0
    return float(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def iso(value: Any) -> str | None:
    if not value:
        return None
    if isinstance(value, _dt.date):
        return value.isoformat()
    text = str(value).strip()
    if not text:
        return None
    # H2 writes "2022-01-11 19:17:20.865"; Postgres accepts this directly, but
    # normalise the separator so the value is unambiguous in JSON.
    if len(text) >= 19 and text[4] == "-" and text[10] == " ":
        text = text[:10] + "T" + text[11:]
    return text


def source_date(value: Any) -> str | None:
    text = iso(value)
    return text[:10] if text else None


@dataclass
class NormalizedBatch:
    company: dict[str, Any] = field(default_factory=dict)
    customers: list[dict[str, Any]] = field(default_factory=list)
    suppliers: list[dict[str, Any]] = field(default_factory=list)
    products: list[dict[str, Any]] = field(default_factory=list)
    sales_invoices: list[dict[str, Any]] = field(default_factory=list)
    customer_payments: list[dict[str, Any]] = field(default_factory=list)
    purchase_invoices: list[dict[str, Any]] = field(default_factory=list)
    supplier_payments: list[dict[str, Any]] = field(default_factory=list)
    returns: list[dict[str, Any]] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    diagnostics: dict[str, Any] = field(default_factory=dict)

    def counts(self) -> dict[str, int]:
        return {
            "customers": len(self.customers),
            "suppliers": len(self.suppliers),
            "products": len(self.products),
            "sales_invoices": len(self.sales_invoices),
            "sales_invoice_items": sum(len(i["items"]) for i in self.sales_invoices),
            "customer_payments": len(self.customer_payments),
            "purchase_invoices": len(self.purchase_invoices),
            "purchase_invoice_items": sum(len(i["items"]) for i in self.purchase_invoices),
            "supplier_payments": len(self.supplier_payments),
            "returns": len(self.returns),
        }


class Mapper:
    def __init__(self, dump: Dump):
        self.dump = dump
        self.ledger = {r["ID"]: r for r in dump.table("AC_LEDGER")}
        self.ledger_groups = {r["ID"]: r for r in dump.table("AC_LEDGER_GROUP")}
        self.contacts = {r["ID"]: r for r in dump.table("BA_CONTACT")}
        self.cities = {r["ID"]: r for r in dump.table("BA_CITY")}
        self.states = {r["ID"]: r for r in dump.table("BA_STATE")}
        self.transactions = {r["ID"]: r for r in dump.table("AC_ABS_TRANSACTION")}
        self.vouchers = {r["ID"]: r for r in dump.table("AC_ABS_VOUCHER_TX")}
        self.taxable_tx = {r["ID"]: r for r in dump.table("TS_ABS_TAXABLE_TX")}
        self.inv_tx = {r["ID"]: r for r in dump.table("INV_ABS_INV_ORDER_TX")}
        self.tx_status = {}
        for row in dump.table("AC_TX_STATUS"):
            self.tx_status.setdefault(row.get("TID"), row)
        self.taxable_lines = {r["ID"]: r for r in dump.table("TS_TAXABLE_LINE")}
        self.item_lines = {r["ID"]: r for r in dump.table("INV_ITEM_LINE")}
        self.tax_lines: dict[Any, list[dict]] = defaultdict(list)
        for row in dump.table("TS_TAX_LINE"):
            self.tax_lines[row.get("TAXABLELINE_ID")].append(row)
        self.taxes = {r["ID"]: r for r in dump.table("TS_TAX")}
        self.entities = {r["ID"]: r for r in dump.table("TS_TAXABLE_ENTITY")}
        self.items = {r["ID"]: r for r in dump.table("INV_ITEM")}
        self.item_groups = {r["ID"]: r for r in dump.table("INV_ITEM_GROUP")}
        self.units = {r["ID"]: r for r in dump.table("INV_UNIT")}
        self.manufacturers = {r["ID"]: r for r in dump.table("INV_MANUFACTURER")}
        self.payment_lines: dict[Any, list[dict]] = defaultdict(list)
        for row in dump.table("AC_PAYMENT_LINE"):
            self.payment_lines[row.get("TID")].append(row)
        self.payment_modes = {r["ID"]: r for r in dump.table("AC_PAYMENT_MODE")}
        self.other_charges: dict[Any, list[dict]] = defaultdict(list)
        for row in dump.table("INV_OTHER_CHARGES_LINE"):
            self.other_charges[row.get("TID")].append(row)
        self.deleted_ids = {r.get("ID") for r in dump.table("AC_DELETEDTRANSACTION")}
        self.stock: dict[Any, float] = defaultdict(float)
        for row in dump.table("INV_STOCK_DETAIL_LINE"):
            self.stock[row.get("ITEM_ID")] += float(row.get("STOCKIN") or 0) - float(row.get("STOCKOUT") or 0)

    # ------------------------------------------------------------------ helpers
    def group_name(self, ledger: dict) -> str:
        group = self.ledger_groups.get(ledger.get("LEDGERGROUP_ID"), {})
        return str(group.get("NAME") or "")

    def contact_for(self, ledger: dict) -> dict:
        return self.contacts.get(ledger.get("CONTACT_ID")) or {}

    def address_for(self, contact: dict) -> tuple[str, str, str, str]:
        city = (self.cities.get(contact.get("CITY_ID")) or {}).get("NAME") or ""
        state = (self.states.get(contact.get("STATE_ID")) or {}).get("NAME") or ""
        line1 = " ".join(
            str(contact.get(k) or "").strip()
            for k in ("ADDRESS",)
            if str(contact.get(k) or "").strip()
        )
        return line1, city, state, str(contact.get("PINCODE") or "")

    def _ledger_party(self, ledger: dict) -> dict:
        contact = self.contact_for(ledger)
        line1, city, state, pincode = self.address_for(contact)
        return {
            "source_id": str(ledger["ID"]),
            "name": ledger.get("NAME") or "",
            "print_name": ledger.get("PRINTNAME") or ledger.get("NAME") or "",
            "contact_person": contact.get("CONTACTPERSON") or "",
            "mobile": contact.get("MOBILE") or "",
            "alternate_mobile": contact.get("ALTERNATENO1") or "",
            "whatsapp": contact.get("MOBILE") or None,
            "email": contact.get("EMAIL") or "",
            "gstin": ledger.get("VATNUMBER") or "",
            "pan": ledger.get("PANNUMBER") or "",
            "billing_address": line1,
            "city": city,
            "state": state,
            "pincode": pincode,
            "credit_limit": money(ledger.get("AMOUNTCREDITLIMITS")),
            "payment_terms_days": int(ledger.get("NOOFCREDITDAYS") or 0),
            "opening_balance": money(ledger.get("OPENINGBALANCE")),
            "notes": ledger.get("DESCRIPTION") or "",
            "is_active": not bool(ledger.get("DISABLED")),
            "source_created_at": iso(ledger.get("CREATIONDATE")),
            "source_modified_at": iso(ledger.get("MODIFICATIONDATE")),
            "category": self.group_name(ledger),
            "bank_name": contact.get("BANKNAME") or "",
            "bank_account": contact.get("BANKACNO") or "",
            "bank_ifsc": contact.get("BANKIFSCCODE") or "",
        }

    def _invoice_items(self, invoice_id: Any) -> list[dict[str, Any]]:
        rows: list[dict[str, Any]] = []
        for line_id, tax_line in self.taxable_lines.items():
            if tax_line.get("TID") != invoice_id or tax_line.get("DTYPE") != "ItemLine":
                continue
            item_line = self.item_lines.get(line_id, {})
            entity = self.entities.get(tax_line.get("TAXABLEENTITY_ID"), {})
            item = self.items.get(tax_line.get("TAXABLEENTITY_ID"), {})
            unit = self.units.get(item_line.get("UNIT_ID") or item.get("UNIT_ID"), {})
            taxes = self.tax_lines.get(line_id, [])
            tax_name = []
            for t in taxes:
                tax = self.taxes.get(t.get("TAX_ID"), {})
                tax_name.append(tax.get("NAME") or "")
            rows.append(
                {
                    "source_id": str(line_id),
                    "product_source_id": str(tax_line.get("TAXABLEENTITY_ID")),
                    "sku": item.get("PRODUCTCODE") or "",
                    "name": entity.get("NAME") or "",
                    "description": tax_line.get("DESCRIPTION") or entity.get("DESCRIPTION") or "",
                    "quantity": float(item_line.get("QUANTITY") or 0),
                    "free_quantity": float(item_line.get("FREEQTY") or 0),
                    "unit": unit.get("NAME") or "",
                    "rate": money(item_line.get("RATE")),
                    "discount_amount": money(item_line.get("DISCOUNTFIXED")),
                    "discount_percent": float(item_line.get("DISCOUNT") or 0),
                    "taxable_amount": money(tax_line.get("AMOUNT") or tax_line.get("TAXABLEAMOUNTBEFOREBILLDISCOUNT")),
                    "tax_rate": float(tax_line.get("TOTALTAXVALUE") or 0),
                    "tax_amount": money(sum(float(t.get("AMOUNT") or 0) for t in taxes)),
                    "total_amount": money(tax_line.get("TOTALAMOUNT")),
                    "position": int(tax_line.get("SN") or 0),
                    "tax_names": ",".join(n for n in tax_name if n),
                }
            )
        rows.sort(key=lambda r: (r["position"], int(r["source_id"])))
        return rows

    def _invoice_payments(self, invoice_id: Any, invoice: dict, customer_source_id: Any) -> list[dict[str, Any]]:
        payments: list[dict[str, Any]] = []
        for row in sorted(self.payment_lines.get(invoice_id, []), key=lambda r: r.get("SN") or 0):
            mode = self.payment_modes.get(row.get("PAYMENTMODE_ID"), {})
            ledger = self.ledger.get(row.get("LEDGER_ID"), {})
            payments.append(
                {
                    "source_id": str(row["ID"]),
                    "invoice_source_id": str(invoice_id),
                    "invoice_number": invoice.get("invoice_number"),
                    "customer_source_id": str(customer_source_id),
                    "amount": money(row.get("AMOUNT")),
                    "payment_date": invoice.get("invoice_date"),
                    "payment_mode": mode.get("NAME") or ("Cash" if row.get("PAYMENTMODE_ID") == 1 else ""),
                    "ledger_name": ledger.get("NAME") or "",
                    "reference": row.get("CHEQUENUMBER") or "",
                    "notes": "Payment recorded inside the Innoventry invoice; the dump has no separate payment date.",
                }
            )
        return payments

    def _invoice_header(self, tx: dict) -> dict[str, Any] | None:
        invoice_id = tx.get("ID")
        taxable = self.taxable_tx.get(invoice_id)
        if not taxable:
            return None
        customer = self.ledger.get(taxable.get("LEDGER_ID"), {})
        voucher = self.vouchers.get(invoice_id, {})
        inv = self.inv_tx.get(invoice_id, {})
        status = self.tx_status.get(invoice_id, {})
        items = self._invoice_items(invoice_id)
        charges = self.other_charges.get(invoice_id, [])
        freight = money(sum(float(c.get("AMOUNT") or 0) for c in charges))
        total = money(taxable.get("BILLAMOUNT"))
        received = money(inv.get("RECEIVEDAMOUNT"))
        returned = money(inv.get("RETURNAMOUNT"))
        outstanding = money(total - received - returned)
        line_total = money(sum(i["total_amount"] for i in items))
        round_off = money(total - line_total - freight)
        if received <= 0:
            payment_status = "unpaid"
        elif received + returned > total + 0.01:
            # Check overpayment before "paid": an overpaid invoice also satisfies
            # the paid threshold, so the old ordering hid the exception.
            payment_status = "overpaid"
        elif received + returned >= total - 0.01:
            payment_status = "paid"
        else:
            payment_status = "partial"

        status_text = " ".join(
            str(status.get(k) or "") for k in ("ORDERSTATUS", "SUBSTATUS", "NOTE")
        ).lower()
        cancelled = (
            invoice_id in self.deleted_ids
            or "cancel" in status_text
            or str(tx.get("DTYPE") or "").lower().find("cancel") >= 0
        )
        invoice_number = voucher.get("VOUCHERNUMBER") or str(invoice_id)
        invoice = {
            "source_id": str(invoice_id),
            "invoice_number": invoice_number,
            "invoice_date": source_date(tx.get("TRANSACTIONDATE")),
            "due_date": source_date(status.get("DUEDATE")),
            "customer_source_id": str(taxable.get("LEDGER_ID")),
            "customer_name": customer.get("NAME") or "",
            "billing_address": inv.get("BILLINGADDRESS") or "",
            "shipping_address": " ".join(
                str(inv.get(k) or "").strip()
                for k in (
                    "SHIPPINGADDRESS",
                    "SHIPPINGADDRESS2",
                    "SHIPPINGADDRESS3",
                    "SHIPPINGADDRESSCITY",
                    "SHIPPINGADDRESSSTATE",
                    "SHIPPINGADDRESSPINCODE",
                )
                if str(inv.get(k) or "").strip()
            ),
            "taxable_amount": money(sum(i["taxable_amount"] for i in items)),
            "tax_amount": money(sum(i["tax_amount"] for i in items)),
            "freight_amount": freight,
            "round_off": round_off,
            "total_amount": total,
            "received_amount": received,
            "return_amount": returned,
            "outstanding_amount": outstanding,
            "payment_status": payment_status,
            "source_status": status.get("ORDERSTATUS") or "",
            "source_reference": tx.get("REFERENCENO") or "",
            "source_notes": tx.get("DESCRIPTION") or "",
            "is_cancelled": cancelled,
            "source_created_at": iso(tx.get("CREATIONDATE")),
            "source_modified_at": iso(tx.get("MODIFICATIONDATE")),
            "items": items,
            "payments": self._invoice_payments(
                invoice_id,
                {"invoice_date": source_date(tx.get("TRANSACTIONDATE")), "invoice_number": invoice_number},
                taxable.get("LEDGER_ID"),
            ),
            "source_hash_extra": {
                "status": status.get("ORDERSTATUS"),
                "received": received,
                "items": len(items),
            },
        }
        if abs(line_total + freight - total) > 1.0:
            # Round-off is legitimate, but a large gap needs a warning.
            self._warn(
                f"invoice {invoice_number} ({invoice_id}): bill {total}, lines+charges {line_total + freight}"
            )
        return invoice

    def _warn(self, message: str) -> None:
        self.batch.warnings.append(message)

    # ---------------------------------------------------------------- mapping
    def map(self) -> NormalizedBatch:
        self.batch = NormalizedBatch()
        self._map_company()
        self._map_parties()
        self._map_products()
        self._map_sales()
        self._map_purchases_and_returns()
        self._diagnostics()
        return self.batch

    def _map_company(self) -> None:
        rows = self.dump.table("BA_COMPANY")
        if not rows:
            return
        c = rows[0]
        self.batch.company = {
            "source_id": str(c.get("ID") or c.get("GUID") or c.get("COMPANYID") or "company"),
            "name": c.get("NAME") or "",
            "guid": c.get("GUID") or "",
            "company_code": c.get("COMPANYID") or "",
            "address": " ".join(
                str(c.get(k) or "").strip() for k in ("ADDRESS1", "ADDRESS2", "ADDRESS3") if c.get(k)
            ),
            "city": c.get("ADDRESS3") or "",
            "state": c.get("STATE") or "",
            "pincode": c.get("PIN") or "",
            "phone": c.get("PHONE") or "",
            "mobile": c.get("MOBILE") or "",
            "email": c.get("EMAIL") or "",
            "gstin": c.get("PAN") or "",
            "books_from": source_date(c.get("BOOKSFROM")),
        }

    def _map_parties(self) -> None:
        for ledger in self.ledger.values():
            group = self.group_name(ledger)
            if group == CUSTOMER_GROUP:
                record = self._ledger_party(ledger)
                record["customer_type"] = "wholesale"
                self.batch.customers.append(record)
            elif group == SUPPLIER_GROUP:
                record = self._ledger_party(ledger)
                record["payment_terms"] = str(ledger.get("NOOFCREDITDAYS") or "")
                self.batch.suppliers.append(record)
        self.batch.customers.sort(key=lambda r: r["name"].lower())
        self.batch.suppliers.sort(key=lambda r: r["name"].lower())

    def _map_products(self) -> None:
        for item_id, item in self.items.items():
            entity = self.entities.get(item_id, {})
            group = self.item_groups.get(item.get("ITEMGROUP_ID"), {})
            unit = self.units.get(item.get("UNIT_ID"), {})
            manufacturer = self.manufacturers.get(item.get("MANUFACTURER_ID"), {})
            self.batch.products.append(
                {
                    "source_id": str(item_id),
                    "sku": item.get("PRODUCTCODE") or "",
                    "name": entity.get("NAME") or "",
                    "description": entity.get("DESCRIPTION") or item.get("LONGDESCRIPTION") or "",
                    "category": group.get("NAME") or "",
                    "brand": manufacturer.get("NAME") or "",
                    "unit": unit.get("NAME") or "",
                    "hsn_code": item.get("HSNCODE") or "",
                    "purchase_rate": money(item.get("PURCHASEPRICE")),
                    "sales_rate": money(item.get("SELLINGPRICE")),
                    "wholesale_rate": money(item.get("WHOLESALEPRICE")),
                    "mrp": money(item.get("MRP")),
                    "stock_snapshot": round(float(self.stock.get(item_id, 0)), 4),
                    "is_active": not bool(item.get("DISABLED")),
                    "source_created_at": iso(entity.get("CREATIONDATE")),
                    "source_modified_at": iso(entity.get("MODIFICATIONDATE")),
                }
            )
        self.batch.products.sort(key=lambda r: (r["name"].lower(), r["sku"]))

    def _map_sales(self) -> None:
        for tx in self.transactions.values():
            dtype = tx.get("DTYPE")
            if dtype not in SALE_DTYPES:
                continue
            invoice = self._invoice_header(tx)
            if invoice is None:
                self._warn(f"sale transaction {tx.get('ID')} has no taxable header; skipped")
                continue
            self.batch.sales_invoices.append(invoice)
            self.batch.customer_payments.extend(invoice["payments"])
        self.batch.sales_invoices.sort(key=lambda r: (r["invoice_date"] or "", r["invoice_number"]))
        self.batch.customer_payments.sort(key=lambda r: int(r["source_id"]))

    def _map_purchases_and_returns(self) -> None:
        purchase_txs = [t for t in self.transactions.values() if t.get("DTYPE") in PURCHASE_DTYPES]
        return_txs = [t for t in self.transactions.values() if t.get("DTYPE") in RETURN_DTYPES]
        if purchase_txs:
            self.batch.warnings.append(
                f"{len(purchase_txs)} purchase transactions found, but this Innoventry build's "
                "purchase schema has not been inspected yet. They were not imported."
            )
        if return_txs:
            self.batch.warnings.append(
                f"{len(return_txs)} return/credit-note transactions found, but their schema has not "
                "been verified yet. They were not imported."
            )
        if not purchase_txs:
            self.batch.warnings.append(
                "No purchase transactions exist in this source snapshot; supplier purchases are empty."
            )

    def _diagnostics(self) -> None:
        numbers = Counter(i["invoice_number"] for i in self.batch.sales_invoices)
        duplicates = sorted(n for n, c in numbers.items() if c > 1)
        if duplicates:
            self.batch.warnings.append(f"duplicate invoice numbers in source: {duplicates[:10]}")
        self.batch.diagnostics = {
            "source_tables": len(self.dump.schemas),
            "source_rows": sum(len(v) for v in self.dump.rows.values()),
            "source_groups": {
                "customers": len(self.batch.customers),
                "suppliers": len(self.batch.suppliers),
                "products": len(self.batch.products),
                "sales_invoices": len(self.batch.sales_invoices),
                "sales_items": sum(len(i["items"]) for i in self.batch.sales_invoices),
                "payments": len(self.batch.customer_payments),
            },
            "totals": {
                "sales": round(sum(i["total_amount"] for i in self.batch.sales_invoices), 2),
                "received": round(sum(i["received_amount"] for i in self.batch.sales_invoices), 2),
                "outstanding": round(sum(i["outstanding_amount"] for i in self.batch.sales_invoices), 2),
            },
            "duplicate_invoice_numbers": duplicates,
            "declared_count_mismatches": self.dump.validate(),
        }
