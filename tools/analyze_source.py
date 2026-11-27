from pathlib import Path
import sys
import zipfile
import hashlib

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "sync-agent"))
from innoventry_sync.h2dump import load_dump  # noqa: E402

zip_path = Path(r"C:\Innoventry\backup\LIBERTY ENTERPRISES GST\2026-11-25_21_33_33\backup.sql.zip")
work = Path(__file__).resolve().parents[1] / "storage" / "work" / "analyse"
work.mkdir(parents=True, exist_ok=True)
dump_path = work / "backup.h2.sql"
with zipfile.ZipFile(zip_path) as z:
    info = z.getinfo("backup.h2.sql")
    data = z.read(info)
dump_path.write_bytes(data)
print("sha256", hashlib.sha256(data).hexdigest(), "bytes", len(data), "crc", f"{info.CRC:08x}")

d = load_dump(dump_path)
print("tables", len(d.schemas), "rows", sum(len(v) for v in d.rows.values()))
probs = d.validate()
print("validation problems:", probs[:10], "count", len(probs))
print("warnings", len(d.warnings), d.warnings[:5])

from collections import Counter
for t in ["AC_ABS_TRANSACTION", "AC_LEDGER", "BA_CONTACT", "TS_TAXABLE_ENTITY", "AC_LEDGER_GROUP", "INV_ITEM_GROUP", "INV_UNIT", "TS_TAX_GROUP", "AC_PAYMENT_TX"]:
    print(t, d.count(t))

print("\nDTYPE distribution in AC_ABS_TRANSACTION")
print(Counter(r["DTYPE"] for r in d.table("AC_ABS_TRANSACTION")).most_common())

print("\nLedger groups")
for r in d.table("AC_LEDGER_GROUP"):
    print(r.get("ID"), r.get("NAME"), r.get("TYPE"), r.get("DTYPE"), r.get("PARENT_ID"))
print("\nLedger TYPE distribution")
print(Counter((r.get("TYPE"), r.get("DTYPE")) for r in d.table("AC_LEDGER")).most_common(20))

print("\nAC_LEDGER samples (customers/suppliers?)")
for r in d.table("AC_LEDGER")[:12]:
    print({k: r.get(k) for k in ["ID","NAME","PRINTNAME","TYPE","LEDGERGROUP_ID","CONTACT_ID","OPENINGBALANCE","AMOUNTCREDITLIMITS","NOOFCREDITDAYS","GSTINSTATUS","DISABLED"]})

print("\nTS_TAXABLE_ENTITY samples")
for r in d.table("TS_TAXABLE_ENTITY")[:5]:
    print(r)

print("\nINV_ITEM sample full")
print(d.table("INV_ITEM")[0])

print("\nTS_TAX_GROUP")
for r in d.table("TS_TAX_GROUP")[:5]: print(r)

print("\nTS_TAX_LINE sample")
for r in d.table("TS_TAX_LINE")[:5]: print(r)

print("\nSale tx candidates: DTYPEs with counts")
c = Counter(r["DTYPE"] for r in d.table("AC_ABS_TRANSACTION"))
print(c)

print("\nVoucher numbers for sale-like rows")
by_id = {r["ID"]: r for r in d.table("AC_ABS_TRANSACTION")}
vch = {r["ID"]: r for r in d.table("AC_ABS_VOUCHER_TX")}
for r in d.table("AC_ABS_TRANSACTION"):
    if "Sale" in str(r["DTYPE"]) and r["ID"] in vch:
        print(r["ID"], r["DTYPE"], vch[r["ID"]].get("VOUCHERNUMBER"), r["TRANSACTIONDATE"], r.get("REFERENCENO"), r.get("DESCRIPTION"))
        if r["ID"] > 70: break

print("\nBA_ATTR_GROUP_LINE sample")
for r in d.table("BA_ATTR_GROUP_LINE")[:10]: print(r)
