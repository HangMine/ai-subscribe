import {createHash} from 'node:crypto'
import {readFileSync, writeFileSync, mkdirSync, copyFileSync} from 'node:fs'
import {packageStorefront} from './storefront.mjs'

const read = path => readFileSync(path,'utf8')
const manifest = JSON.parse(read('codex/manifest.json'))
const files = {}
const check = (path, expected) => {
  if (createHash('sha256').update(readFileSync(path)).digest('hex')!==expected) throw Error('Stale checksum: '+path)
}
mkdirSync('dist/site/codex/bin',{recursive:true})
for (const name of ['index.html','SKILL.md','install.ps1','install.sh','manifest.json']) {
  const path = 'codex/'+name
  if (name!=='manifest.json') check(path,manifest.sha256[name])
  files[name]=read(path)
  copyFileSync(path,'dist/site/'+path)
}
for(const [name, hash] of Object.entries(manifest.sha256)) {
  if (!/^kiki-(windows|darwin)-(arm64|amd64)(\.exe)?$/.test(name)) continue
  if (!process.argv.includes('--worker-only')) {
    check('dist/'+name,hash)
    copyFileSync('dist/'+name,'dist/site/codex/bin/'+name)
  }
}
const code = read('cloudflare/worker.mjs').replace('export function serve','function serve')
writeFileSync('dist/worker.mjs',code+'\nexport default serve('+JSON.stringify(files)+')\n')
writeFileSync('dist/site/index.html','<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>KIKI</title><meta http-equiv="refresh" content="0;url=./codex/"><a href="./codex/">连接 Codex</a></html>')
packageStorefront()
