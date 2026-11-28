"""Tests for the SuperBot Python/Jinja2 static build."""

from __future__ import annotations

import json
import os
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

site_build._bootstrap_jinja2()  # CI runners ship a bare Python


class BuildTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = tempfile.TemporaryDirectory()
        cls.out = Path(cls.tmp.name) / "dist"
        site_build.build(cls.out, env_vars={})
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


class ApiKeyResolutionTests(unittest.TestCase):
    def test_process_env_wins(self) -> None:
        key, source = site_build.resolve_api_key(
            {"VITE_GEMINI_API_KEY": "from-env"}, {"VITE_GEMINI_API_KEY": "from-dotenv"}
        )
        self.assertEqual((key, source), ("from-env", "env"))

    def test_dotenv_used_when_env_absent(self) -> None:
        key, source = site_build.resolve_api_key({}, {"VITE_GEMINI_API_KEY": "from-dotenv"})
        self.assertEqual((key, source), ("from-dotenv", "dotenv"))

    def test_dotenv_can_be_disabled(self) -> None:
        key, source = site_build.resolve_api_key(
            {"SUPERBOT_DISABLE_DOTENV": "1"}, {"VITE_GEMINI_API_KEY": "from-dotenv"}
        )
        self.assertEqual((key, source), ("", "none"))

    def test_dotenv_parser_handles_quotes_comments_and_prefixes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            env_file = Path(tmp) / ".env"
            env_file.write_text(
                "# comment\n"
                "VITE_GEMINI_API_KEY=\"quoted-key\"\n"
                "OTHER_SECRET=do-not-expose\n"
                "\n"
                "VITE_NAME='single'\n",
                encoding="utf-8",
            )
            values = site_build.load_dotenv(env_file)
        self.assertEqual(values, {"VITE_GEMINI_API_KEY": "quoted-key", "VITE_NAME": "single"})
        self.assertNotIn("OTHER_SECRET", values)


class CleanBuildTests(unittest.TestCase):
    def test_cli_build_from_scratch(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "site"
            env = dict(os.environ, SUPERBOT_DISABLE_DOTENV="1")
            env.pop("VITE_GEMINI_API_KEY", None)
            result = subprocess.run(
                [sys.executable, str(SITE_ROOT / "build.py"), "--out", str(out)],
                capture_output=True,
                text=True,
                cwd=str(REPO_ROOT),
                env=env,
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
