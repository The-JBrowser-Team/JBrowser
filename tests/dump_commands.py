"""Write every command of a running JBrowser to site/docs/commands.json, for the documentation (tools/build_site.py).

    python tests/dump_commands.py            (JB_EXE chooses the build; headless, a few seconds)
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from ui import REPO, Browser  # noqa: E402


def main() -> int:
    with Browser(cards=["/reef"]) as b:
        found = b.js("return [...JBCommands._list.values()].map(c => ({ id: c.id, label: c.label, group: c.group, "
                     "keys: JBCommands.keyLabel(c.keys || '') }))")
    path = REPO / "site/docs/commands.json"
    path.write_text(json.dumps(found, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(found)} commands written to {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
