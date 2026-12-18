import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {serve} from '../cloudflare/worker.mjs'
import worker from '../dist/worker.mjs'

const base='https://transfer.ki-ki.app/codex/'
const paths = ['', 'index.html','SKILL.md','manifest.json','install.ps1','install.sh']
test('exact HTTPS routes only',()=>{
  const cfg=readFileSync('cloudflare/wrangler.toml','utf8')
  assert.deepEqual([...cfg.matchAll(/pattern = "(.+?)"/g)].map(m=>m[1]).sort(),paths.map(p=>base+p).sort())
  assert.ok(!cfg.includes('*'))
})
test('packed Worker returns exact files, including LF endings',async()=>{
  for (const path of paths) {
    const req=new Request(base+path)
    const res=await worker.fetch(req)
    assert.equal(res.status,200)
    assert.equal(await res.text(), readFileSync('codex/'+(path||'index.html'),'utf8'))
    assert.equal(await (await worker.fetch(new Request(req,{method:'HEAD'}))).text(),'')
  }
})
test('no interference with gateway, login, sensitive headers or other origins',async()=>{
  const stub=serve({},req=>req)
  for (const suffix of ['../','../login','../v1/models','../v1/responses','responses','foo','SKILL.md?q=1','__proto__','https://other.example/codex/']) {
    const r=new Request(new URL(suffix,base),{headers:{'Authorization':'test-only'}})
    assert.equal(await stub.fetch(r),r)
  }
  const post=new Request(base+'SKILL.md',{method:'POST'})
  assert.equal(await stub.fetch(post),post)
})
test('both prompt modes and both installers use the intended origin and hash',()=>{
 const html=readFileSync('codex/index.html','utf8')
 const hashes=JSON.parse(readFileSync('codex/manifest.json','utf8')).sha256
 for(const host of ['transfer.ki-ki.app','hangmine.github.io']){
   const els={}
   runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],{
     location:{hostname:host},navigator:{platform:'Mac'},
     document:{getElementById(id){return els[id]??={setAttribute(){}}},querySelectorAll(){return []}}
   })
   const root=host==='transfer.ki-ki.app'?base:'https://raw.githubusercontent.com/HangMine/ai-subscribe/main/codex/'
   assert.equal(els.prompt.textContent,'读取 '+root+'SKILL.md，帮我配置 Codex')
   assert.ok(els.cmd.textContent.includes(hashes['install.sh']))
   els.account.onclick()
   assert.ok(els.prompt.textContent.includes('使用中转站账号'))
   els.os.value='win';els.os.onchange()
   assert.ok(els.cmd.textContent.includes(hashes['install.ps1']) && els.cmd.textContent.includes('-Account'))
 }
})
