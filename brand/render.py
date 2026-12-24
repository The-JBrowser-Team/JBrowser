"""Render brand/glass.html (the JBrowser mark in frosted glass) with a headless JBrowser and save the pictures.

    python brand/render.py OUT.png "size=512&spp=200&yaw=-14&pitch=9" [OUT2.png "..."] ...

Nothing shows on the screen. The browser is JBrowser's own build (JB_EXE to use another), with a throwaway profile.
"""
from __future__ import annotations

import base64
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "tests"))
from marionette import Marionette  # noqa: E402

EXE = Path(os.environ.get("JB_EXE", r"C:\mozilla-source\firefox\obj-jbrowser\dist\bin\jbrowser.exe"))
PORT = int(os.environ.get("JB_RENDER_PORT", "2851"))


class Renderer:
    """A headless browser that opens pages and gives back what a canvas holds."""

    def __enter__(self) -> "Renderer":
        self.profile = Path(tempfile.mkdtemp(prefix="jb-render-"))
        prefs = {"marionette.port": PORT, "browser.startup.page": 0, "jbrowser.welcome.done": True,
                 "app.update.disabledForTesting": True, "webgl.force-enabled": True, "dom.max_script_run_time": 0,
                 "layout.css.backdrop-filter.force-enabled": True,
                 "security.fileuri.strict_origin_policy": False, "extensions.installDistroAddons": False,
                 "privacy.resistFingerprinting": False, "browser.contentblocking.category": "standard",
                 "privacy.fingerprintingProtection": False}
        (self.profile / "user.js").write_text("".join(
            f"user_pref({name!r}, {str(value).lower() if isinstance(value, bool) else repr(value)});\n".replace("'", '"')
            for name, value in prefs.items()), encoding="utf-8")
        env = dict(os.environ, MOZ_HEADLESS="1", MOZ_HEADLESS_WIDTH="1600", MOZ_HEADLESS_HEIGHT="1200")
        self.proc = subprocess.Popen([str(EXE), "-headless", "-no-remote", "-profile", str(self.profile),
                                      "-marionette", "-remote-allow-system-access", "about:blank"], env=env)
        self.m = Marionette(port=PORT)
        self.m.send("WebDriver:NewSession", {})
        self.m.send("Marionette:SetContext", {"value": "content"})
        return self

    def open(self, page: Path, query: str = "") -> None:
        self.m.send("WebDriver:Navigate", {"url": page.resolve().as_uri() + (f"?{query}" if query else "")})

    def js(self, script: str, *args):
        return self.m.send("WebDriver:ExecuteScript", {"script": script, "args": list(args)}).get("value")

    def glass(self, out: Path, query: str, limit: float = 240.0) -> None:
        self.open(HERE / "glass.html", query)
        end = time.time() + limit
        while time.time() < end:
            state = self.js("const w = window.wrappedJSObject || window;"
                            "return [w.done || false, w.progress || 0, w.failed || null, w.took || 0]")
            if state[2]:
                raise SystemExit(f"shader: {state[2]}")
            if state[0]:
                break
            time.sleep(0.3)
        else:
            raise SystemExit(f"not finished after {limit:.0f} s (sample {state[1]})")
        data = self.js("return document.getElementById('c').toDataURL('image/png')")
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(base64.b64decode(data.split(",", 1)[1]))
        print(f"{out.name}: {state[1]} samples in {state[3] / 1000:.1f} s")

    def __exit__(self, *_exc) -> None:
        self.m.quit()
        try:
            self.proc.wait(20)
        except subprocess.TimeoutExpired:
            self.proc.kill()
        shutil.rmtree(self.profile, ignore_errors=True)


def main() -> int:
    jobs = sys.argv[1:]
    if not jobs or len(jobs) % 2:
        print(__doc__)
        return 2
    with Renderer() as r:
        for out, query in zip(jobs[::2], jobs[1::2]):
            r.glass(Path(out), query)
    return 0


if __name__ == "__main__":
    sys.exit(main())
