"""JBrowser on Gecko: keep JBrowser's changes to Firefox as new files plus small patches.

    python jb.py track <path>...   save Firefox's original of a file before editing it (path relative to the tree)
    python jb.py patches            write patches/<path>.patch for every tracked file that differs from its original
    python jb.py apply              copy src/ into the tree and apply every patch (on a fresh source archive)
    python jb.py sync               copy src/ into the tree (after editing JBrowser's own files)
    python jb.py untrack <path>...  put Firefox's original of a file back and stop patching it
    python jb.py status             list tracked files and whether they differ

The tree is Mozilla's source archive extracted to C:\\mozilla-source\\firefox; originals are kept in
C:\\mozilla-source\\pristine. New files live in src/ at their path in the tree.
"""
from __future__ import annotations

import difflib
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
# The Firefox tree and the originals; elsewhere (CI) set JB_TREE and JB_PRISTINE.
TREE = Path(os.environ.get("JB_TREE", r"C:\mozilla-source\firefox"))
PRISTINE = Path(os.environ.get("JB_PRISTINE", r"C:\mozilla-source\pristine"))
FIREFOX_VERSION = (HERE / "FIREFOX_VERSION").read_text().strip()   # the ESR release JBrowser is based on
SRC = HERE / "src"
PATCHES = HERE / "patches"


def git() -> str:
    """git on PATH, or GitHub Desktop's (this PC has no other)."""
    found = shutil.which("git")
    if found:
        return found
    desktop = sorted(Path(os.environ.get("LOCALAPPDATA", "")).glob("GitHubDesktop/app-*/resources/app/git/cmd/git.exe"))
    if desktop:
        return str(desktop[-1])
    sys.exit("git not found")


def rel(p: str) -> str:
    return p.replace("\\", "/").strip("/")


def patch_name(path: str) -> str:
    return path.replace("/", "--") + ".patch"


def read_lines(p: Path) -> list[str]:
    return p.read_text(encoding="utf-8").splitlines(keepends=True)


def track(paths: list[str]) -> None:
    for p in map(rel, paths):
        original = PRISTINE / p
        if original.exists():
            print(f"already tracked: {p}")
            continue
        original.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(TREE / p, original)
        print(f"tracked: {p}")


def tracked() -> list[str]:
    return sorted(str(f.relative_to(PRISTINE)).replace("\\", "/") for f in PRISTINE.rglob("*") if f.is_file())


def patches() -> None:
    PATCHES.mkdir(exist_ok=True)
    wanted = set()
    for p in tracked():
        a, b = read_lines(PRISTINE / p), read_lines(TREE / p)
        if a == b:
            continue
        diff = "".join(difflib.unified_diff(a, b, f"a/{p}", f"b/{p}", n=3))
        name = patch_name(p)
        wanted.add(name)
        (PATCHES / name).write_text(diff, encoding="utf-8", newline="\n")
        print(f"{name}: +{sum(1 for l in diff.splitlines() if l.startswith('+') and not l.startswith('+++'))} "
              f"-{sum(1 for l in diff.splitlines() if l.startswith('-') and not l.startswith('---'))}")
    for old in PATCHES.glob("*.patch"):
        if old.name not in wanted:
            old.unlink()
            print(f"removed stale {old.name}")


def check_version() -> None:
    """JBrowser's version stands in three files: its settings, the installer's and the program's details."""
    places = {"browser/app/profile/jbrowser.js": r'"jbrowser\.version", "([\d.]+)"',
              "browser/branding/jbrowser/branding.nsi": r'JBrowserVersion\s+"([\d.]+)"',
              "browser/app/module.ver": r'PRODUCTVERSION_STRING=([\d.]+)'}
    found = {f: re.search(pattern, (SRC / f).read_text(encoding="latin-1")).group(1) for f, pattern in places.items()}
    if len(set(found.values())) > 1:
        sys.exit("JBrowser's version differs between these files in src/:\n" + "\n".join(f"  {v}  {f}" for f, v in found.items()))


def sync() -> None:
    """Copy src/ into the tree (new and changed files only)."""
    check_version()
    copied = 0
    for f in SRC.rglob("*"):
        if f.is_file():
            dest = TREE / f.relative_to(SRC)
            if not dest.exists() or dest.read_bytes() != f.read_bytes():
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(f, dest)      # not copy2: with the old date on it, the build would keep its own copy
                copied += 1
    print(f"copied {copied} file(s) from src/ into {TREE}")


def untrack(paths: list[str]) -> None:
    """Stop changing a Firefox file: put Firefox's original back and forget it."""
    for p in map(rel, paths):
        original = PRISTINE / p
        if original.exists():
            shutil.copyfile(original, TREE / p)
            original.unlink()
            print(f"restored and untracked: {p}")


def apply() -> None:
    sync()
    for patch in sorted(PATCHES.glob("*.patch")):
        path = patch.name[: -len(".patch")].replace("--", "/")
        original = PRISTINE / path
        if not original.exists():
            original.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(TREE / path, original)
        r = subprocess.run([git(), "-c", "core.autocrlf=false", "apply", "-p1", "--whitespace=nowarn",
                            str(patch.resolve())],
                           capture_output=True, text=True, cwd=TREE)
        if r.returncode:
            sys.exit(f"{patch.name} did not apply:\n{r.stderr}")
        print(f"applied {patch.name}")


def status() -> None:
    for p in tracked():
        same = read_lines(PRISTINE / p) == read_lines(TREE / p)
        print(f"{'  ' if same else 'M '}{p}")


if __name__ == "__main__":
    cmd, args = (sys.argv[1], sys.argv[2:]) if len(sys.argv) > 1 else ("status", [])
    {"track": lambda: track(args), "untrack": lambda: untrack(args), "patches": patches, "apply": apply,
     "sync": sync, "status": status}[cmd]()
