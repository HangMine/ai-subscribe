import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {runInNewContext} from 'node:vm'
import {serve} from '../cloudflare/worker.mjs'
import worker from '../dist/worker.mjs'

const base='https://transfer.ki-ki.app/codex/'
const paths = ['', 'index.html','SKILL.md','manifest.json','install.ps1','install.sh']
const bins = ['kiki-windows-amd64.exe','kiki-windows-arm64.exe','kiki-darwin-amd64','kiki-darwin-arm64']
const sha = data => createHash('sha256').update(data).digest('hex')
test('exact HTTPS routes only',()=>{
  const cfg=readFileSync('cloudflare/wrangler.toml','utf8')
  assert.deepEqual([...cfg.matchAll(/pattern = "(.+?)"/g)].map(m=>m[1]).sort(),[...paths,...bins.map(b=>'bin/'+b)].map(p=>base+p).sort())
  assert.ok(!cfg.includes('*'))
})
test('packed Worker returns exact files, including LF endings',async()=>{
  for (const path of paths) {
    const req=new Request(base+path)
    const res=await worker.fetch(req)
    assert.equal(res.status,200)
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), readFileSync('codex/'+(path||'index.html')))
    assert.equal(await (await worker.fetch(new Request(req,{method:'HEAD'}))).text(),'')
  }
})
test('no interference with gateway, login, sensitive headers or other origins',async()=>{
  const stub=serve({},req=>req)
  for (const suffix of ['../','../login','../v1/models','../v1/responses','responses','foo','SKILL.md?q=1','__proto__','https://other.example/codex/','bin/not-supported','bin/kiki-darwin-arm64?a=b','bin/kiki-darwin-arm64/']) {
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
   assert.doesNotMatch(html,/github/i)
   assert.equal(els.prompt.textContent,'读取 '+base+'SKILL.md，帮我配置 Codex')
   assert.ok(els.cmd.textContent.includes(base+'install.sh'))
   assert.ok(els.cmd.textContent.includes(hashes['install.sh']))
   els.account.onclick()
   assert.equal(els.prompt.textContent,'读取 '+base+'SKILL.md，使用中转站账号帮我配置 Codex')
   els.os.value='win';els.os.onchange()
   assert.ok(els.cmd.textContent.includes(hashes['install.ps1']) && els.cmd.textContent.includes('-Account'))
   assert.ok(els.cmd.textContent.includes(base+'install.ps1'))
 }
})

test('private asset binding handles all four downloads with the network blocked',async()=>{
  const data = Buffer.from('test-only installer')
  const pins = Object.fromEntries(bins.map(b=>[b,sha(data)]))
  const blocked = () => {throw Error('unexpected network fetch')}
  const app = serve({'manifest.json':JSON.stringify({sha256:pins})},blocked,blocked)
  for (const name of bins) {
    const env = {INSTALLERS:{async fetch(r) {
      assert.equal(r.url,'https://transfer.ki-ki.app/'+name)
      assert.equal([...r.headers].length,0)
      return new Response(data)
    }}}
    for (const method of ['GET','HEAD']) {
      const r = await app.fetch(new Request(base+'bin/'+name,{method,headers:{Cookie:'private',Authorization:'test-only'}}),env)
      assert.equal(r.status,200)
      assert.equal(r.headers.get('location'),null)
      assert.equal(await r.text(),method==='HEAD'?'':data.toString())
    }
  }
})

test('single file edition isolates the server fetch, rejects redirects, HTML and altered assets',async()=>{
  const name=bins[0], data='example binary'
  const files={'manifest.json':JSON.stringify({sha256:{[name]:sha(data)}})}
  const req=new Request(base+'bin/'+name,{headers:{Authorization:'test',Cookie:'private'}})
  const app=serve(files,()=>assert.fail(),async r=>{
    assert.equal(r.url,'https://hangmine.github.io/ai-subscribe/codex/bin/'+name)
    assert.equal(r.redirect,'manual')
    assert.equal([...r.headers].length,0)
    return new Response(data,{headers:{'set-cookie':'do not forward','location':'https://example.com'}})
  })
  const res=await app.fetch(req)
  assert.equal(await res.text(),data)
  assert.equal(res.headers.get('set-cookie'),null)
  assert.equal(res.headers.get('location'),null)
  for (const reply of [new Response('<html>'),new Response('tamper'),Response.redirect('https://example.com'),new Response(null,{status:404})]){
    const rejected=await serve(files,()=>assert.fail(),async()=>reply).fetch(req)
    assert.equal(rejected.status,502)
    assert.equal(rejected.headers.get('location'),null)
  }
})

test('native scripts are pinned and never fetch a KIKI executable or weaken policy',()=>{
  const skill = readFileSync('codex/SKILL.md','utf8')
  const {version,sha256} = JSON.parse(readFileSync('codex/manifest.json','utf8'))
  for (const [name,pin] of [['install.ps1','PS_SHA'],['install.sh','SH_SHA']]) {
    const source = readFileSync('codex/'+name,'utf8')
    assert.ok(skill.includes(pin+'='+sha256[name]))
    assert.ok(source.includes('Release='+version))
    assert.ok(source.includes('https://transfer.ki-ki.app/v1'))
    assert.ok(source.includes('[model_providers.kiki_native.auth]'))
    assert.doesNotMatch(source,/codex\/bin|kiki-(windows|darwin)|Invoke-WebRequest|ExecutionPolicy|Unblock-File|OPENAI_API_KEY|auth\.json/i)
  }
  assert.ok(readFileSync('codex/install.ps1').subarray(0,3).equals(Buffer.from([0xef,0xbb,0xbf])))
})
