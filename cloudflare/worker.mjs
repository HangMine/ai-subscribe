const types = {
  'index.html': 'text/html',
  'SKILL.md': 'text/markdown',
  'install.ps1': 'text/plain',
  'install.sh': 'text/plain',
  'manifest.json': 'application/json'
}

const installers = new Set([
  'bin/kiki-windows-amd64.exe', 'bin/kiki-windows-arm64.exe',
  'bin/kiki-darwin-amd64', 'bin/kiki-darwin-arm64'
])

// Never proxy the incoming request: in particular no gateway cookies, query
// parameters, credentials, redirects or upstream headers cross this boundary.
async function binary(path, expected, env, upstream, head) {
  const name = path.slice(4)
  const missing = () => new Response(head ? null : 'Installer unavailable', {
    status: 502, headers: { 'Cache-Control':'no-store', 'Content-Type':'text/plain' }
  })
  try {
    // The full deployment carries the binaries as Workers Static Assets.
    // The single-file edition for the dashboard fetches them at the edge.
    const request = new Request(env?.INSTALLERS
      ? 'https://transfer.ki-ki.app/' + name
      : 'https://hangmine.github.io/ai-subscribe/codex/' + path,
      {redirect:'manual'})
    const res = env?.INSTALLERS ? await env.INSTALLERS.fetch(request) : await upstream(request)
    if (res.status !== 200 || res.redirected || Number(res.headers.get('Content-Length')) > 12*1024*1024) return missing()
    const data = await res.arrayBuffer()
    const hash = await crypto.subtle.digest('SHA-256', data)
    const hex = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('')
    if (hex !== expected) return missing()
    return new Response(head ? null : data, {headers:{
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(data.byteLength),
      'Content-Disposition': 'attachment; filename="' + name + '"',
      'Cache-Control': 'public, max-age=0, must-revalidate, no-transform',
      'X-Content-Type-Options': 'nosniff'
    }})
  } catch { return missing() }
}

export function serve(files, origin = fetch, upstream = fetch) {
  const pins = JSON.parse(files['manifest.json'] || '{}').sha256
  return {
    async fetch(request, env) {
      const url = new URL(request.url)
      let path = url.pathname
      if (path === '/codex/') path += 'index.html'
      const file = path.slice('/codex/'.length)
      if (url.origin !== 'https://transfer.ki-ki.app' || !path.startsWith('/codex/') ||
          url.search || !['GET','HEAD'].includes(request.method)) {
        return origin(request)
      }
      if (installers.has(file)) {
        return binary(file, pins?.[file.slice(4)], env, upstream, request.method === 'HEAD')
      }
      if (!Object.hasOwn(types, file)) return origin(request)
      return new Response(request.method==='HEAD' ? null : files[file], {
        headers: {
          'Content-Type': types[file] + '; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
        }
      })
    }
  }
}
