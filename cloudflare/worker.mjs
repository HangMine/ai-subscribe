const types = {
  'index.html': 'text/html',
  'SKILL.md': 'text/markdown',
  'install.ps1': 'text/plain',
  'install.sh': 'text/plain',
  'manifest.json': 'application/json'
}

// Only the six exact HTTPS routes in wrangler.toml are bound. Requests to
// other paths must never be sent to a mirror, even on a misconfigured route.
export function serve(files, origin = fetch) {
  return {
    async fetch(request) {
      const url = new URL(request.url)
      let path = url.pathname
      if (path === '/codex/') path += 'index.html'
      const file = path.slice('/codex/'.length)
      if (url.origin !== 'https://transfer.ki-ki.app' || !path.startsWith('/codex/') ||
          url.search || !['GET','HEAD'].includes(request.method) || !Object.hasOwn(types, file)) {
        return origin(request)
      }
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
