from pathlib import Path
import sys
from collections import Counter, defaultdict

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "sync-agent"))
from innoventry_sync.h2dump import load_dump

dump = load_dump(Path(__file__).resolve().parents[1] / "storage" / "work" / "analyse" / "backup.h2.sql")
tx = {r["ID"]: r for r in dump.table("AC_ABS_TRANSACTION")}
taxable = {r["ID"]: r for r in dump.table("TS_TAXABLE_LINE")}
taxlines = defaultdict(list)
for r in dump.table("TS_TAX_LINE"): taxlines[r["TAXABLELINE_ID"]].append(r)
entities = {r["ID"]: r for r in dump.table("TS_TAXABLE_ENTITY")}
items = {r["ID"]: r for r in dump.table("INV_ITEM")}
inv_abs = {r["ID"]: r for r in dump.table("INV_ABS_INV_ORDER_TX")}
item_lines = [r for r in dump.table("INV_ITEM_LINE") if taxable.get(r["ID"], {}).get("TID") == 62]
print("line rows for 62:", len(item_lines))
for r in item_lines:
    t = taxable[r["ID"]]
    print(r)
    print(" taxable", t)
    print(" product", entities.get(t["TAXABLEENTITY_ID"], {}).get("NAME"), items.get(t["TAXABLEENTITY_ID"], {}).get("PRODUCTCODE"))
    print(" taxes", taxlines.get(r["ID"]))
    print(" other-charge UID", r.get("UID"))

print("\nOther charges for 677:")
for r in dump.table("INV_OTHER_CHARGES_LINE"):
    if r["TID"] == 677: print(r)
print("charges")
for r in dump.table("SC_CHARGES")[:20]: print(r)

print("\nstock detail line sample")
for r in dump.table("INV_STOCK_DETAIL_LINE")[:10]: print(r)

print("\nstock by item (top)")
stock = defaultdict(float)
for r in dump.table("INV_STOCK_DETAIL_LINE"):
    stock[r.get("TAXABLEENTITY_ID")] += (r.get("PRIMARYQUANTITY") or r.get("QUANTITY") or 0)
print(len(stock), sorted(stock.items(), key=lambda x: -x[1])[:10])

print("\nledger detail closing (sum credit - debit) for customers sample")
ld = defaultdict(lambda: [0.0, 0.0])
for r in dump.table("AC_LEDGER_DETAIL_LINE"):
    ld[r["LEDGER_ID"]][0] += r["DEBIT"] or 0
    ld[r["LEDGER_ID"]][1] += r["CREDIT"] or 0
led = {r["ID"]: r for r in dump.table("AC_LEDGER")}
for lid in [1808, 1916, 257, 1119, 323]:
    d, c = ld[lid]
    print(lid, led[lid]["NAME"], "open", led[lid]["OPENINGBALANCE"], "debit", d, "credit", c, "net", led[lid]["OPENINGBALANCE"] + d - c)

print("\nInvoice totals")
bills = [r for r in dump.table("TS_ABS_TAXABLE_TX")]
print("invoices", len(bills), "sum bill", round(sum(r["BILLAMOUNT"] for r in bills), 2))
pay = defaultdict(float)
for r in dump.table("AC_PAYMENT_LINE"): pay[r["TID"]] += r["AMOUNT"]
print("sum payments", round(sum(pay.values()), 2))
print("sum received field", round(sum(r["RECEIVEDAMOUNT"] for r in dump.table("INV_ABS_INV_ORDER_TX")), 2))
print("outstanding", round(sum(r["BILLAMOUNT"] for r in bills) - sum(pay.values()), 2))
print("invoices with payment", len(pay), "partial", sum(1 for r in bills if 0 < pay.get(r["ID"], 0) < r["BILLAMOUNT"]), "unpaid", sum(1 for r in bills if pay.get(r["ID"], 0) == 0))
print("payment > bill", sum(1 for r in bills if pay.get(r["ID"], 0) > r["BILLAMOUNT"]))
print("received mismatch", sum(1 for r in bills if abs(pay.get(r["ID"],0) - (inv_abs.get(r['ID'],{}).get('RECEIVEDAMOUNT') or 0)) > 0.01))

print("\nStatus values")
print(Counter(r.get("ORDERSTATUS") for r in dump.table("AC_TX_STATUS")))
print(Counter((r.get("CLOSED"), r.get("STATUS1"), r.get("STATUS2")) for r in dump.table("AC_TX_STATUS")).most_common(10))

print("\nQuotation txs")
for r in dump.table("AC_ABS_TRANSACTION"):
    if r["DTYPE"] != "SaleOrderTx": print(r["ID"], r["DTYPE"], r["TRANSACTIONDATE"])

print("\nAC_DELETEDTRANSACTION rows", dump.count("AC_DELETEDTRANSACTION"))
print("AC_TX_STATUS_HISTORY sample")
for r in dump.table("AC_TX_STATUS_HISTORY")[:5]: print(r)

print("\nInvoice with other charges / freight")
oc = defaultdict(list)
for r in dump.table("INV_OTHER_CHARGES_LINE"): oc[r["TID"]].append(r)
print("distinct tx", len(oc), "sum", round(sum(x["AMOUNT"] for v in oc.values() for x in v), 2))
for tid, rows in list(oc.items())[:10]: print(tid, rows)

print("\nBill vs line sums mismatch (first 10)")
for b in bills[:10]:
    lines = [r for r in dump.table("TS_TAXABLE_LINE") if r.get("TID") == b["ID"]]
    print(b["ID"], b["BILLAMOUNT"], round(sum(x["TOTALAMOUNT"] for x in lines),2), [x["TOTALAMOUNT"] for x in lines])
