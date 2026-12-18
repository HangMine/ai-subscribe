"""Ensure the published standalone Cloudflare project contains exactly the checked assets."""
import json
import tomllib
from pathlib import Path
from zipfile import ZipFile

dist = Path("dist")
manifest = json.loads(Path("codex/manifest.json").read_text(encoding="utf-8"))
bins = [name for name in manifest["sha256"] if name.startswith("kiki-")]
with ZipFile(dist / "cloudflare.zip") as bundle:
    names = ["installers/" + name for name in bins]
    assert sorted(bundle.namelist()) == sorted(["worker.mjs", "wrangler.toml"] + names)
    assert bundle.read("worker.mjs") == (dist / "worker.mjs").read_bytes()
    cfg = tomllib.loads(bundle.read("wrangler.toml").decode())
    expected = tomllib.loads(Path("cloudflare/wrangler.toml").read_text(encoding="utf-8"))
    expected["main"] = "worker.mjs"
    expected["assets"]["directory"] = "installers"
    assert cfg == expected
    for name in bins:
        assert bundle.read("installers/" + name) == (dist / name).read_bytes()
print("Worker, routes and four installers verified")
