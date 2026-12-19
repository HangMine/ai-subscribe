import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {mkdtemp, rm, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

const windows = process.platform === 'win32'
const desktop = process.env.KIKI_DESKTOP_TEST === '1'
const run = promisify(execFile)
test('native configuration, credential retrieval, rollback and conflict protection', {skip: !windows}, async t => {
  const home = await mkdtemp(join(tmpdir(), 'kiki-fixture-'))
  t.after(() => rm(home,{recursive:true,force:true,maxRetries:3}))
  const token = randomBytes(24).toString('hex')
  await writeFile(join(home,'fake-key'),token)
  let authenticated = 0
  const server = createServer((req,res) => {
    req.resume()
    if (req.url !== '/v1/responses' || req.method !== 'POST' || req.headers.authorization !== 'Bearer '+token) {
      return res.writeHead(401).end()
    }
    authenticated++
    res.writeHead(200, {'Content-Type':'text/event-stream'})
    for (const event of [
      {type:'response.created',response:{id:'resp_test',output:[]}},
      {type:'response.output_item.done',output_index:0,item:{id:'msg_1',type:'message',role:'assistant',content:[{type:'output_text',text:'OK',annotations:[]}],status:'completed'}},
      {type:'response.completed',response:{id:'resp_test',status:'completed',output:[]}}
    ]) res.write('data: '+JSON.stringify(event)+'\n\n')
    res.end()
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const env = {...process.env,CODEX_HOME:home,NO_PROXY:'127.0.0.1,localhost'}
  const {stdout,stderr} = await run('powershell.exe',['-NoProfile','-NonInteractive','-File','tests/native.ps1','-Port',String(server.address().port)],{env,timeout:120000,windowsHide:true})
  assert.ok(!stdout.includes(token) && !stderr.includes(token))
  assert.equal(authenticated,desktop ? 2 : 0)
})
