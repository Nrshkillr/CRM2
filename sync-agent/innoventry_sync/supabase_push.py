"""Idempotent Supabase uploader using the PostgREST API.

Only the service-role key stored on the local Windows agent is used; the key is
never shipped to the browser.  Every row gets a deterministic UUID derived from
the organisation, entity and Innoventry source id, which makes retries and
resumes safe.
"""
from __future__ import annotations

import json
import logging
import time
import uuid
from typing import Any, Iterable

import httpx

from .config import AgentConfig
from .store import Store, canonical_json

log = logging.getLogger(__name__)

# Stable namespace for UUIDv5 identifiers.  Changing this would orphan data.
UUID_NAMESPACE = uuid.UUID("0e8e02d1-6a04-5c6f-9a51-4a2f9a8c3f11")

TABLE_ORDER = [
    "customers",
    "suppliers",
    "products",
    "sales_invoices",
    "sales_invoice_items",
    "customer_payments",
    "purchase_invoices",
    "purchase_invoice_items",
    "supplier_payments",
]


def deterministic_id(org_id: str, entity: str, source_id: str) -> str:
    return str(uuid.uuid5(UUID_NAMESPACE, f"{org_id}:{entity}:{source_id}"))


class PushError(Exception):
    pass


class SupabasePusher:
    def __init__(self, config: AgentConfig, store: Store):
        self.config = config
        self.store = store
        self.sb = config.supabase
        self.customer_source_ids = self._load_source_ids("customers")
        self.client = httpx.Client(
            base_url=self.sb.url,
            timeout=self.sb.timeout_seconds,
            headers={
                "apikey": self.sb.service_role_key,
                "Authorization": f"Bearer {self.sb.service_role_key}",
                "Content-Type": "application/json",
            },
        )

    def _load_source_ids(self, entity: str) -> set[str]:
        try:
            with self.store.connection() as conn:
                rows = conn.execute(
                    "SELECT source_id FROM records WHERE entity=? AND is_deleted=0", (entity,)
                ).fetchall()
                return {r["source_id"] for r in rows}
        except Exception:
            return set()

    def close(self) -> None:
        self.client.close()

    # ------------------------------------------------------------------ mapping
    def _common(self, entity: str, row: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": deterministic_id(self.sb.org_id, entity, str(row["source_id"])),
            "org_id": self.sb.org_id,
            "source_system": self.config.source_system,
            "source_id": str(row["source_id"]),
            "source_hash": row.get("_source_hash"),
            "source_modified_at": row.get("source_modified_at"),
            "source_created_at": row.get("source_created_at"),
        }

    def transform(self, entity: str, row: dict[str, Any]) -> list[tuple[str, list[dict[str, Any]]]]:
        common = self._common(entity, row)
        if entity == "customers":
            return [
                (
                    "customers",
                    [
                        {
                            **common,
                            "name": row.get("name"),
                            "print_name": row.get("print_name"),
                            "contact_person": row.get("contact_person"),
                            "mobile": row.get("mobile"),
                            "whatsapp": row.get("whatsapp"),
                            "alternate_mobile": row.get("alternate_mobile"),
                            "email": row.get("email"),
                            "gstin": row.get("gstin"),
                            "pan": row.get("pan"),
                            "customer_type": row.get("customer_type"),
                            "category": row.get("category"),
                            "billing_address": row.get("billing_address"),
                            "city": row.get("city"),
                            "state": row.get("state"),
                            "pincode": row.get("pincode"),
                            "credit_limit": row.get("credit_limit"),
                            "payment_terms_days": row.get("payment_terms_days"),
                            "opening_balance": row.get("opening_balance"),
                            "source_notes": row.get("notes"),
                            "is_active": row.get("is_active", True),
                        }
                    ],
                )
            ]
        if entity == "suppliers":
            return [
                (
                    "suppliers",
                    [
                        {
                            **common,
                            "name": row.get("name"),
                            "print_name": row.get("print_name"),
                            "contact_person": row.get("contact_person"),
                            "mobile": row.get("mobile"),
                            "whatsapp": row.get("whatsapp"),
                            "alternate_mobile": row.get("alternate_mobile"),
                            "email": row.get("email"),
                            "gstin": row.get("gstin"),
                            "pan": row.get("pan"),
                            "billing_address": row.get("billing_address"),
                            "city": row.get("city"),
                            "state": row.get("state"),
                            "pincode": row.get("pincode"),
                            "credit_limit": row.get("credit_limit"),
                            "opening_balance": row.get("opening_balance"),
                            "payment_terms": row.get("payment_terms"),
                            "bank_name": row.get("bank_name"),
                            "bank_account": row.get("bank_account"),
                            "bank_ifsc": row.get("bank_ifsc"),
                            "source_notes": row.get("notes"),
                            "is_active": row.get("is_active", True),
                        }
                    ],
                )
            ]
        if entity == "products":
            return [
                (
                    "products",
                    [
                        {
                            **common,
                            "sku": row.get("sku"),
                            "name": row.get("name"),
                            "description": row.get("description"),
                            "category": row.get("category"),
                            "brand": row.get("brand"),
                            "unit": row.get("unit"),
                            "hsn_code": row.get("hsn_code"),
                            "purchase_rate": row.get("purchase_rate"),
                            "sales_rate": row.get("sales_rate"),
                            "wholesale_rate": row.get("wholesale_rate"),
                            "mrp": row.get("mrp"),
                            "stock_snapshot": row.get("stock_snapshot"),
                            "is_active": row.get("is_active", True),
                        }
                    ],
                )
            ]
        if entity == "sales_invoices":
            customer_source = str(row.get("customer_source_id"))
            invoice = {
                **common,
                "invoice_number": row.get("invoice_number"),
                "invoice_date": row.get("invoice_date"),
                "due_date": row.get("due_date"),
                "customer_id": deterministic_id(self.sb.org_id, "customers", customer_source)
                if customer_source in self.customer_source_ids
                else None,
                "customer_source_id": customer_source,
                "customer_name": row.get("customer_name"),
                "billing_address": row.get("billing_address"),
                "shipping_address": row.get("shipping_address"),
                "taxable_amount": row.get("taxable_amount"),
                "tax_amount": row.get("tax_amount"),
                "freight_amount": row.get("freight_amount"),
                "round_off": row.get("round_off"),
                "total_amount": row.get("total_amount"),
                "received_amount": row.get("received_amount"),
                "return_amount": row.get("return_amount"),
                "outstanding_amount": row.get("outstanding_amount"),
                "payment_status": row.get("payment_status"),
                "source_status": row.get("source_status"),
                "source_reference": row.get("source_reference"),
                "source_notes": row.get("source_notes"),
                "is_cancelled": bool(row.get("is_cancelled")),
            }
            items = []
            for item in row.get("items", []):
                items.append(
                    {
                        "id": deterministic_id(
                            self.sb.org_id, "sales_invoice_items", f"{row['source_id']}:{item['source_id']}"
                        ),
                        "org_id": self.sb.org_id,
                        "source_system": self.config.source_system,
                        "source_id": str(item["source_id"]),
                        "source_hash": None,
                        "invoice_id": invoice["id"],
                        "product_id": deterministic_id(self.sb.org_id, "products", str(item["product_source_id"]))
                        if item.get("product_source_id")
                        else None,
                        "product_source_id": str(item.get("product_source_id") or ""),
                        "sku": item.get("sku"),
                        "name": item.get("name"),
                        "description": item.get("description"),
                        "quantity": item.get("quantity"),
                        "free_quantity": item.get("free_quantity"),
                        "unit": item.get("unit"),
                        "rate": item.get("rate"),
                        "discount_amount": item.get("discount_amount"),
                        "discount_percent": item.get("discount_percent"),
                        "taxable_amount": item.get("taxable_amount"),
                        "tax_rate": item.get("tax_rate"),
                        "tax_amount": item.get("tax_amount"),
                        "total_amount": item.get("total_amount"),
                        "position": item.get("position"),
                    }
                )
            return [("sales_invoices", [invoice]), ("sales_invoice_items", items)]
        if entity == "customer_payments":
            inv_source = str(row.get("invoice_source_id"))
            cust_source = str(row.get("customer_source_id") or "")
            return [
                (
                    "customer_payments",
                    [
                        {
                            **common,
                            "customer_id": deterministic_id(self.sb.org_id, "customers", cust_source)
                            if cust_source in self.customer_source_ids
                            else None,
                            "invoice_id": deterministic_id(self.sb.org_id, "sales_invoices", inv_source),
                            "invoice_source_id": inv_source,
                            "invoice_number": row.get("invoice_number"),
                            "amount": row.get("amount"),
                            "payment_date": row.get("payment_date"),
                            "payment_mode": row.get("payment_mode"),
                            "ledger_name": row.get("ledger_name"),
                            "reference": row.get("reference"),
                            "source_notes": row.get("notes"),
                        }
                    ],
                )
            ]
        if entity in {"purchase_invoices", "supplier_payments"}:
            # These are only emitted by adapters whose schema has been verified.
            return [(entity, [{**common, **{k: v for k, v in row.items() if not k.startswith("_")}}])]
        if entity == "returns":
            return []
        raise PushError(f"unknown entity: {entity}")

    # ------------------------------------------------------------------ upload
    def _post(self, table: str, rows: list[dict[str, Any]]) -> None:
        if not rows:
            return
        url = f"/rest/v1/{table}"
        params = {"on_conflict": "id"}
        body = json.dumps(rows, default=str, ensure_ascii=False)
        last_error: Exception | None = None
        for attempt in range(5):
            try:
                resp = self.client.post(
                    url,
                    params=params,
                    content=body,
                    headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
                )
                if resp.status_code in (200, 201, 204):
                    return
                if resp.status_code in (400, 401, 403, 404, 409):
                    raise PushError(f"{table}: HTTP {resp.status_code}: {resp.text[:800]}")
                last_error = PushError(f"{table}: HTTP {resp.status_code}: {resp.text[:400]}")
            except (httpx.TransportError, httpx.TimeoutException) as exc:
                last_error = exc
            sleep = min(30, 2**attempt)
            log.warning("Supabase upload retry %s for %s in %ss: %s", attempt + 1, table, sleep, last_error)
            time.sleep(sleep)
        raise PushError(f"{table}: upload failed after retries: {last_error}")

    def push_pending(self) -> dict[str, int]:
        if not self.sb.configured:
            raise PushError("Supabase is not configured (url/service key/org id)")
        pending = self.store.pending_outbox(limit=5000)
        if not pending:
            return {"pushed": 0, "failed": 0}
        grouped: dict[str, list[dict[str, Any]]] = {t: [] for t in TABLE_ORDER}
        outbox_ids: list[int] = []
        snapshot_ids: set[str] = set()
        try:
            for row in pending:
                data = json.loads(row["payload_json"])
                data["_source_hash"] = record_hash(data)
                for table, rows in self.transform(row["entity"], data):
                    grouped.setdefault(table, []).extend(rows)
                outbox_ids.append(row["id"])
                snapshot_ids.add(row["snapshot_id"])
            for table in TABLE_ORDER:
                rows = grouped.get(table) or []
                for start in range(0, len(rows), self.sb.batch_size):
                    self._post(table, rows[start : start + self.sb.batch_size])
            self.store.mark_outbox_sent(outbox_ids)
            for sid in snapshot_ids:
                self.store.mark_snapshot_pushed(sid)
            return {"pushed": len(outbox_ids), "failed": 0}
        except Exception as exc:
            self.store.mark_outbox_failed(outbox_ids, str(exc))
            for sid in snapshot_ids:
                self.store.mark_snapshot_push_failed(sid, str(exc))
            raise

    def check_connection(self) -> dict[str, Any]:
        if not self.sb.configured:
            return {"configured": False}
        resp = self.client.get("/rest/v1/organizations", params={"select": "id,name", "limit": 1})
        return {"configured": True, "status": resp.status_code, "body": resp.text[:500]}
