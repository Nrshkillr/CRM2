"""Tests for loopback connector configuration parsing."""
from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from innoventry_sync.config import load_config

CONFIG = """
[agent]
company = "Test Company"
mirror_root = "tmp/mirror"
work_root = "tmp/work"
db_path = "tmp/agent.db"
log_path = "tmp/logs/sync.log"
organization_id = "org-from-file"
poll_seconds = 12

[server]
host = "127.0.0.1"
port = 8787
token = "file-token"
token_file = "tmp/agent.token"

[supabase]
enabled = false
org_id = "org-from-supabase"
"""

ENV = {
    "INNOVENTRY_BACKUP_ROOT": "",
    "INNOVENTRY_COMPANY": "",
    "CRM_MIRROR_ROOT": "",
    "CRM_WORK_ROOT": "",
    "CRM_DB_PATH": "",
    "CRM_LOG_PATH": "",
    "CRM_AGENT_HOST": "",
    "CRM_AGENT_PORT": "",
    "CRM_AGENT_TOKEN": "",
    "CRM_AGENT_TOKEN_FILE": "",
    "CRM_ORG_ID": "",
    "SUPABASE_URL": "",
    "SUPABASE_SERVICE_ROLE_KEY": "",
    "SUPABASE_ENABLED": "",
    "SUPABASE_BATCH_SIZE": "",
}


class ConfigTests(unittest.TestCase):
    def test_server_settings_and_organization_id_are_loaded(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "agent.toml"
            path.write_text(CONFIG, encoding="utf-8")
            with patch.dict(os.environ, ENV, clear=False):
                config = load_config(path)

        self.assertTrue(config.server.is_loopback)
        self.assertEqual(config.server.host, "127.0.0.1")
        self.assertEqual(config.server.port, 8787)
        self.assertEqual(config.server.token, "file-token")
        self.assertTrue(Path(config.server.token_file).is_absolute())
        self.assertEqual(config.organization_id, "org-from-file")
        self.assertEqual(config.poll_seconds, 12)
        self.assertFalse(config.supabase.enabled)

    def test_environment_overrides_server_settings(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "agent.toml"
            path.write_text(CONFIG, encoding="utf-8")
            overrides = {
                **ENV,
                "CRM_AGENT_HOST": "127.0.0.1",
                "CRM_AGENT_PORT": "9001",
                "CRM_AGENT_TOKEN": "env-token",
            }
            with patch.dict(os.environ, overrides, clear=False):
                config = load_config(path)

        self.assertEqual(config.server.port, 9001)
        self.assertEqual(config.server.token, "env-token")
        self.assertTrue(config.server.is_loopback)


if __name__ == "__main__":
    unittest.main()
