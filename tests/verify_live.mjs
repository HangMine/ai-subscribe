// Exercise the public host without credentials or redirects. A gateway HTML
// fallback can return HTTP 200, so verify the actual bytes on every path.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'

const base = 'https://transfer.ki-ki.app/codex/'
const manifest = readFileSync('codex/manifest.json')
const {version, sha256} = JSON.parse(manifest)
const hash = data => createHash('sha256').update(data).digest('hex')
const types = {
  'index.html': 'text/html',
  'SKILL.md': 'text/markdown',
  'install.ps1': 'text/plain',
  'install.sh': 'text/plain',
  'manifest.json': 'application/json',
}
const urls = ['', ...Object.keys(types), ...Object.keys(sha256)
  .filter(name => name.startsWith('kiki-')).map(name => 'bin/' + name)]
assert.equal(urls.length, 10)

async function verify(path) {
  const file = path.split('/').pop() || 'index.html'
  const expected = file === 'manifest.json' ? hash(manifest) : sha256[file]
  const res = await fetch(base + path, {redirect: 'error', signal: AbortSignal.timeout(45000)})
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type')?.split(';')[0], types[file] ?? 'application/octet-stream')
  assert.equal(hash(new Uint8Array(await res.arrayBuffer())), expected)
  console.log('OK', base + path)
}

// Allow edge propagation without downloading files that already passed again.
await Promise.all(urls.map(async path => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await verify(path)
    } catch (err) {
      if (attempt === 5) throw new Error('Verification failed for ' + base + path, {cause: err})
      console.warn('Retrying', base + path, err.message)
      await wait(5000 * attempt)
    }
  }
}))
console.log(version, 'verified on all 10 Cloudflare routes')
