"""/api/v1/health reports the deployed commit (env GIT_SHA) as build_sha, so anyone can see
in a browser which version is live (decision D-2026-11-29-1)."""
from __future__ import annotations

import os
import unittest
from unittest import mock

from tests.base import AppTestCase

SHA = "0123456789abcdef0123456789abcdef01234567"


class HealthBuildShaTest(AppTestCase):
    def _health(self, env):
        with mock.patch.dict(os.environ, env, clear=False):
            if "GIT_SHA" not in env:
                os.environ.pop("GIT_SHA", None)
            resp = self.client.get("/api/v1/health")
        self.assertEqual(resp.status_code, 200)
        return resp.get_json()

    def test_reports_git_sha(self):
        self.assertEqual(self._health({"GIT_SHA": SHA})["build_sha"], SHA)

    def test_short_sha_and_case(self):
        self.assertEqual(self._health({"GIT_SHA": " ABCDEF1 "})["build_sha"], "abcdef1")

    def test_default_unknown(self):
        self.assertEqual(self._health({})["build_sha"], "unknown")

    def test_non_sha_values_are_not_echoed(self):
        for bad in ("", "main", "<script>", "1234", "g" * 40, SHA + "0"):
            self.assertEqual(self._health({"GIT_SHA": bad})["build_sha"], "unknown", bad)

    def test_other_fields_unchanged(self):
        body = self._health({"GIT_SHA": SHA})
        self.assertEqual(
            set(body),
            {"status", "database", "database_engine", "schema_version", "environment", "payment", "mock_carrier", "build_sha"},
        )
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["database"], "reachable")


if __name__ == "__main__":
    unittest.main()
