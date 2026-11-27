import sqlite3, json
c = sqlite3.connect("storage/agent.db")
c.row_factory = sqlite3.Row
rows = [json.loads(r[0]) for r in c.execute("select data_json from records where entity='sales_invoices'")]
print("invoices", len(rows))
print("range", min(r["invoice_date"] for r in rows), max(r["invoice_date"] for r in rows))
from collections import Counter
print(Counter(r["invoice_date"][:4] for r in rows))
print("items", sum(len(r["items"]) for r in rows), "payments", sum(len(r["payments"]) for r in rows))
print("statuses", Counter(r["payment_status"] for r in rows))
print("with due", sum(1 for r in rows if r["due_date"]))
print("cancelled", sum(1 for r in rows if r["is_cancelled"]))
print("sample product", json.dumps([json.loads(r[0]) for r in c.execute("select data_json from records where entity='products' limit 1")], indent=1)[:800])
print("sample customer", json.dumps([json.loads(r[0]) for r in c.execute("select data_json from records where entity='customers' limit 1")], indent=1)[:800])
