"""A minimal Marionette client (Firefox's built-in remote-control protocol): enough to run JavaScript in the
browser chrome of a test build started with -marionette. Messages are "<length>:<json>"; commands are
[0, id, name, params] and answers [1, id, error, result]."""
from __future__ import annotations

import json
import socket
import time


class Marionette:
    def __init__(self, host: str = "127.0.0.1", port: int = 2828, timeout: float = 60.0):
        deadline = time.time() + timeout
        while True:
            try:
                self.sock = socket.create_connection((host, port), timeout=5)
                break
            except OSError:
                if time.time() > deadline:
                    raise
                time.sleep(0.5)
        self.sock.settimeout(120)
        self._buf = b""
        self._id = 0
        self.hello = self._read()

    def _read(self):
        while b":" not in self._buf:
            self._buf += self._recv()
        size, rest = self._buf.split(b":", 1)
        n = int(size)
        while len(rest) < n:
            rest += self._recv()
        self._buf = rest[n:]
        return json.loads(rest[:n])

    def _recv(self) -> bytes:
        data = self.sock.recv(65536)
        if not data:
            raise ConnectionError("Marionette closed the connection")
        return data

    def send(self, name: str, params: dict | None = None):
        self._id += 1
        body = json.dumps([0, self._id, name, params or {}]).encode()
        self.sock.sendall(str(len(body)).encode() + b":" + body)
        while True:
            msg = self._read()
            if msg[0] == 1 and msg[1] == self._id:
                if msg[2]:
                    raise RuntimeError(f"{name}: {msg[2]}")
                return msg[3]

    def start(self) -> None:
        self.send("WebDriver:NewSession", {"capabilities": {"alwaysMatch": {"moz:windowless": False}}})
        self.send("Marionette:SetContext", {"value": "chrome"})

    def js(self, script: str, *args):
        """Run ``script`` (a function body; ``arguments`` holds args) in the browser window; return its value."""
        return self.send("WebDriver:ExecuteScript", {"script": script, "args": list(args)}).get("value")

    def js_async(self, script: str, *args, timeout_ms: int = 30000):
        """Like js(), but the script calls ``arguments[arguments.length - 1](result)`` when done."""
        self.send("WebDriver:SetTimeouts", {"script": timeout_ms})
        return self.send("WebDriver:ExecuteAsyncScript", {"script": script, "args": list(args)}).get("value")

    def quit(self) -> None:
        try:
            self.send("Marionette:Quit", {"flags": ["eForceQuit"]})
        except Exception:
            pass
        self.sock.close()
