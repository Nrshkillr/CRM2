"""Tests for :mod:`innoventry_sync.h2dump` using tiny synthetic H2 dumps."""
from __future__ import annotations

import hashlib
import tempfile
import unittest
from pathlib import Path

from innoventry_sync import h2dump


DUMP_SQL = """CREATE CACHED TABLE PUBLIC.AC_LEDGER(
    ID INTEGER NOT NULL,
    NAME VARCHAR(255),
    DESCRIPTION VARCHAR(255),
    PRIMARY KEY (ID)
);
-- 3 +/- SELECT COUNT(*) FROM PUBLIC.AC_LEDGER;
INSERT INTO PUBLIC.AC_LEDGER(ID, NAME, DESCRIPTION) VALUES
(1, 'Cash', NULL),
(2, 'O''Brien, Traders', 'notes with (parentheses), commas'),
(3, 'Alpha', TIMESTAMP '2022-03-04 05:06:07');
"""


class SplitTopLevelTests(unittest.TestCase):
    def test_delimiters_inside_quotes_and_parentheses_are_ignored(self) -> None:
        text = "1, 'alpha,beta', fn(a,b), 'O''Brien, Jr.', NULL"
        self.assertEqual(
            h2dump.split_top_level(text),
            ["1", "'alpha,beta'", "fn(a,b)", "'O''Brien, Jr.'", "NULL"],
        )

    def test_escaped_quote_does_not_end_string_early(self) -> None:
        self.assertEqual(
            h2dump.split_top_level("'it''s, ok', next"),
            ["'it''s, ok'", "next"],
        )

    def test_empty_fields_and_custom_delimiter(self) -> None:
        self.assertEqual(h2dump.split_top_level("a,,b"), ["a", "", "b"])
        self.assertEqual(
            h2dump.split_top_level("a|'b|c'|d", "|"),
            ["a", "'b|c'", "d"],
        )


class ParseValueTests(unittest.TestCase):
    def test_null_booleans_numbers_strings_hex_and_typed_literals(self) -> None:
        cases = {
            "NULL": None,
            "": None,
            "TRUE": True,
            "FALSE": False,
            "42": 42,
            "-7": -7,
            "3.50": 3.5,
            "1.2e3": 1200.0,
            "'Ada''s ledger'": "Ada's ledger",
            "X'4142'": b"AB",
            "DATE '2022-01-11'": "2022-01-11",
            "TIMESTAMP '2022-01-11 19:17:20.865'": "2022-01-11 19:17:20.865",
        }
        for token, expected in cases.items():
            with self.subTest(token=token):
                self.assertEqual(h2dump.parse_value(token), expected)

    def test_unknown_token_is_preserved_instead_of_dropped(self) -> None:
        self.assertEqual(h2dump.parse_value("CURRENT_USER()"), "CURRENT_USER()")

    def test_parse_row_handles_escaped_quotes_and_commas(self) -> None:
        row = "1, 'O''Brien, Jr.', NULL, 12.5, TIMESTAMP '2022-02-03 04:05:06'"
        self.assertEqual(
            h2dump.parse_row(row),
            [1, "O'Brien, Jr.", None, 12.5, "2022-02-03 04:05:06"],
        )


class LoadDumpTests(unittest.TestCase):
    def test_load_dump_parses_cached_table_count_comment_and_multi_row_insert(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "dump.sql"
            data = DUMP_SQL.encode("utf-8")
            path.write_bytes(data)

            dump = h2dump.load_dump(path)

            self.assertEqual(dump.sha256, hashlib.sha256(data).hexdigest())
            self.assertEqual(dump.size, len(data))
            self.assertEqual(dump.warnings, [])
            self.assertEqual(dump.declared_counts, {"AC_LEDGER": 3})
            self.assertEqual(
                dump.schemas["AC_LEDGER"].column_names,
                ["ID", "NAME", "DESCRIPTION"],
            )
            self.assertEqual(
                dump.column_order["AC_LEDGER"],
                ["ID", "NAME", "DESCRIPTION"],
            )
            self.assertEqual(dump.count("ac_ledger"), 3)
            self.assertEqual(
                dump.table("AC_LEDGER"),
                [
                    {"ID": 1, "NAME": "Cash", "DESCRIPTION": None},
                    {"ID": 2, "NAME": "O'Brien, Traders", "DESCRIPTION": "notes with (parentheses), commas"},
                    {"ID": 3, "NAME": "Alpha", "DESCRIPTION": "2022-03-04 05:06:07"},
                ],
            )
            self.assertEqual(dump.validate(), [])

    def test_load_dump_can_filter_tables_while_parsing(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "dump.sql"
            filtered_sql = DUMP_SQL + """
CREATE CACHED TABLE PUBLIC.OTHER_TABLE(
    ID INTEGER NOT NULL,
    PRIMARY KEY (ID)
);
-- 1 +/- SELECT COUNT(*) FROM PUBLIC.OTHER_TABLE;
INSERT INTO PUBLIC.OTHER_TABLE(ID) VALUES (1);
"""
            path.write_text(filtered_sql, encoding="utf-8")

            dump = h2dump.load_dump(path, tables=["ac_ledger"])

            self.assertEqual(dump.count("AC_LEDGER"), 3)
            self.assertEqual(list(dump.rows), ["AC_LEDGER"])
            # Declared counts for filtered-out tables must not cause false
            # validation mismatches.
            self.assertEqual(dump.declared_counts, {"AC_LEDGER": 3})
            self.assertEqual(dump.validate(), [])


if __name__ == "__main__":
    unittest.main()
