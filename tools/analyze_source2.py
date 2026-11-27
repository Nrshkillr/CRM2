from pathlib import Path
import sys
from collections import Counter, defaultdict

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "sync-agent"))
from innoventry_sync.h2dump import load_dump  # noqa: E402

dump = load_dump(Path(__file__).resolve().parents[1] / "storage" / "work" / "analyse" / "backup.h2.sql")

led = dump.table("AC_LEDGER")
contact = {r["ID"]: r for r in dump.table("BA_CONTACT")}
groups = {r["ID"]: r for r in dump.table("AC_LEDGER_GROUP")}
print("ledger counts by group:")
for gid, n in Counter(r["LEDGERGROUP_ID"] for r in led).most_common():
    print(" ", gid, groups.get(gid, {}).get("NAME"), n)

print("\ncustomer ledgers sample with contact")
n = 0
for r in led:
    if groups.get(r["LEDGERGROUP_ID"], {}).get("NAME") == "Sundry Debtors":
        c = contact.get(r.get("CONTACT_ID")) or {}
        print({k: r.get(k) for k in ["ID","NAME","PRINTNAME","VATNUMBER","GSTINSTATUS","OPENINGBALANCE","AMOUNTCREDITLIMITS","NOOFCREDITDAYS","DISABLED"]})
        print("  contact:", {k: c.get(k) for k in ["ID","NAME","CONTACTPERSON","MOBILE","ALTERNATENO1","EMAIL","ADDRESS","PINCODE","CITY_ID","STATE_ID","BANKACNO","BANKIFSCCODE","BANKNAME"]})
        n += 1
        if n >= 4: break

print("\nTAX table")
for r in dump.table("TS_TAX"): print(r)

print("\nTAX groups all")
for r in dump.table("TS_TAX_GROUP"): print(r["ID"], r["NAME"], r["DISPLAYNAME"])

print("\nUnits")
for r in dump.table("INV_UNIT")[:10]: print(r)

print("\nItem groups")
for r in dump.table("INV_ITEM_GROUP"): print(r)

print("\nItem group categories")
for r in dump.table("INV_ITEM_GROUP_CATEGORY"): print(r)

print("\nManufacturers")
for r in dump.table("INV_MANUFACTURER")[:10]: print(r)

print("\nCities/states")
for r in dump.table("BA_CITY")[:5]: print(r)
for r in dump.table("BA_STATE")[:5]: print(r)

print("\nPayment lines grouped by TID sample")
by_tid = defaultdict(list)
for r in dump.table("AC_PAYMENT_LINE"): by_tid[r["TID"]].append(r)
print("distinct TIDs", len(by_tid), "total", sum(len(v) for v in by_tid.values()))
for tid, rows in list(by_tid.items())[:5]: print(tid, rows)

print("\nLedger detail lines for sample invoice 62")
for r in dump.table("AC_LEDGER_DETAIL_LINE"):
    if r["TID"] == 62: print(r)

print("\nSales status/amounts join for first 5 invoices")
tx = {r["ID"]: r for r in dump.table("AC_ABS_TRANSACTION")}
vch = {r["ID"]: r for r in dump.table("AC_ABS_VOUCHER_TX")}
tax_abs = {r["ID"]: r for r in dump.table("TS_ABS_TAXABLE_TX")}
inv_abs = {r["ID"]: r for r in dump.table("INV_ABS_INV_ORDER_TX")}
status = {r["TID"]: r for r in dump.table("AC_TX_STATUS")}
for i in range(856):
    tid = sorted(tx)[i]
    r = tx[tid]
    if r["DTYPE"] != "SaleOrderTx": continue
    print(tid, vch.get(tid, {}).get("VOUCHERNUMBER"), r["TRANSACTIONDATE"], tax_abs.get(tid, {}).get("LEDGER_ID"), tax_abs.get(tid, {}).get("BILLAMOUNT"), inv_abs.get(tid, {}).get("RECEIVEDAMOUNT"), status.get(tid, {}).get("DUEDATE"), status.get(tid, {}).get("ORDERSTATUS"))
    if i > 10: break

print("\nLine detail sample invoice 62")
lines = [r for r in dump.table("INV_ITEM_LINE") if r["TID"] == 62]
taxable = {r["ID"]: r for r in dump.table("TS_TAXABLE_LINE")}
taxlines = defaultdict(list)
for r in dump.table("TS_TAX_LINE"): taxlines[r["TAXABLELINE_ID"]].append(r)
entities = {r["ID"]: r for r in dump.table("TS_TAXABLE_ENTITY")}
items = {r["ID"]: r for r in dump.table("INV_ITEM")}
for r in lines:
    t = taxable.get(r["ID"])
    print(r)
    print(" taxable", t)
    print(" item", entities.get(t["TAXABLEENTITY_ID"], {}).get("NAME"), items.get(t["TAXABLEENTITY_ID"], {}).get("PRODUCTCODE"))
    print(" taxes", taxlines.get(r["ID"]))

print("\nOther charges for invoice 677")
for r in dump.table("INV_OTHER_CHARGES_LINE"):
    if r["TID"] == 677: print(r)

print("\nInvoice counts by year")
print(Counter(str(tx[r["ID"]]["TRANSACTIONDATE"])[:4] for r in dump.table("TS_ABS_TAXABLE_TX")))

print("\nNegative / zero bills")
print(sum(1 for r in dump.table("TS_ABS_TAXABLE_TX") if r["BILLAMOUNT"] <= 0))

print("\nMax ids")
for t in ["AC_ABS_TRANSACTION","AC_LEDGER","INV_ITEM","INV_ITEM_LINE","AC_PAYMENT_LINE"]:
    rows = dump.table(t)
    print(t, max((r["ID"] for r in rows), default=None), len(rows))
