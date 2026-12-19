"""Pin native scripts and keep the legacy binary routes intact."""
import argparse
import hashlib
import json
import os
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

root = Path(__file__).resolve().parents[1]
os.chdir(root)
dist = root / "dist"
dist.mkdir(exist_ok=True)
folder = root / "codex"
platforms = ("windows-amd64", "windows-arm64", "darwin-arm64", "darwin-amd64")
parser = argparse.ArgumentParser()
parser.add_argument("version")
parser.add_argument("--only-bin", action="store_true")
parser.add_argument("--reuse", action="store_true")
args = parser.parse_args()
if not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", args.version):
    parser.error("expected vX.Y.Z")

def checksum(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()

def build(platform):
    system, arch = platform.split("-")
    path = dist / ("kiki-" + platform + (".exe" if system == "windows" else ""))
    if not args.reuse:
        subprocess.run(["go", "build", "-trimpath", "-buildvcs=false",
                        "-ldflags=-s -w -buildid=", "-o", str(path), "."],
                       env=dict(os.environ, GOOS=system, GOARCH=arch, CGO_ENABLED="0"), check=True)
    return path.name, checksum(path)

with ThreadPoolExecutor(max_workers=2) as executor:
    files = dict(executor.map(build, platforms))

if args.only_bin:
    raise SystemExit(0)
if args.reuse:
    previous = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))["sha256"]
    if any(previous.get(name) != value for name, value in files.items()):
        raise ValueError("Changed legacy asset in dist/")

def pin(name, replacements):
    path = folder / name
    content = path.read_text(encoding="utf-8")
    for what, value in replacements.items():
        pattern = r"(" + re.escape(what) + r"=)[0-9a-z.]+"
        content, count = re.subn(pattern, lambda m: m[1] + value, content)
        if count != 1:
            raise ValueError(what)
    path.write_text(content, encoding="utf-8", newline="\n")
    files[name] = checksum(path)

for script in ("install.ps1", "install.sh"):
    pin(script, {"Release": args.version})
pin("SKILL.md", {"PS_SHA": files["install.ps1"], "SH_SHA": files["install.sh"]})
pin("index.html", {"PS_SHA": files["install.ps1"], "SH_SHA": files["install.sh"],"Release": args.version})
manifest = {"version": args.version, "sha256": files}
(folder / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n",encoding="utf-8", newline="\n")
print(args.version, "ready")
