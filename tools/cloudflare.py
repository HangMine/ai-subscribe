"""Create a self-contained Workers project with four verified Static Assets."""
from pathlib import Path
import hashlib
import json
import zipfile

root = Path(__file__).resolve().parents[1]
dist = root / 'dist'
config = (root / 'cloudflare/wrangler.toml').read_text(encoding='utf-8')
config = config.replace('../dist/worker.mjs', 'worker.mjs').replace('../dist/site/codex/bin', 'installers')
manifest = json.loads((root / 'codex/manifest.json').read_text(encoding='utf-8'))
names = ['kiki-' + system + '-' + arch + ('.exe' if system == 'windows' else '')
         for system in ('windows', 'darwin') for arch in ('amd64', 'arm64')]

with zipfile.ZipFile(dist / 'cloudflare.zip', 'w', compression=zipfile.ZIP_DEFLATED) as bundle:
    bundle.writestr('wrangler.toml', config)
    bundle.write(dist / 'worker.mjs', 'worker.mjs')
    for name in names:
        data = (dist / 'site/codex/bin' / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != manifest['sha256'][name]:
            raise ValueError('Unexpected installer: ' + name)
        bundle.writestr('installers/' + name, data)
print('Ready: dist/cloudflare.zip')
