"""Build the demo dataset used when the web app runs without Supabase.

The structure is taken from the real Innoventry import, but customer identity
data is replaced with deterministic pseudonyms.  No real phone numbers, emails,
GSTINs or contact names leave the local machine.
"""
from __future__ import annotations

import json
import random
import sqlite3
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "storage" / "agent.db"
OUT = ROOT / "web" / "src" / "data" / "demo.json"

CITIES = [
    ("Tiruppur", "Tamil Nadu", "641604"),
    ("Coimbatore", "Tamil Nadu", "641001"),
    ("Erode", "Tamil Nadu", "638001"),
    ("Salem", "Tamil Nadu", "636001"),
    ("Chennai", "Tamil Nadu", "600001"),
    ("Madurai", "Tamil Nadu", "625001"),
    ("Bengaluru", "Karnataka", "560001"),
    ("Hyderabad", "Telangana", "500001"),
    ("Kochi", "Kerala", "682001"),
    ("Mumbai", "Maharashtra", "400001"),
]

FIRST = [
    "Aarav", "Vivaan", "Aditya", "Arjun", "Karthik", "Rahul", "Sanjay", "Vijay",
    "Suresh", "Ramesh", "Anil", "Sunil", "Prakash", "Deepak", "Manoj", "Ravi",
    "Ashok", "Senthil", "Mohan", "Kumar", "Naveen", "Harish", "Ganesh", "Prasad",
    "Raghav", "Nithin", "Sathish", "Vignesh", "Bharath", "Dinesh",
]
LAST = [
    "Sharma", "Patel", "Reddy", "Nair", "Iyer", "Menon", "Gupta", "Agarwal",
    "Kumar", "Rao", "Naidu", "Pillai", "Shetty", "Hegde", "Jain", "Mehta",
    "Verma", "Yadav", "Choudhary", "Das", "Bose", "Kulkarni", "Desai", "Joshi",
    "Kapoor", "Malhotra", "Saxena", "Bhat", "Kamath", "Prabhu",
]
TRADE = [
    "Traders", "Enterprises", "Agencies", "Distributors", "Textiles",
    "Garments", "Stores", "Mart", "Exports", "Marketing",
]
PREFIX = [
    "Shree", "Sri", "Om", "Jai", "Royal", "New", "Global", "Prime", "Metro",
    "Sunrise", "Star", "Unique", "Modern", "National", "Supreme", "Elite",
    "Grand", "Smart", "Vishal", "Deep", "Krishna", "Ganesh", "Balaji",
    "Akshaya", "Sree", "Vijay", "Anand", "Bharath", "Chandra", "Diamond",
]

COURIERS = ["Delhivery", "Blue Dart", "DTDC", "Ekart", "India Post", "XpressBees"]
EXPENSE_CATEGORIES = ["courier", "transport", "packaging", "loading", "staff", "rent", "utilities", "other"]


def load_records(conn: sqlite3.Connection, entity: str) -> list[dict]:
    rows = conn.execute(
        "select data_json from records where entity=? order by cast(source_id as int)", (entity,)
    ).fetchall()
    return [json.loads(r[0]) for r in rows]


def fake_phone(idx: int) -> str:
    return f"9{800000000 + (idx * 7919) % 199999999}"[:10]


def fake_gstin(idx: int) -> str:
    return f"33DEMO{idx % 10000:04d}A1Z{idx % 10}"


