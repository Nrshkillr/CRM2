"""Tests for :mod:`innoventry_sync.mapper` helpers and fixture mapping."""
from __future__ import annotations

import datetime as dt
import tempfile
import unittest
import uuid
from pathlib import Path

from innoventry_sync import mapper
from innoventry_sync.h2dump import Dump
from innoventry_sync.supabase_push import UUID_NAMESPACE, deterministic_id


def _fixture_rows() -> dict[str, list[dict]]:
    """A minimal dump: one customer, one supplier, one invoice, two payments."""
    return {
        "BA_COMPANY": [
            {
                "ID": 1,
                "NAME": "Liberty Test",
                "GUID": "guid-1",
                "COMPANYID": "LT",
                "ADDRESS1": "1 Main Street",
                "ADDRESS2": "Suite 2",
                "ADDRESS3": "Springfield",
                "STATE": "Test State",
                "PIN": "12345",
                "PHONE": "111",
                "MOBILE": "222",
                "EMAIL": "test@example.com",
                "PAN": "GSTIN-TEST",
                "BOOKSFROM": "2020-04-01 00:00:00",
            }
        ],
        "AC_LEDGER_GROUP": [
            {"ID": 10, "NAME": mapper.CUSTOMER_GROUP},
            {"ID": 11, "NAME": "Cash-in-Hand"},
            {"ID": 12, "NAME": "Bank Accounts"},
            {"ID": 13, "NAME": mapper.SUPPLIER_GROUP},
        ],
        "AC_LEDGER": [
            {
                "ID": 1,
                "NAME": "Acme Traders",
                "PRINTNAME": "Acme",
                "LEDGERGROUP_ID": 10,
                "VATNUMBER": "GSTIN-ACME",
                "AMOUNTCREDITLIMITS": "1000.50",
                "NOOFCREDITDAYS": 30,
                "CREATIONDATE": "2022-01-01 10:00:00",
                "MODIFICATIONDATE": "2022-01-02 10:00:00",
                "DISABLED": 0,
            },
            {"ID": 2, "NAME": "Cash", "LEDGERGROUP_ID": 11},
            {"ID": 3, "NAME": "GPAY Wallet", "LEDGERGROUP_ID": 12},
            {"ID": 4, "NAME": "Supplier One", "LEDGERGROUP_ID": 13},
        ],
        "AC_ABS_TRANSACTION": [
            {
                "ID": 100,
                "DTYPE": "SaleInvoiceTx",
                "TRANSACTIONDATE": "2022-02-03 12:00:00",
                "REFERENCENO": "REF-1",
                "CREATIONDATE": "2022-02-03 12:00:00",
                "MODIFICATIONDATE": "2022-02-04 12:00:00",
            }
        ],
        "TS_ABS_TAXABLE_TX": [{"ID": 100, "LEDGER_ID": 1, "BILLAMOUNT": 1000}],
        "AC_ABS_VOUCHER_TX": [{"ID": 100, "VOUCHERNUMBER": "INV-100"}],
        "INV_ABS_INV_ORDER_TX": [
            {"ID": 100, "RECEIVEDAMOUNT": 250, "RETURNAMOUNT": 0, "BILLINGADDRESS": "Street 1"}
        ],
        "AC_PAYMENT_MODE": [{"ID": 1, "NAME": "Cash"}, {"ID": 5, "NAME": "GPAY"}],
        "AC_PAYMENT_LINE": [
            {"ID": 501, "TID": 100, "PAYMENTMODE_ID": 1, "LEDGER_ID": 2, "AMOUNT": 100, "SN": 1},
            {"ID": 502, "TID": 100, "PAYMENTMODE_ID": 5, "LEDGER_ID": 3, "AMOUNT": 150, "SN": 2},
        ],
    }


class MapperHelperTests(unittest.TestCase):
    def test_money_rounds_half_up_and_handles_empty_values(self) -> None:
        self.assertEqual(mapper.money(None), 0.0)
        self.assertEqual(mapper.money(""), 0.0)
        self.assertEqual(mapper.money("1.005"), 1.01)
        self.assertEqual(mapper.money("1234.567"), 1234.57)
        self.assertEqual(mapper.money(-1.005), -1.01)

    def test_iso_and_source_date_normalise_h2_timestamps(self) -> None:
        self.assertIsNone(mapper.iso(None))
        self.assertIsNone(mapper.iso("   "))
        self.assertEqual(mapper.iso(dt.date(2024, 2, 3)), "2024-02-03")
        self.assertEqual(
            mapper.iso("2022-01-11 19:17:20.865"),
            "2022-01-11T19:17:20.865",
        )
        self.assertEqual(mapper.iso("2022-01-11"), "2022-01-11")
        self.assertIsNone(mapper.source_date(None))
        self.assertEqual(mapper.source_date(dt.date(2024, 2, 3)), "2024-02-03")
        self.assertEqual(
            mapper.source_date("2022-01-11 19:17:20.865"),
            "2022-01-11",
        )

    def test_normalized_batch_counts_includes_all_entities_and_line_items(self) -> None:
        batch = mapper.NormalizedBatch()
        batch.customers = [{"source_id": "1"}, {"source_id": "2"}]
        batch.suppliers = [{"source_id": "3"}]
        batch.products = [{"source_id": "4"}, {"source_id": "5"}, {"source_id": "6"}]
        batch.sales_invoices = [{"items": [{}, {}, {}]}, {"items": [{}]}]
        batch.customer_payments = [{"source_id": "7"}]
        batch.purchase_invoices = [{"items": [{}, {}]}]
        batch.supplier_payments = [{"source_id": "8"}]
        batch.returns = [{"source_id": "9"}]

        self.assertEqual(
            batch.counts(),
            {
                "customers": 2,
                "suppliers": 1,
                "products": 3,
                "sales_invoices": 2,
                "sales_invoice_items": 4,
                "customer_payments": 1,
                "purchase_invoices": 1,
                "purchase_invoice_items": 2,
                "supplier_payments": 1,
                "returns": 1,
            },
        )


