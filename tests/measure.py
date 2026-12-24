"""How fast one build is next to another: start-up, page work and memory, in headless browsers that take turns.

    python tests/measure.py OLD\\jbrowser.exe NEW\\jbrowser.exe [rounds]      (about a minute)

Every build gets its own throwaway profile, started once beforehand so its start-up cache is there. The numbers are
medians. Close heavy programs first, and don't measure while something is being built.
"""
from __future__ import annotations

import json
import os
import shutil
import statistics
import subprocess
import sys
import tempfile
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from marionette import Marionette  # noqa: E402
from ui import Browser, _free_port, _Pages  # noqa: E402

PAGES = ["/reef", "/map", "/bread", "/reef"]

# Work for the page's process: script, making and laying out elements, styles, parsing. Milliseconds each.
WORK = """
const time = f => { const t = performance.now(); f(); return performance.now() - t; };
const best = f => Math.min(...Array.from({ length: 5 }, () => time(f)));
const box = document.createElement("div"); box.style.width = "900px"; document.body.append(box);
const words = "coral reef night tide lantern drift shallow current polyp anemone".split(" ");
const row = i => `<div class="r${i % 7}"><b>${words[i % 10]}</b> <span>${words[(i * 7) % 10]} ${i}</span><i>${words[(i * 3) % 10]}</i></div>`;
const html = Array.from({ length: 24000 }, (_, i) => row(i)).join("");
const data = JSON.stringify(Array.from({ length: 160000 }, (_, i) => ({ id: i, name: words[i % 10] + i, tags: [words[i % 7], i % 5] })));
const sheet = document.createElement("style"); document.head.append(sheet);
const result = {
  parse: best(() => { box.innerHTML = html; }),
  layout: best(() => { box.style.width = 500 + Math.random() * 400 + "px"; box.offsetHeight; }),
  style: best(() => { sheet.textContent = `.r3 > span { padding: ${1 + Math.random()}px } div b + span { color: red }`; box.offsetHeight; }),
  dom: best(() => { for (let i = 0; i < 30000; i++) { const el = document.createElement("p"); el.className = "x" + i % 9; el.textContent = words[i % 10]; box.append(el); } box.textContent = ""; box.innerHTML = html; }),
  json: best(() => JSON.stringify(JSON.parse(data))),
  text: best(() => { let n = 0; for (const m of data.matchAll(/"name":"(\\w+?)(\\d+)".*?(\\w)"/g)) n += m[2].length; return n; }),
};
box.remove(); sheet.remove();
return result;
"""


def launch(exe: Path, profile: Path, base: str, measure: bool) -> dict:
    port = _free_port()
    prefs = {**Browser.TEST_PREFS, "marionette.port": port, "ui.systemUsesDarkTheme": 1}
    (profile / "user.js").write_text("".join(f"user_pref({json.dumps(k)}, {json.dumps(v)});\n" for k, v in prefs.items()),
                                     encoding="utf-8")
    env = dict(os.environ, MOZ_HEADLESS="1", MOZ_HEADLESS_WIDTH="1440", MOZ_HEADLESS_HEIGHT="900")
    proc = subprocess.Popen([str(exe), "-headless", "-no-remote", "-profile", str(profile), "-marionette",
                             "-remote-allow-system-access", *(base + p for p in PAGES)], env=env)
    m = Marionette(port=port)
    try:
        m.send("WebDriver:NewSession", {})
        m.send("Marionette:SetContext", {"value": "chrome"})
        m.send("WebDriver:SetTimeouts", {"script": 30000})
        out = m.send("WebDriver:ExecuteAsyncScript", {"args": [], "script": """
          const done = arguments[0];
          (async () => {
            const sleep = ms => new Promise(r => setTimeout(r, ms));
            while (gBrowser.tabs.some(t => t.hasAttribute("busy")) || gBrowser.tabs.length < 4) await sleep(20);
            await sleep(1200);
            const s = Services.startup.getStartupInfo();
            const info = await ChromeUtils.requestProcInfo();
            const memory = [info.memory, ...info.children.map(c => c.memory)];
            done({ window: s.createTopLevelWindow - s.process, paint: s.firstPaint2 - s.process, ready: s.sessionRestored - s.process, processes: memory.length,
                   memory: memory.reduce((a, b) => a + b, 0) / 1048576 });
          })();
        """}).get("value")
        if measure:
            m.send("Marionette:SetContext", {"value": "content"})
            out.update(m.send("WebDriver:ExecuteScript", {"script": WORK, "args": []}).get("value"))
        return out
    finally:
        try:
            m.quit()
        except Exception:
            pass
        try:
            proc.wait(20)
        except subprocess.TimeoutExpired:
            proc.kill()      # started here, by its own handle


def main() -> int:
    exes = [Path(p) for p in sys.argv[1:3]]
    rounds = int(sys.argv[3]) if len(sys.argv) > 3 else 4
    server = ThreadingHTTPServer(("127.0.0.1", 0), _Pages)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"
    profiles = [Path(tempfile.mkdtemp(prefix="jb-measure-")) for _ in exes]
    runs: list[list[dict]] = [[] for _ in exes]
    try:
        for exe, profile in zip(exes, profiles):
            launch(exe, profile, base, False)
        for turn in range(rounds):
            for i in ((0, 1) if turn % 2 == 0 else (1, 0)):
                runs[i].append(launch(exes[i], profiles[i], base, True))
    finally:
        server.shutdown()
        for profile in profiles:
            shutil.rmtree(profile, ignore_errors=True)
    print(f"{'':12}{'old':>9}{'new':>9}   change   (all runs: old | new)")
    for key in runs[0][0]:
        a, b = ([r[key] for r in run] for run in runs)
        old, new = statistics.median(a), statistics.median(b)
        spread = " ".join(f"{v:.4g}" for v in a) + " | " + " ".join(f"{v:.4g}" for v in b)
        print(f"{key:12}{old:9.1f}{new:9.1f}   {(new - old) / old * 100:+5.0f} %   {spread}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
