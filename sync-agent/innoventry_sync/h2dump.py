"""Parser for the H2 SQL script that Innoventry writes into its backups.

The format was identified by inspecting a real backup produced by Innoventry
3.2.2 (H2 1.4.195):

    CREATE CACHED TABLE PUBLIC.AC_LEDGER(...);
    -- 259 +/- SELECT COUNT(*) FROM PUBLIC.AC_LEDGER;
    INSERT INTO PUBLIC.AC_LEDGER(ID, NAME, ...) VALUES
    (1, '...', ...),
    (...);

The parser is dependency free and never executes SQL. It converts the dump
into typed Python values and validates the row counts that H2 writes into the
dump as comments.
"""
from __future__ import annotations

import datetime as _dt
import hashlib
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable, Iterator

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
DECLARED_COUNT_RE = re.compile(
    r"--\s*(\d+)\s*\+/-\s*SELECT\s+COUNT\(\*\)\s+FROM\s+(?:PUBLIC\.)?\"?([A-Za-z0-9_]+)\"?\s*;",
    re.IGNORECASE,
)
COLUMN_RE = re.compile(r"\"?([A-Za-z0-9_]+)\"?\s+(.*)$", re.DOTALL)

_NUM_RE = re.compile(r"^[+-]?(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?$")
_HEX_RE = re.compile(r"^X'([0-9A-Fa-f]*)'$", re.DOTALL)
_TYPED_LITERAL_RE = re.compile(
    r"^(TIMESTAMP|DATE|TIME|TIMESTAMP WITH TIME ZONE)\s+'(.*)'$",
    re.IGNORECASE | re.DOTALL,
)


class DumpError(Exception):
    pass


@dataclass
class TableSchema:
    name: str
    columns: list[tuple[str, str]] = field(default_factory=list)

    @property
    def column_names(self) -> list[str]:
        return [c[0].upper() for c in self.columns]


@dataclass
class Dump:
    path: Path
    schemas: dict[str, TableSchema] = field(default_factory=dict)
    rows: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    column_order: dict[str, list[str]] = field(default_factory=dict)
    declared_counts: dict[str, int] = field(default_factory=dict)
    sha256: str = ""
    size: int = 0
    warnings: list[str] = field(default_factory=list)

    def table(self, name: str) -> list[dict[str, Any]]:
        return self.rows.get(name.upper(), [])

    def count(self, name: str) -> int:
        return len(self.rows.get(name.upper(), []))

    def validate(self) -> list[str]:
        """Return a list of validation problems (empty means all good)."""
        problems: list[str] = []
        for table, expected in self.declared_counts.items():
            actual = self.count(table)
            if actual != expected:
                problems.append(f"{table}: declared {expected} rows, parsed {actual}")
        if not self.rows:
            problems.append("no INSERT statements found")
        return problems


def split_top_level(text: str, delimiter: str = ",") -> list[str]:
    """Split on a delimiter that is outside quotes and parentheses."""
    out: list[str] = []
    buf: list[str] = []
    depth = 0
    in_str = False
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        if in_str:
            buf.append(ch)
            if ch == "'":
                if i + 1 < n and text[i + 1] == "'":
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


def split_statements(sql: str) -> Iterator[str]:
    """Yield statements split on semicolons outside single-quoted strings."""
    buf: list[str] = []
    in_str = False
    i = 0
    n = len(sql)
    while i < n:
        ch = sql[i]
        if in_str:
            buf.append(ch)
            if ch == "'":
                if i + 1 < n and sql[i + 1] == "'":
                    buf.append(sql[i + 1])
                    i += 1
                else:
                    in_str = False
        else:
            if ch == "'":
                in_str = True
                buf.append(ch)
            elif ch == ";":
                stmt = "".join(buf).strip()
                if stmt:
                    yield stmt
                buf = []
            else:
                buf.append(ch)
        i += 1
    tail = "".join(buf).strip()
    if tail:
        yield tail


def _balanced_body(stmt: str, start: int) -> str:
    depth = 1
    in_str = False
    i = start
    n = len(stmt)
    while i < n:
        ch = stmt[i]
        if in_str:
            if ch == "'":
                if i + 1 < n and stmt[i + 1] == "'":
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
                    return stmt[start:i]
        i += 1
    raise DumpError("unbalanced parentheses in CREATE TABLE")


def _parse_columns(body: str) -> list[tuple[str, str]]:
    columns: list[tuple[str, str]] = []
    for part in split_top_level(body):
        if not part:
            continue
        head = part.split(None, 1)[0].strip('"').upper()
        if head in {"PRIMARY", "CONSTRAINT", "UNIQUE", "FOREIGN", "CHECK", "KEY"}:
            continue
        m = COLUMN_RE.match(part)
        if m:
            columns.append((m.group(1).upper(), re.sub(r"\s+", " ", m.group(2)).strip()))
    return columns


