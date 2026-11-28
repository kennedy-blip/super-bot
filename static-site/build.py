#!/usr/bin/env python3
"""Build the SuperBot static site with Python + Jinja2.

Usage:
    python3 static-site/build.py [--out DIR]

The script is self-bootstrapping: if Jinja2 is not importable it creates an
isolated virtual environment in ``static-site/.venv``, installs the pinned
requirements, and re-executes itself with that interpreter.  That keeps the
same single command working on a developer machine and on Render's build
image, where only ``python3`` is guaranteed to exist.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

SITE_ROOT = Path(__file__).resolve().parent
REPO_ROOT = SITE_ROOT.parent
TEMPLATES = SITE_ROOT / "templates"
STATIC = SITE_ROOT / "static"
DATA = SITE_ROOT / "data"
DEFAULT_OUT = SITE_ROOT / "dist"
VENV = SITE_ROOT / ".venv"


VENDOR = SITE_ROOT / ".vendor"


def _pip(target: Path) -> bool:
    """Install requirements into ``target``; True on success."""
    cmd = [sys.executable, "-m", "pip", "install", "--disable-pip-version-check",
           "--quiet", "--target", str(target), "-r", str(SITE_ROOT / "requirements.txt")]
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode == 0:
        return True
    # Some base images ship pip without a working wheel cache/SSL; retry after
    # bootstrapping pip itself.
    subprocess.run([sys.executable, "-m", "ensurepip", "--upgrade"], capture_output=True)
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        print(result.stdout[-2000:], result.stderr[-2000:], file=sys.stderr)
    return result.returncode == 0


def _bootstrap_jinja2() -> None:
    """Make Jinja2 importable without assuming a prepared build image.

    Order of preference: already installed -> previously vendored copy ->
    ``pip install --target`` into the repo (ignored by git) -> throwaway venv.
    ``--target`` is preferred over a venv because it only needs pip, not
    ``ensurepip``/venv support, which some build images omit.
    """
    try:
        import jinja2  # noqa: F401
        return
    except ModuleNotFoundError:
        pass

    if (VENDOR / "jinja2").is_dir():
        sys.path.insert(0, str(VENDOR))
        import jinja2  # noqa: F401
        return

    print("[build] Jinja2 missing - installing into static-site/.vendor", file=sys.stderr)
    if _pip(VENDOR):
        sys.path.insert(0, str(VENDOR))
        import jinja2  # noqa: F401
        return

    venv_python = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not venv_python.exists():
        print("[build] falling back to a build virtualenv", file=sys.stderr)
        subprocess.run([sys.executable, "-m", "venv", str(VENV)], check=True)
    subprocess.run(
        [str(venv_python), "-m", "pip", "install", "--disable-pip-version-check",
         "--quiet", "-r", str(SITE_ROOT / "requirements.txt")],
        check=True,
    )
    os.execv(str(venv_python), [str(venv_python), str(Path(__file__).resolve()), *sys.argv[1:]])


def load_dotenv(path: Path) -> dict:
    """Parse a Vite-style .env file (KEY=VALUE, # comments, optional quotes).

    Only ``VITE_``-prefixed keys are returned, mirroring what Vite exposes to
    the client bundle. This preserves the previous build's behaviour, where a
    committed .env supplied VITE_GEMINI_API_KEY at build time.
    """
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for raw in path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        if not key.startswith("VITE_"):
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        values[key] = value
    return values


def resolve_api_key(process_env: dict, dotenv: dict) -> tuple[str, str]:
    """Return (key, source). Process env wins over .env, like Vite."""
    disabled = str(process_env.get("SUPERBOT_DISABLE_DOTENV", "")).lower() in ("1", "true", "yes")
    from_env = (process_env.get("VITE_GEMINI_API_KEY") or "").strip()
    if from_env:
        return from_env, "env"
    if not disabled:
        from_dotenv = (dotenv.get("VITE_GEMINI_API_KEY") or "").strip()
        if from_dotenv:
            return from_dotenv, "dotenv"
    return "", "none"


def load_site_data() -> dict:
    """Read every JSON document in data/ into one mapping."""
    data = {}
    for path in sorted(DATA.glob("*.json")):
        with path.open(encoding="utf-8") as handle:
            data[path.stem] = json.load(handle)
    return data


def build(output: Path, env_vars: dict | None = None) -> Path:
    return build_with_env(output, env_vars)


def build_with_env(output: Path, env_vars: dict | None = None) -> Path:
    """Render the site. ``env_vars`` overrides the process environment."""
    _bootstrap_jinja2()  # also makes the library API safe on bare interpreters
    from jinja2 import Environment, FileSystemLoader, select_autoescape

    site = load_site_data()
    env = Environment(
        loader=FileSystemLoader(str(TEMPLATES)),
        autoescape=select_autoescape(("html", "xml")),
        trim_blocks=True,
        lstrip_blocks=True,
    )

    if output.exists():
        shutil.rmtree(output)
    output.mkdir(parents=True)

    # A preconfigured key can be injected at build time (Render env var).
    # It is never committed: the value only ever lands in the ignored build
    # output, exactly like the previous Vite build did with VITE_GEMINI_API_KEY.
    if env_vars is None:
        process_env = dict(os.environ)
        dotenv = load_dotenv(REPO_ROOT / ".env")
    else:
        process_env = dict(env_vars)
        dotenv = {}
    preconfigured_key, api_key_source = resolve_api_key(process_env, dotenv)

    page = env.get_template("index.html").render(
        site=site["site"],
        preconfigured_api_key=preconfigured_key,
    )
    (output / "index.html").write_text(page, encoding="utf-8")

    shutil.copytree(STATIC, output / "static", dirs_exist_ok=True)

    config = {
        "geminiApiKey": preconfigured_key,
        "models": site["site"]["models"],
        "storageKeys": site["site"]["storageKeys"],
        "gemini": site["site"]["gemini"],
        "ui": {
            "chat": site["site"]["chat"],
            "settings": site["site"]["settings"],
            "incognito": site["site"]["incognito"],
            "errors": site["site"]["errors"],
            "welcome": site["site"]["welcome"],
        },
        "build": {
            "generator": site["site"]["generator"],
            "python": f"{sys.version_info.major}.{sys.version_info.minor}",
            "jinja2": __import__("jinja2").__version__,
        },
    }
    (output / "static" / "js" / "site-config.js").write_text(
        "/* Generated by static-site/build.py - do not edit. */\n"
        "window.SUPERBOT_CONFIG = "
        + json.dumps(config, indent=2)
        + ";\n",
        encoding="utf-8",
    )

    # Machine-readable deployment marker used by the verification scripts and
    # by live checks against the deployed host.
    (output / "build-info.json").write_text(
        json.dumps(
            {
                "app": site["site"]["name"],
                "generator": site["site"]["generator"],
                "python": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
                "jinja2": __import__("jinja2").__version__,
                "pages": ["index.html"],
                "features": [feature["title"] for feature in site["site"]["features"]],
                "preconfiguredApiKey": bool(preconfigured_key),
                "apiKeySource": api_key_source,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    return output


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help="output directory")
    args = parser.parse_args(argv)

    _bootstrap_jinja2()
    output = build(args.out.resolve())
    files = sorted(p.relative_to(output).as_posix() for p in output.rglob("*") if p.is_file())
    print(f"[build] wrote {len(files)} files to {output}")
    for name in files:
        print(f"[build]   {name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
