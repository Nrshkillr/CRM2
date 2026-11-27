"""Read-only analyzer for H2 SQL dumps produced by Innoventry.

Handles CREATE CACHED/MEMORY TABLE and multi-row INSERT statements with
explicit column lists. Never writes to the source backup.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import zipfile
from collections import Counter, defaultdict
from dataclasses import dataclass, field

TABLE_RE = re.compile(
    r"^CREATE\s+(?:CACHED|MEMORY|TEMP(?:ORARY)?)\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"
    r"(?:\"?(?P<schema>[A-Za-z0-9_]+)\"?\.)?\"?(?P<table>[A-Za-z0-9_]+)\"?\s*\(",
    re.IGNORECASE,
)
INSERT_RE = re.compile(
    r"^INSERT\s+INTO\s+(?:\"?(?P<schema>[A-Za-z0-9_]+)\"?\.)?\"?(?P<table>[A-Za-z0-9_]+)\"?\s*"
    r"(?:\((?P<cols>[^)]*)\))?\s*VALUES\s*(?P<vals>.*)$",
    re.IGNORECASE | re.DOTALL,
)


@dataclass
class Table:
    name: str
    columns: list[tuple[str, str]] = field(default_factory=list)
    inserts: list[list[str]] = field(default_factory=list)
    row_count: int = 0


def split_top_level(text: str, delimiter: str = ",") -> list[str]:
    out: list[str] = []
    buf: list[str] = []
    depth = 0
    in_str = False
    i = 0
    while i < len(text):
        ch = text[i]
        if in_str:
            buf.append(ch)
            if ch == "'":
                if i + 1 < len(text) and text[i + 1] == "'":
                    buf.append(text[i + 1])
                    i += 1
                else:
                    in_str = False
        else:
            if ch == "'":
                in_str = True
                buf.append(ch)
            elif ch == "(":
                depth += 1
                buf.append(ch)
            elif ch == ")":
                depth -= 1
                buf.append(ch)
            elif ch == delimiter and depth == 0:
                out.append("".join(buf).strip())
                buf = []
            else:
                buf.append(ch)
        i += 1
    tail = "".join(buf).strip()
    if tail:
        out.append(tail)
    return out


def split_statements(sql: str) -> list[str]:
    return split_top_level(sql, delimiter=";")


def parse_columns(body: str) -> list[tuple[str, str]]:
    cols: list[tuple[str, str]] = []
    for part in split_top_level(body):
        if not part:
            continue
        first = part.split(None, 1)[0].strip('"').upper()
        if first in {"PRIMARY", "CONSTRAINT", "UNIQUE", "FOREIGN", "CHECK", "KEY"}:
            continue
        m = re.match(r"\"?([A-Za-z0-9_]+)\"?\s+(.*)$", part, re.DOTALL)
        if not m:
            continue
        cols.append((m.group(1), re.sub(r"\s+", " ", m.group(2)).strip()[:180]))
    return cols


def balanced_body(stmt: str, start: int) -> tuple[str, int]:
    depth = 1
    in_str = False
    i = start
    while i < len(stmt):
        ch = stmt[i]
        if in_str:
            if ch == "'":
                if i + 1 < len(stmt) and stmt[i + 1] == "'":
                    i += 1
                else:
                    in_str = False
        else:
            if ch == "'":
                in_str = True
            elif ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
                if depth == 0:
                    return stmt[start:i], i
        i += 1
    raise ValueError("unbalanced parentheses")


def parse_rows(vals: str) -> list[str]:
    """Return raw tuple strings from a VALUES clause."""
    rows: list[str] = []
    i = 0
    n = len(vals)
    while i < n:
        while i < n and vals[i] in " \t\r\n,":
            i += 1
        if i >= n:
            break
        if vals[i] != "(":
            break
        start = i + 1
        depth = 1
        in_str = False
        i += 1
        while i < n:
            ch = vals[i]
            if in_str:
                if ch == "'":
                    if i + 1 < n and vals[i + 1] == "'":
                        i += 1
                    else:
                        in_str = False
            else:
                if ch == "'":
                    in_str = True
                elif ch == "(":
                    depth += 1
                elif ch == ")":
                    depth -= 1
                    if depth == 0:
                        break
            i += 1
        rows.append(vals[start:i])
        i += 1
    return rows


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("zip_path")
    ap.add_argument("--entry", default=None)
    ap.add_argument("--json-out", default=None)
    ap.add_argument("--samples", type=int, default=2)
    ap.add_argument("--tables", default=None, help="comma separated")
    args = ap.parse_args()

    with zipfile.ZipFile(args.zip_path) as z:
        entries = [i for i in z.infolist() if not i.is_dir()]
        for e in entries:
            print(f"ENTRY {e.filename} size={e.file_size} compressed={e.compress_size} crc={e.CRC:08x}")
        entry = args.entry or entries[0].filename
        raw = z.read(entry)
    text = raw.decode("utf-8-sig", "replace")
    print(f"chars={len(text)} lines={len(text.splitlines())}")

    tables: dict[str, Table] = {}
    stmts = split_statements(text)
    for stmt in stmts:
        s = stmt.strip()
        if not s:
            continue
        if s.upper().startswith("CREATE"):
            m = TABLE_RE.match(s)
            if not m:
                continue
            name = m.group("table").upper()
            body, _ = balanced_body(s, m.end())
            tables[name] = Table(name=name, columns=parse_columns(body))
        elif s.upper().startswith("INSERT"):
            m = INSERT_RE.match(s)
            if not m:
                continue
            name = m.group("table").upper()
            cols = [c.strip().strip('"').upper() for c in (m.group("cols") or "").split(",") if c.strip()]
            rows = parse_rows(m.group("vals"))
            t = tables.setdefault(name, Table(name=name))
            if cols and not t.columns:
                t.columns = [(c, "") for c in cols]
            for row in rows:
                t.inserts.append(row)
            t.row_count += len(rows)

    print(f"tables={len(tables)} inserts={sum(t.row_count for t in tables.values())}")

    wanted = {x.strip().upper() for x in args.tables.split(",")} if args.tables else set(tables)
    for name in sorted(tables):
        t = tables[name]
        if name not in wanted:
            continue
        print(f"\n=== {name} rows={t.row_count} cols={len(t.columns)}")
        print("    " + ", ".join(f"{c}" for c, _ in t.columns))
        for row in t.inserts[: args.samples]:
            print("    ROW " + row[:1200].replace("\n", " "))

    if args.json_out:
        out = {}
        for name, t in tables.items():
            out[name] = {
                "columns": [{"name": c, "type": ty} for c, ty in t.columns],
                "row_count": t.row_count,
                "samples": t.inserts[: args.samples],
            }
        with open(args.json_out, "w", encoding="utf-8") as fh:
            json.dump(out, fh, indent=1)
        print(f"\nwrote {args.json_out}")

    print("\nTOP TABLES BY ROWS")
    for t in sorted(tables.values(), key=lambda x: x.row_count, reverse=True)[:40]:
        print(f"  {t.name}: {t.row_count}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
