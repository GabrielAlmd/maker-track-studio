"""Exercise a released v1.0.1 installation and a candidate using disposable data."""
import argparse
from contextlib import closing, contextmanager
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import time
from urllib.request import Request, urlopen
from urllib.error import URLError

BASE = "http://127.0.0.1:8080"
FIXTURE = Path(__file__).resolve().parents[2] / "api/handlers/testdata/arc11-v1.0.1.sql"
OLD_INSTALLER = "a4408acadfa84e8d67806f24bc5114aac8c6494b7ad6b64d573295e1f36ebcd0"
MODEL = "/models/baf018b1-41d9-4cfe-b7c0-000000000003"
ORDER = "/sales-orders/baf018b1-41d9-4cfe-b7c0-000000000005"


@contextmanager
def qualification_workspace():
    workspace = tempfile.TemporaryDirectory(prefix="mts-upgrade-")
    try:
        yield Path(workspace.name)
    finally:
        # WebView2 child processes may still be closing the profile after the
        # desktop process exits. Give them a bounded window to release it.
        deadline = time.monotonic() + 15
        while True:
            try:
                workspace.cleanup()
                break
            except OSError as error:
                if getattr(error, "winerror", None) not in (5, 32, 145) or time.monotonic() >= deadline:
                    raise
                time.sleep(0.25)


def get(path):
    with urlopen(BASE + path, timeout=4) as response:
        return response.read()


def session(binary, env, action):
    process = subprocess.Popen([binary], env=env, stdout=subprocess.DEVNULL)
    try:
        for _ in range(120):
            if process.poll() is not None:
                raise RuntimeError("desktop process exited before readiness")
            try:
                get("/app-config")
                break
            except (OSError, URLError):
                time.sleep(0.25)
        else:
            raise TimeoutError("desktop API did not become ready")
        action()
    finally:
        if process.poll() is None:
            process.terminate()
        process.wait(timeout=20)


def restore(archive):
    boundary = b"mts-qualification-boundary"
    data = b"--" + boundary + b'\r\nContent-Disposition: form-data; name="file"; filename="recovery.zip"\r\nContent-Type: application/zip\r\n\r\n' + archive + b"\r\n--" + boundary + b"--\r\n"
    request = Request(BASE + "/desktop-data/import", data=data, headers={
        "Content-Type": "multipart/form-data; boundary=" + boundary.decode()
    })
    with urlopen(request, timeout=30) as response:
        assert response.status == 200


def qualify(old, candidate, installed, expected):
    try:
        get("/app-config")
    except URLError:
        pass
    else:
        raise RuntimeError("port 8080 already in use")
    with qualification_workspace() as root:
        db_path = root / "synthetic.db"
        with closing(sqlite3.connect(db_path)) as db, db:
            db.executescript(FIXTURE.read_text())
        env = dict(os.environ, SQLITE_PATH=str(db_path), XDG_CONFIG_HOME=str(root / "config"),
                   XDG_STATE_HOME=str(root / "state"), APPDATA=str(root / "config"),
                   LOCALAPPDATA=str(root / "local"))
        config = root / "config/3d-printing-cost-tracker"
        updates = config / "updates"
        updates.mkdir(mode=0o700, parents=True)
        pref = updates / "settings.json"
        pref.write_text('{"Preferences":{"channel":"stable","mode":"manual","frequency":"weekly"}}')
        def install(pkg, directory, language):
            subprocess.run([pkg, "/S", "/LOCALE=" + language, "/D=" + str(directory)],
                           env=env, check=True, timeout=180)
            return directory / "Maker Track Studio.exe"
        if installed:
            if hashlib.sha256(old.read_bytes()).hexdigest() != OLD_INSTALLER:
                raise ValueError("unexpected baseline installer")
            previous = install(old, root / "installed", "pt-PT")
        else:
            previous = old
        def version(binary):
            return json.loads(subprocess.check_output([binary, "--version"], env=env))["version"]
        assert version(previous) == "1.0.1"
        subprocess.run([previous, "--set-locale-if-unset", "pt-PT"], env=env, check=True)
        baseline = {}
        def capture():
            baseline["model"] = json.loads(get(MODEL))
            baseline["zip"] = get("/desktop-data/export")
        session(previous, env, capture)
        current = install(candidate, root / "installed", "en") if installed else candidate
        assert version(current) == expected
        if installed:
            assert (current.parent / ".maker-track-nsis").read_text() == "nsis"
        def verify():
            model = json.loads(get(MODEL))
            for key in ["name", "id", "material_weight", "print_time"]:
                assert model[key] == baseline["model"][key], key
            order = json.loads(get(ORDER))
            assert order["items"][0]["unit_price_cents"] == 250
            assert order["profitability"]["net_profit_cents"] == 690
            assert json.loads(get("/health/ready"))["status"] == "ready"
        session(current, env, verify)
        session(current, env, verify)
        assert (config / "locale").read_text().strip() == "pt-PT"
        assert json.loads(pref.read_text())["Preferences"]["mode"] == "manual"
        before = hashlib.sha256(db_path.read_bytes()).digest()
        # Restore with the original executable in an independent workspace.
        recovery = install(old, root / "recovery-app", "pt-PT") if installed else previous
        def recover():
            restore(baseline["zip"])
            assert json.loads(get(MODEL)) == baseline["model"]
        session(recovery, dict(env, SQLITE_PATH=str(root / "recovered.db")), recover)
        assert before == hashlib.sha256(db_path.read_bytes()).digest()
    print("PASS packaged v1.0.1 upgrade, second startup, locale, historical terms and isolated recovery")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path, required=True)
    parser.add_argument("--candidate", type=Path, required=True)
    parser.add_argument("--installer", action="store_true")
    parser.add_argument("--version", required=True)
    args = parser.parse_args()
    qualify(args.baseline.resolve(), args.candidate.resolve(), args.installer, args.version)