def _parse_rows(values_clause: str) -> list[str]:
    rows: list[str] = []
    i = 0
    n = len(values_clause)
    while i < n:
        while i < n and values_clause[i] in " \t\r\n,":
            i += 1
        if i >= n:
            break
        if values_clause[i] != "(":
            raise DumpError(f"expected '(' at offset {i}: {values_clause[i:i+40]!r}")
        start = i + 1
        depth = 1
        in_str = False
        i += 1
        while i < n:
            ch = values_clause[i]
            if in_str:
                if ch == "'":
                    if i + 1 < n and values_clause[i + 1] == "'":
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
        if depth != 0:
            raise DumpError("unterminated row in INSERT")
        rows.append(values_clause[start:i])
        i += 1
    return rows


def _unquote_sql_string(token: str) -> str:
    return token[1:-1].replace("''", "'")


def parse_value(token: str) -> Any:
    """Convert one SQL literal from an H2 dump into a Python value."""
    t = token.strip()
    if not t:
        return None
    up = t.upper()
    if up == "NULL":
        return None
    if up == "TRUE":
        return True
    if up == "FALSE":
        return False
    if _NUM_RE.match(t):
        if any(c in t for c in ".eE"):
            try:
                return float(t)
            except ValueError:
                return t
        try:
            return int(t)
        except ValueError:
            return t
    m = _HEX_RE.match(t)
    if m:
        return bytes.fromhex(m.group(1))
    typed = _TYPED_LITERAL_RE.match(t)
    if typed:
        kind = typed.group(1).upper()
        raw = typed.group(2)
        if kind == "DATE":
            try:
                return _dt.date.fromisoformat(raw[:10]).isoformat()
            except ValueError:
                return raw
        if kind in {"TIMESTAMP", "TIMESTAMP WITH TIME ZONE"}:
            return raw  # keep H2's textual representation; normalised later
        return raw
    if t.startswith("'") and t.endswith("'"):
        return _unquote_sql_string(t)
    # H2 can emit functions/literals we do not know about; keep the raw token
    # so the row is not silently lost, and let the extractor reject it.
    return t


def parse_row(row_text: str) -> list[Any]:
    return [parse_value(tok) for tok in split_top_level(row_text)]


def load_dump(path: str | Path, *, tables: Iterable[str] | None = None) -> Dump:
    """Parse an H2 SQL dump from disk (read only)."""
    p = Path(path)
    data = p.read_bytes()
    dump = Dump(path=p, sha256=hashlib.sha256(data).hexdigest(), size=len(data))
    text = data.decode("utf-8-sig", "replace")

    wanted = {t.upper() for t in tables} if tables else None
    for m in DECLARED_COUNT_RE.finditer(text):
        name = m.group(2).upper()
        if wanted is not None and name not in wanted:
            continue
        dump.declared_counts[name] = int(m.group(1))

    for stmt in split_statements(text):
        upper = stmt[:32].upper()
        if upper.startswith("CREATE"):
            m = TABLE_RE.match(stmt)
            if not m:
                continue
            name = m.group("table").upper()
            body = _balanced_body(stmt, m.end())
            dump.schemas[name] = TableSchema(name=name, columns=_parse_columns(body))
        elif upper.startswith("INSERT"):
            m = INSERT_RE.match(stmt)
            if not m:
                dump.warnings.append(f"unparsed INSERT: {stmt[:120]!r}")
                continue
            name = m.group("table").upper()
            if wanted is not None and name not in wanted:
                continue
            schema = dump.schemas.get(name)
            cols_inline = m.group("cols")
            if cols_inline:
                columns = [c.strip().strip('"').upper() for c in cols_inline.split(",")]
            elif schema:
                columns = schema.column_names
            else:
                raise DumpError(f"INSERT without column list for unknown table {name}")
            if not schema:
                schema = TableSchema(name=name, columns=[(c, "") for c in columns])
                dump.schemas[name] = schema
            if columns != schema.column_names:
                # H2 always writes an explicit list, but be tolerant.
                dump.warnings.append(f"{name}: INSERT column list differs from CREATE TABLE")
            for row_text in _parse_rows(m.group("vals")):
                values = parse_row(row_text)
                if len(values) != len(columns):
                    raise DumpError(
                        f"{name}: row has {len(values)} values, expected {len(columns)}"
                    )
                dump.rows.setdefault(name, []).append(dict(zip(columns, values)))
            dump.column_order[name] = columns

    return dump


def write_jsonl(dump: Dump, table: str, out_path: str | Path) -> int:
    import json

    rows = dump.table(table)
    with open(out_path, "w", encoding="utf-8") as fh:
        for row in rows:
            fh.write(json.dumps(row, ensure_ascii=False, default=str) + "\n")
    return len(rows)
