"""Tests for the SuperBot Python/Jinja2 static build."""

from __future__ import annotations

import json
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SITE_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = SITE_ROOT.parent
sys.path.insert(0, str(SITE_ROOT))

import build as site_build  # noqa: E402


class BuildTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = tempfile.TemporaryDirectory()
        cls.out = Path(cls.tmp.name) / "dist"
        site_build.build(cls.out)
        cls.html = (cls.out / "index.html").read_text(encoding="utf-8")
        cls.data = json.loads((SITE_ROOT / "data" / "site.json").read_text(encoding="utf-8"))

    @classmethod
    def tearDownClass(cls) -> None:
        cls.tmp.cleanup()

    def test_page_title(self) -> None:
        self.assertIn(f"<title>{self.data['title']}</title>", self.html)

    def test_all_features_rendered(self) -> None:
        self.assertEqual(len(self.data["features"]), 6)
        for feature in self.data["features"]:
            self.assertIn(feature["title"], self.html)
            self.assertIn(feature["description"], self.html)

    def test_welcome_copy_is_cleanly_escaped(self) -> None:
        # Locks in the autoescape fix: no embedded markup in plain copy.
        self.assertNotIn("&lt;", self.html)
        self.assertIn(self.data["welcome"]["heading"], self.html)
        self.assertIn(self.data["welcome"]["subheading"], self.html)

    def test_required_assets_exist_and_are_referenced(self) -> None:
        for rel in ("static/css/site.css", "static/js/site-config.js", "static/js/app.js"):
            self.assertTrue((self.out / rel).is_file(), rel)
            self.assertIn(f'./{rel}', self.html)
        self.assertIn('src="./static/js/app.js"', self.html)

    def test_icon_sprite_covers_every_used_symbol(self) -> None:
        used = set(re.findall(r'href="#i-([a-z-]+)"', self.html))
        defined = set(re.findall(r'<symbol id="i-([a-z-]+)"', self.html))
        self.assertTrue(used)
        self.assertEqual(used - defined, set())

    def test_config_carries_behaviour_contract(self) -> None:
        config = (self.out / "static" / "js" / "site-config.js").read_text(encoding="utf-8")
        payload = json.loads(config[config.index("{"): config.rindex("}") + 1])
        self.assertEqual(
            payload["storageKeys"],
            {"settings": "ai-chat-settings", "messages": "ai-chat-messages", "model": "gemini_model"},
        )
        self.assertEqual(payload["models"], ["gemini-1.5-flash-latest", "gemini-1.5-pro-latest"])
        self.assertEqual(payload["build"]["generator"], "python-jinja2")

    def test_api_key_never_baked_in_without_env(self) -> None:
        config = (self.out / "static" / "js" / "site-config.js").read_text(encoding="utf-8")
        self.assertNotIn("AIza", config)
        self.assertNotIn("AIza", self.html)

    def test_build_info_marker(self) -> None:
        info = json.loads((self.out / "build-info.json").read_text(encoding="utf-8"))
        self.assertEqual(info["app"], "SuperBot")
        self.assertEqual(info["generator"], "python-jinja2")

    def test_relative_asset_paths_only(self) -> None:
        self.assertNotRegex(self.html, r'(?:src|href)="/(?:src|assets|static)')
        self.assertNotIn('/src/main.tsx', self.html)

    def test_env_key_injected_when_provided(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "dist"
            env = {"VITE_GEMINI_API_KEY": "test-key-value"}
            site_build.build_with_env(out, env)
            config = (out / "static" / "js" / "site-config.js").read_text(encoding="utf-8")
            self.assertIn('"geminiApiKey": "test-key-value"', config)


class CleanBuildTests(unittest.TestCase):
    def test_cli_build_from_scratch(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "site"
            result = subprocess.run(
                [sys.executable, str(SITE_ROOT / "build.py"), "--out", str(out)],
                capture_output=True,
                text=True,
                cwd=str(REPO_ROOT),
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertTrue((out / "index.html").is_file())
            self.assertTrue((out / "static" / "js" / "app.js").is_file())


class JsSyntaxTests(unittest.TestCase):
    def test_client_script_parses(self) -> None:
        script = SITE_ROOT / "static" / "js" / "app.js"
        result = subprocess.run(["node", "--check", str(script)], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)


if __name__ == "__main__":
    unittest.main()