class MappingTests(unittest.TestCase):
    def _make_dump(self) -> Dump:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        return Dump(path=Path(tmp.name) / "dump.sql", rows=_fixture_rows())

    def test_deterministic_source_uuids_are_stable_and_entity_scoped(self) -> None:
        # The mapper emits stable string source_ids; the production UUID helper
        # used for CRM primary keys lives in supabase_push.deterministic_id.
        batch = mapper.Mapper(self._make_dump()).map()
        customer_source_id = batch.customers[0]["source_id"]
        self.assertEqual(customer_source_id, "1")

        first = deterministic_id("org-1", "customers", customer_source_id)
        self.assertEqual(first, deterministic_id("org-1", "customers", customer_source_id))
        parsed = uuid.UUID(first)
        self.assertEqual(parsed.version, 5)
        self.assertEqual(first, str(uuid.uuid5(UUID_NAMESPACE, "org-1:customers:1")))
        self.assertNotEqual(first, deterministic_id("org-2", "customers", customer_source_id))
        self.assertNotEqual(first, deterministic_id("org-1", "suppliers", customer_source_id))
        self.assertNotEqual(first, deterministic_id("org-1", "customers", "2"))

    def test_cash_and_gpay_ledgers_do_not_become_customers(self) -> None:
        batch = mapper.Mapper(self._make_dump()).map()

        self.assertEqual([c["source_id"] for c in batch.customers], ["1"])
        self.assertEqual([s["source_id"] for s in batch.suppliers], ["4"])
        source_ids = {c["source_id"] for c in batch.customers}
        self.assertNotIn("2", source_ids)  # Cash ledger
        self.assertNotIn("3", source_ids)  # GPAY ledger

        self.assertEqual(len(batch.sales_invoices), 1)
        invoice = batch.sales_invoices[0]
        self.assertEqual(invoice["customer_source_id"], "1")
        self.assertEqual(invoice["payment_status"], "partial")
        self.assertEqual(
            {p["customer_source_id"] for p in batch.customer_payments},
            {"1"},
        )
        self.assertEqual(
            sorted(p["ledger_name"] for p in batch.customer_payments),
            ["Cash", "GPAY Wallet"],
        )

    def test_overpaid_invoice_is_not_misclassified_as_paid(self) -> None:
        rows = _fixture_rows()
        rows["INV_ABS_INV_ORDER_TX"][0]["RECEIVEDAMOUNT"] = 1200
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)

        batch = mapper.Mapper(
            Dump(path=Path(tmp.name) / "dump.sql", rows=rows)
        ).map()

        self.assertEqual(batch.sales_invoices[0]["payment_status"], "overpaid")
        self.assertEqual(batch.sales_invoices[0]["outstanding_amount"], -200.0)

    def test_mapping_counts_and_diagnostics_totals(self) -> None:
        batch = mapper.Mapper(self._make_dump()).map()

        self.assertEqual(
            batch.counts(),
            {
                "customers": 1,
                "suppliers": 1,
                "products": 0,
                "sales_invoices": 1,
                "sales_invoice_items": 0,
                "customer_payments": 2,
                "purchase_invoices": 0,
                "purchase_invoice_items": 0,
                "supplier_payments": 0,
                "returns": 0,
            },
        )
        self.assertEqual(
            batch.diagnostics["totals"],
            {"sales": 1000.0, "received": 250.0, "outstanding": 750.0},
        )
        self.assertEqual(
            batch.diagnostics["source_groups"],
            {
                "customers": 1,
                "suppliers": 1,
                "products": 0,
                "sales_invoices": 1,
                "sales_items": 0,
                "payments": 2,
            },
        )
        self.assertEqual(batch.company["source_id"], "1")
        self.assertEqual(batch.company["name"], "Liberty Test")
        self.assertEqual(batch.company["books_from"], "2020-04-01")


if __name__ == "__main__":
    unittest.main()
