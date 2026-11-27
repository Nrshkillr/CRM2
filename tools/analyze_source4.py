from pathlib import Path
import sys
from collections import Counter, defaultdict

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "sync-agent"))
from innoventry_sync.h2dump import load_dump

dump = load_dump(Path(__file__).resolve().parents[1] / "storage" / "work" / "analyse" / "backup.h2.sql")
tx = {r["ID"]: r for r in dump.table("AC_ABS_TRANSACTION")}
vch = {r["ID"]: r for r in dump.table("AC_ABS_VOUCHER_TX")}
tax_abs = {r["ID"]: r for r in dump.table("TS_ABS_TAXABLE_TX")}
inv_abs = {r["ID"]: r for r in dump.table("INV_ABS_INV_ORDER_TX")}
sales = [r for r in dump.table("AC_ABS_TRANSACTION") if r["DTYPE"] == "SaleOrderTx"]
quotes = [r for r in dump.table("AC_ABS_TRANSACTION") if r["DTYPE"] == "QuotationTx"]
print("sales", len(sales), "quotes", len(quotes))

bills = [tax_abs[r["ID"]] for r in sales]
print("sales sum", round(sum(b["BILLAMOUNT"] for b in bills), 2))

pay = defaultdict(float)
for r in dump.table("AC_PAYMENT_LINE"): pay[r["TID"]] += r["AMOUNT"]
print("payments", len(dump.table("AC_PAYMENT_LINE")), round(sum(pay.values()), 2))
for b in bills:
    rec = inv_abs.get(b["ID"], {}).get("RECEIVEDAMOUNT") or 0
    if abs(pay.get(b["ID"], 0) - rec) > 0.01:
        print("mismatch invoice", b["ID"], vch.get(b["ID"], {}).get("VOUCHERNUMBER"), "bill", b["BILLAMOUNT"], "paymentlines", pay.get(b["ID"], 0), "received", rec, "status", tax_abs[b["ID"]].get("PAYMENTMODE_ID"))

print("unpaid sum", round(sum(b["BILLAMOUNT"] for b in bills if pay.get(b["ID"], 0) == 0), 2))

stock = defaultdict(float)
for r in dump.table("INV_STOCK_DETAIL_LINE"):
    stock[r.get("ITEM_ID")] += (r.get("STOCKIN") or 0) - (r.get("STOCKOUT") or 0)
print("stock items", len(stock), "nonzero", sum(1 for v in stock.values() if v))
print(sorted(stock.items(), key=lambda x: -abs(x[1]))[:10])

print("\nOther charges by tx and charge names")
charges = {r["ID"]: r for r in dump.table("SC_CHARGES")}
oc = defaultdict(list)
for r in dump.table("INV_OTHER_CHARGES_LINE"): oc[r["TID"]].append(r)
print("charges table", charges)
for tid, rows in list(oc.items())[:8]: print(tid, rows)

print("\nBill reconciliation against lines + charges")
bad = 0
for b in bills:
    lines = [r for r in dump.table("TS_TAXABLE_LINE") if r.get("TID") == b["ID"]]
    total = sum(x["TOTALAMOUNT"] for x in lines) + sum(x["AMOUNT"] for x in oc.get(b["ID"], []))
    if abs(total - b["BILLAMOUNT"]) > 0.05:
        bad += 1
        if bad <= 5: print("bad", b["ID"], b["BILLAMOUNT"], round(total, 2), len(lines), oc.get(b["ID"]))
print("bad count", bad, "of", len(bills))

print("\nQuotation vouchers")
for q in quotes: print(q["ID"], vch.get(q["ID"], {}).get("VOUCHERNUMBER"), q["TRANSACTIONDATE"], tax_abs.get(q["ID"], {}).get("BILLAMOUNT"))

print("\nDue dates sample / missing")
print("missing due", sum(1 for r in sales if not dump.table("AC_TX_STATUS") or not any(s["TID"] == r["ID"] and s.get("DUEDATE") for s in dump.table("AC_TX_STATUS"))))
print("status closed", sum(1 for s in dump.table("AC_TX_STATUS") if s.get("CLOSED")))

print("\nItem count and names sample")
ents = {r["ID"]: r for r in dump.table("TS_TAXABLE_ENTITY")}
items = dump.table("INV_ITEM")[:5]
for i in items: print(ents.get(i["ID"], {}).get("NAME"), i["PRODUCTCODE"], i["WHOLESALEPRICE"], i["SELLINGPRICE"], i["PURCHASEPRICE"], i["UNIT_ID"])

print("\nCustomer count, supplier")
groups = {r["ID"]: r for r in dump.table("AC_LEDGER_GROUP")}
print(Counter(groups[r["LEDGERGROUP_ID"]]["NAME"] for r in dump.table("AC_LEDGER")))
print("suppliers:", [r for r in dump.table("AC_LEDGER") if groups[r["LEDGERGROUP_ID"]]["NAME"] == "Sundry Creditors"])

print("\nCustom attribute names")
for r in dump.table("BA_ATTRIBUTE"):
    print(r.get("ID"), r.get("NAME"), r.get("DTYPE"), r.get("TYPE"))
