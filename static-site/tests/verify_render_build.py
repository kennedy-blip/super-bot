#!/usr/bin/env python3
"""Verify the production build exactly as Render runs it.

Steps:
  1. copy the working tree (minus ignored/generated dirs) to a temp directory
  2. run the production build command there: `npm install && npm run build`
  3. serve the produced dist/ over HTTP on a random port
  4. assert the served page, stylesheet, scripts and build marker are correct
  5. assert no API key leaked into the published files

Usage: python3 static-site/tests/verify_render_build.py [--command "npm ci && npm run build"]
"""

from __future__ import annotations

import argparse
import contextlib
import functools
import http.server
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SKIP = {"node_modules", ".git", "dist", ".venv", "__pycache__", ".arena", "static-site/dist"}


def copy_tree(source: Path, target: Path) -> None:
    target.mkdir(parents=True, exist_ok=True)
    for item in source.iterdir():
        relative = item.relative_to(source).as_posix()
        if relative in SKIP:
            continue
        destination = target / item.name
        if item.is_dir():
            copy_tree(item, destination)
        else:
            shutil.copy2(item, destination)


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def fetch(url: str) -> tuple[int, bytes]:
    request = urllib.request.Request(url, headers={"User-Agent": "superbot-verify/1.0"})
    with urllib.request.urlopen(request, timeout=10) as response:
        return response.status, response.read()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--command",
        default="npm install && npm run build",
        help="production build command (default mirrors Render: npm install && npm run build)",
    )
    parser.add_argument("--keep", action="store_true", help="keep the temp checkout for inspection")
    args = parser.parse_args()

    checkout = Path(tempfile.mkdtemp(prefix="superbot-build-"))
    print(f"[verify] clean checkout: {checkout}")
    copy_tree(REPO_ROOT, checkout)
    print(f"[verify] tracked tree copied ({sum(1 for _ in checkout.rglob('*'))} entries)")

    env = dict(os.environ)
    env.pop("VITE_GEMINI_API_KEY", None)  # simulate a build without the Render env var
    env["SUPERBOT_DISABLE_DOTENV"] = "1"  # never certify an artifact that carries the secret
    result = subprocess.run(args.command, shell=True, cwd=checkout, env=env, capture_output=True, text=True)
    print(result.stdout[-4000:])
    if result.returncode != 0:
        print(result.stderr[-4000:], file=sys.stderr)
        print(f"[verify] FAIL build command exited {result.returncode}", file=sys.stderr)
        return 1
    print(f"[verify] PASS build command succeeded: {args.command}")

    publish = checkout / "dist"
    if not publish.is_dir():
        print("[verify] FAIL no dist/ published", file=sys.stderr)
        return 1

    files = sorted(p.relative_to(publish).as_posix() for p in publish.rglob("*") if p.is_file())
    print(f"[verify] published {len(files)} files: {files}")

    required = {"index.html", "static/css/site.css", "static/js/app.js", "static/js/site-config.js", "build-info.json"}
    missing = required - set(files)
    if missing:
        print(f"[verify] FAIL missing published files: {sorted(missing)}", file=sys.stderr)
        return 1
    print("[verify] PASS required files present")

    # The old React bundle must not be shipped.
    stale = [name for name in files if name.endswith((".tsx", ".ts")) or "react" in name.lower()]
    if stale:
        print(f"[verify] FAIL stale app files published: {stale}", file=sys.stderr)
        return 1

    key_markers = ("AIza",)
    for name in files:
        body = (publish / name).read_bytes()
        for marker in key_markers:
            if marker.encode() in body:
                print(f"[verify] FAIL potential API key in published {name}", file=sys.stderr)
                return 1
    print("[verify] PASS no API key baked into published output")

    port = free_port()
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(publish))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = f"http://127.0.0.1:{port}"
    try:
        status, html = fetch(base + "/")
        text = html.decode()
        assert status == 200, status
        assert "AI Chat Assistant - Gemini Powered" in text, "title"
        assert 'id="message-input"' in text, "composer"
        assert text.count("feature-card") >= 6, "feature cards"
        print("[verify] PASS GET / serves the replacement UI")

        for asset in ("static/css/site.css", "static/js/app.js", "static/js/site-config.js", "build-info.json"):
            status, body = fetch(f"{base}/{asset}")
            assert status == 200 and body, asset
            print(f"[verify] PASS GET /{asset} ({len(body)} bytes)")

        status, body = fetch(base + "/build-info.json")
        info = json.loads(body)
        assert info["generator"] == "python-jinja2", info
        assert info["preconfiguredApiKey"] is False, "key must not be in a public artifact"
        print(f"[verify] PASS build marker generator={info['generator']} python={info['python']}")
    finally:
        server.shutdown()
        server.server_close()

    if args.keep:
        print(f"[verify] kept clean checkout at {checkout}")
    else:
        shutil.rmtree(checkout, ignore_errors=True)
    print("[verify] ALL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