def make_names(count: int) -> list[str]:
    names = []
    for i in range(count):
        prefix = PREFIX[i % len(PREFIX)]
        last = LAST[(i * 7) % len(LAST)]
        trade = TRADE[(i // len(PREFIX)) % len(TRADE)]
        names.append(f"{prefix} {last} {trade}")
    # Guarantee uniqueness even for large customer counts.
    seen: dict[str, int] = {}
    unique = []
    for name in names:
        seen[name] = seen.get(name, 0) + 1
        unique.append(name if seen[name] == 1 else f"{name} {seen[name]}")
    return unique


def main() -> None:
    conn = sqlite3.connect(DB)
    conn.row_factory = sqlite3.Row
    customers = load_records(conn, "customers")
    products = load_records(conn, "products")
    invoices = load_records(conn, "sales_invoices")
    suppliers = load_records(conn, "suppliers")
    snapshot = conn.execute("select * from snapshots order by imported_at desc limit 1").fetchone()

    rng = random.Random(20261126)
    names = make_names(len(customers))
    name_by_source = {}

    demo_customers = []
    for idx, c in enumerate(customers):
        name = names[idx]
        name_by_source[c["source_id"]] = name
        city, state, pin = CITIES[idx % len(CITIES)]
        contact_first = FIRST[idx % len(FIRST)]
        contact_last = LAST[(idx * 7) % len(LAST)]
        demo_customers.append(
            {
                "id": f"c-{c['source_id']}",
                "sourceId": c["source_id"],
                "name": name,
                "contactPerson": f"{contact_first} {contact_last}",
                "mobile": fake_phone(idx),
                "whatsapp": fake_phone(idx) if idx % 4 != 0 else None,
                "email": f"accounts{idx + 1:03d}@example.com",
                "gstin": fake_gstin(idx),
                "city": c.get("city") or city,
                "state": c.get("state") or state,
                "pincode": c.get("pincode") or pin,
                "billingAddress": "",
                "creditLimit": c.get("credit_limit") or 0,
                "paymentTermsDays": c.get("payment_terms_days") or 0,
                "openingBalance": c.get("opening_balance") or 0,
                "customerType": "wholesale",
                "category": "Sundry Debtors",
                "assignedTo": ["Arun (Sales)", "Priya (Sales)", "Karthik (Sales)", "Meena (Sales)"][idx % 4],
                "isActive": c.get("is_active", True),
                "createdAt": (c.get("source_created_at") or "2022-01-01")[:10],
            }
        )

    demo_products = []
    for idx, p in enumerate(products):
        demo_products.append(
            {
                "id": f"p-{p['source_id']}",
                "sourceId": p["source_id"],
                "sku": p.get("sku") or "",
                "name": p.get("name") or "",
                "description": p.get("description") or "",
                "category": p.get("category") or "General",
                "brand": p.get("brand") or "",
                "unit": p.get("unit") or "PCS",
                "hsnCode": p.get("hsn_code") or "",
                "purchaseRate": p.get("purchase_rate") or 0,
                "salesRate": p.get("sales_rate") or 0,
                "wholesaleRate": p.get("wholesale_rate") or 0,
                "mrp": p.get("mrp") or 0,
                "stock": p.get("stock_snapshot") or 0,
                "reorderLevel": 20 if idx % 3 == 0 else 10,
                "isActive": p.get("is_active", True),
            }
        )

    demo_invoices = []
    overdue_candidates = []
    for inv in invoices:
        customer_name = name_by_source.get(inv["customer_source_id"], "Walk-in Customer")
        items = [
            {
                "id": f"ii-{item['source_id']}",
                "productId": f"p-{item.get('product_source_id')}",
                "sku": item.get("sku") or "",
                "name": item.get("name") or "",
                "quantity": item.get("quantity") or 0,
                "freeQuantity": item.get("free_quantity") or 0,
                "unit": item.get("unit") or "PCS",
                "rate": item.get("rate") or 0,
                "discountAmount": item.get("discount_amount") or 0,
                "discountPercent": item.get("discount_percent") or 0,
                "taxableAmount": item.get("taxable_amount") or 0,
                "taxRate": item.get("tax_rate") or 0,
                "taxAmount": item.get("tax_amount") or 0,
                "totalAmount": item.get("total_amount") or 0,
            }
            for item in inv.get("items", [])
        ]
        payments = [
            {
                "id": f"pay-{p['source_id']}",
                "invoiceId": f"inv-{inv['source_id']}",
                "invoiceNumber": inv["invoice_number"],
                "customerId": f"c-{inv['customer_source_id']}",
                "amount": p.get("amount") or 0,
                "paymentDate": p.get("payment_date"),
                "paymentMode": p.get("payment_mode") or "Cash",
                "reference": p.get("reference") or "",
                "notes": "Recorded with the invoice in the source system.",
            }
            for p in inv.get("payments", [])
        ]
        record = {
            "id": f"inv-{inv['source_id']}",
            "sourceId": inv["source_id"],
            "invoiceNumber": inv["invoice_number"],
            "invoiceDate": inv["invoice_date"],
            "dueDate": inv.get("due_date"),
            "customerId": f"c-{inv['customer_source_id']}",
            "customerName": customer_name,
            "billingAddress": "",
            "shippingAddress": "",
            "taxableAmount": inv.get("taxable_amount") or 0,
            "taxAmount": inv.get("tax_amount") or 0,
            "freightAmount": inv.get("freight_amount") or 0,
            "roundOff": inv.get("round_off") or 0,
            "totalAmount": inv.get("total_amount") or 0,
            "receivedAmount": inv.get("received_amount") or 0,
            "returnAmount": inv.get("return_amount") or 0,
            "outstandingAmount": inv.get("outstanding_amount") or 0,
            "paymentStatus": inv.get("payment_status") or "unpaid",
            "sourceStatus": inv.get("source_status") or "",
            "isCancelled": inv.get("is_cancelled", False),
            "items": items,
            "payments": payments,
        }
        demo_invoices.append(record)
        if record["outstandingAmount"] > 0 and record["paymentStatus"] != "paid":
            overdue_candidates.append(record)

    overdue_candidates.sort(key=lambda r: r["invoiceDate"])

    # ------------------------------------------------------------------ dispatch
    dispatches = []
    recent = [inv for inv in demo_invoices if inv["invoiceDate"] >= "2025-06-01"]
    for idx, inv in enumerate(sorted(recent, key=lambda r: r["invoiceDate"], reverse=True)):
        if idx >= 90:
            break
        status = ["not_dispatched", "packed", "dispatched", "in_transit", "delivered", "delivered", "failed"][idx % 7]
        packing = {"not_dispatched": "not_packed", "packed": "packed", "failed": "packed"}.get(status, "ready")
        dispatch_date = (date.fromisoformat(inv["invoiceDate"]) + timedelta(days=1 + idx % 3)).isoformat()
        tracking = f"TRK{8600000 + idx * 37}" if status not in {"not_dispatched", "packed"} else ""
        courier = COURIERS[idx % len(COURIERS)]
        expected = (date.fromisoformat(dispatch_date) + timedelta(days=4 + idx % 5)).isoformat()
        delivered = (
            (date.fromisoformat(dispatch_date) + timedelta(days=3 + idx % 4)).isoformat()
            if status == "delivered"
            else None
        )
        dispatches.append(
            {
                "id": f"d-{inv['id']}",
                "invoiceId": inv["id"],
                "invoiceNumber": inv["invoiceNumber"],
                "customerId": inv["customerId"],
                "customerName": inv["customerName"],
                "city": next((c["city"] for c in demo_customers if c["id"] == inv["customerId"]), ""),
                "packingStatus": packing,
                "dispatchStatus": status,
                "courierCompany": courier if status not in {"not_dispatched", "packed"} else None,
                "trackingNumber": tracking or None,
                "parcelsCount": 1 + idx % 3,
                "weightKg": round(3 + (idx * 13) % 42 + 0.5, 1),
                "freightCost": round(80 + (idx * 17) % 420, 2),
                "dispatchDate": dispatch_date if status not in {"not_dispatched", "packed"} else None,
                "expectedDeliveryDate": expected if status not in {"not_dispatched", "packed"} else None,
                "actualDeliveryDate": delivered,
                "remarks": "Handle with care" if idx % 9 == 0 else "",
            }
        )

    # ------------------------------------------------------------------ reminders
    reminders = []
    for idx, inv in enumerate(overdue_candidates[-16:]):
        due = date.fromisoformat(inv["dueDate"] or inv["invoiceDate"])
        reminders.append(
            {
                "id": f"r-{idx + 1}",
                "type": "payment_followup" if idx % 3 != 2 else "dispatch_followup",
                "title": (
                    f"Collect ₹{inv['outstandingAmount']:,.0f} from {inv['customerName']}"
                    if idx % 3 != 2
                    else f"Confirm delivery for {inv['invoiceNumber']}"
                ),
                "entityType": "invoice",
                "entityId": inv["id"],
                "entityLabel": inv["invoiceNumber"],
                "message": (
                    f"Invoice {inv['invoiceNumber']} is overdue. Outstanding ₹{inv['outstandingAmount']:,.2f}."
                    if idx % 3 != 2
                    else f"Check courier status and confirm delivery for {inv['customerName']}."
                ),
                "dueAt": (due + timedelta(days=(idx % 5) - 2)).isoformat(),
                "status": "pending" if idx < 11 else "done",
                "priority": ["normal", "high", "urgent", "normal"][idx % 4],
                "assignedTo": ["Arun (Sales)", "Priya (Sales)", "Meena (Accounts)"][idx % 3],
                "createdAt": (due - timedelta(days=1)).isoformat(),
            }
        )

    # ------------------------------------------------------------------ expenses
    expenses = []
    start = date(2026, 8, 1)
    for idx in range(28):
        category = EXPENSE_CATEGORIES[idx % len(EXPENSE_CATEGORIES)]
        amount = round(450 + (idx * 337) % 5200, 2)
        expenses.append(
            {
                "id": f"e-{idx + 1}",
                "category": category,
                "expenseDate": (start + timedelta(days=idx * 4)).isoformat(),
                "amount": amount,
                "paymentMethod": ["Cash", "UPI", "Bank transfer"][idx % 3],
                "vendor": ["Sri Courier Services", "TN Transport", "Packwell", "Office landlord", "TNEB", "Staff advance"][idx % 6],
                "reference": f"EXP-{2026}-{idx + 1:04d}",
                "notes": "",
            }
        )

    # ------------------------------------------------------------------ purchases
    demo_suppliers = [
        {
            "id": "s-1",
            "sourceId": "9001",
            "name": "Kovai Textiles Distributors",
            "contactPerson": "R. Manikandan",
            "mobile": "9843012345",
            "email": "sales@example.com",
            "gstin": "33DEMO9001A1Z1",
            "city": "Coimbatore",
            "state": "Tamil Nadu",
            "creditLimit": 500000,
            "paymentTerms": "30",
            "openingBalance": 0,
            "isActive": True,
        },
        {
            "id": "s-2",
            "sourceId": "9002",
            "name": "Chennai Fancy Wholesale",
            "contactPerson": "S. Ramesh",
            "mobile": "9843098765",
            "email": "accounts@example.com",
            "gstin": "33DEMO9002A1Z2",
            "city": "Chennai",
            "state": "Tamil Nadu",
            "creditLimit": 300000,
            "paymentTerms": "15",
            "openingBalance": 24500,
            "isActive": True,
        },
    ]
    if suppliers:
        demo_suppliers[0]["name"] = "Kovai Textiles Distributors"

    purchases = []
    for idx in range(9):
        supplier = demo_suppliers[idx % 2]
        product = demo_products[(idx * 5) % len(demo_products)]
        qty = 20 + idx * 5
        rate = round(product["purchaseRate"] or product["wholesaleRate"] * 0.6 or 100, 2)
        total = round(qty * rate, 2)
        pdate = (date(2026, 9, 3) + timedelta(days=idx * 9)).isoformat()
        purchases.append(
            {
                "id": f"pur-{idx + 1}",
                "purchaseNumber": f"PUR-{2026}-{idx + 1:03d}",
                "purchaseDate": pdate,
                "dueDate": (date.fromisoformat(pdate) + timedelta(days=30)).isoformat(),
                "supplierId": supplier["id"],
                "supplierName": supplier["name"],
                "taxableAmount": round(total / 1.12, 2),
                "taxAmount": round(total - total / 1.12, 2),
                "totalAmount": total,
                "paidAmount": total if idx % 3 == 0 else 0,
                "outstandingAmount": 0 if idx % 3 == 0 else total,
                "paymentStatus": "paid" if idx % 3 == 0 else "unpaid",
                "items": [
                    {
                        "id": f"puri-{idx + 1}",
                        "productId": product["id"],
                        "sku": product["sku"],
                        "name": product["name"],
                        "quantity": qty,
                        "unit": product["unit"],
                        "rate": rate,
                        "taxableAmount": round(total / 1.12, 2),
                        "taxRate": 12,
                        "taxAmount": round(total - total / 1.12, 2),
                        "totalAmount": total,
                    }
                ],
            }
        )

    supplier_payments = [
        {
            "id": f"sp-{idx + 1}",
            "supplierId": purchases[idx]["supplierId"],
            "supplierName": purchases[idx]["supplierName"],
            "purchaseId": purchases[idx]["id"],
            "purchaseNumber": purchases[idx]["purchaseNumber"],
            "amount": purchases[idx]["totalAmount"],
            "paymentDate": (date.fromisoformat(purchases[idx]["purchaseDate"]) + timedelta(days=9)).isoformat(),
            "paymentMode": ["Bank transfer", "UPI", "Cash"][idx % 3],
            "reference": f"UTR{770000 + idx}",
        }
        for idx in range(0, len(purchases), 3)
    ]

    # ------------------------------------------------------------------ returns
    sales_returns = []
    for idx in range(4):
        inv = demo_invoices[-(idx + 3) * 7]
        amount = round(inv["totalAmount"] * 0.15, 2)
        sales_returns.append(
            {
                "id": f"sr-{idx + 1}",
                "returnNumber": f"SR-{2026}-{idx + 1:03d}",
                "returnDate": (date.fromisoformat(inv["invoiceDate"]) + timedelta(days=11)).isoformat(),
                "invoiceId": inv["id"],
                "invoiceNumber": inv["invoiceNumber"],
                "customerId": inv["customerId"],
                "customerName": inv["customerName"],
                "reason": ["Damaged in transit", "Wrong item shipped", "Customer refused", "Excess quantity"][idx],
                "totalAmount": amount,
                "refundAmount": amount,
                "status": ["approved", "refunded", "open", "approved"][idx],
            }
        )

    follow_ups = []
    for idx, customer in enumerate(demo_customers[:8]):
        follow_ups.append(
            {
                "id": f"f-{idx + 1}",
                "title": ["Call about new catalogue", "Quote follow-up", "Credit limit review", "Visit shop", "Collect feedback", "Introduce new brand", "Payment reminder call", "Re-order check"][idx],
                "entityType": "customer",
                "entityId": customer["id"],
                "entityLabel": customer["name"],
                "dueDate": (date(2026, 11, 26) + timedelta(days=idx - 2)).isoformat(),
                "status": "open" if idx < 6 else "done",
                "priority": ["normal", "high", "normal", "low", "high", "normal", "urgent", "low"][idx],
                "assignedTo": ["Arun (Sales)", "Priya (Sales)"][idx % 2],
                "notes": "",
            }
        )

    notifications = []
    for idx in range(10):
        inv = demo_invoices[-(idx + 1) * 3]
        notifications.append(
            {
                "id": f"n-{idx + 1}",
                "channel": ["whatsapp", "sms", "email"][idx % 3],
                "recipient": demo_customers[idx % len(demo_customers)]["mobile"],
                "subject": "Payment reminder" if idx % 2 == 0 else "Dispatch update",
                "body": f"Dear customer, invoice {inv['invoiceNumber']} has an outstanding balance.",
                "status": ["sent", "sent", "failed", "queued"][idx % 4],
                "sentAt": (date(2026, 11, 20) + timedelta(days=idx % 6)).isoformat(),
                "entityId": inv["id"],
                "channelLabel": inv["invoiceNumber"],
            }
        )

    data = {
        "generatedAt": "2026-11-26T00:00:00Z",
        "company": {
            "name": "Liberty Enterprises (Demo)",
            "gstin": "33DEMO1234A1Z5",
            "address": "48, Market Road",
            "city": "Tiruppur",
            "state": "Tamil Nadu",
            "pincode": "641604",
            "phone": "0421-2223344",
            "email": "hello@example.com",
            "booksFrom": "2022-01-01",
        },
        "customers": demo_customers,
        "products": demo_products,
        "invoices": demo_invoices,
        "suppliers": demo_suppliers,
        "purchaseInvoices": purchases,
        "supplierPayments": supplier_payments,
        "salesReturns": sales_returns,
        "dispatches": dispatches,
        "reminders": reminders,
        "expenses": expenses,
        "followUps": follow_ups,
        "notifications": notifications,
        "syncHistory": [
            {
                "id": "sync-1",
                "file": "backup.sql.zip",
                "folder": snapshot["folder"] if snapshot else "2026-11-25_21_33_33",
                "status": "success",
                "customers": 226,
                "products": 338,
                "invoices": 856,
                "payments": 441,
                "durationSeconds": 28.8,
                "syncedAt": "2026-11-25T21:36:12+05:30",
                "checksum": (snapshot["archive_sha256"][:16] + "…") if snapshot else "86c0cc700367…",
            },
            {
                "id": "sync-2",
                "file": "backup.sql.zip",
                "folder": "2026-11-17_13_13_41",
                "status": "success",
                "customers": 224,
                "products": 337,
                "invoices": 849,
                "payments": 437,
                "durationSeconds": 30.2,
                "syncedAt": "2026-11-17T13:16:04+05:30",
                "checksum": "a71f4c323c98…",
            },
            {
                "id": "sync-3",
                "file": "backup.sql.zip",
                "folder": "2026-11-05_20_57_50",
                "status": "warning",
                "customers": 221,
                "products": 334,
                "invoices": 842,
                "payments": 431,
                "durationSeconds": 27.4,
                "syncedAt": "2026-11-05T21:01:19+05:30",
                "checksum": "9f23b8ee4a01…",
                "message": "4 rows skipped: customer name was blank in source.",
            },
        ],
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    size = OUT.stat().st_size
    print(f"wrote {OUT} ({size/1024/1024:.2f} MB)")
    print(
        "customers", len(demo_customers), "products", len(demo_products),
        "invoices", len(demo_invoices), "dispatches", len(dispatches),
        "reminders", len(reminders), "purchases", len(purchases),
    )


if __name__ == "__main__":
    main()
