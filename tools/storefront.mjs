import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {copyFileSync, mkdirSync, readFileSync, readdirSync} from 'node:fs'
import {dirname} from 'node:path'
import assert from 'node:assert/strict'

// Publish only the design, mock interactions and production sources. Never
// recursively copy work directories, credentials or installed dependencies.
export function packageStorefront() {
  const site = 'dist/site/'
  const base = '36ovai.com/'
  const read = file => readFileSync(file, 'utf8')
  const copy = file => {
    mkdirSync(dirname(site + file), {recursive:true})
    copyFileSync(file, site + file)
  }
  const code = read(base + 'tokyo.js')
  const {sha256, chars} = JSON.parse(read(base + 'size.json'))
  assert.equal(createHash('sha256').update(code).digest('hex'), sha256)
  assert.equal(code.length, chars)
  assert.ok(chars <= 30000 && read(base + 'index.html').includes(sha256))
  const demo = read('design/preview.html')
  assert.ok(demo.includes(code) && demo.includes("connect-src 'none'") && demo.includes('sandbox="allow-scripts"'))
  const gallery = read('design/index.html')
  const images = new Set(gallery.match(/views\/v8[12]-(?:mobile|desktop)-[a-z0-9]+\.png/g))
  assert.equal(images.size, 33)
  for (const name of ['index.html', 'order-flow.html', 'preview.html', ...images]) copy('design/' + name)
  for (const name of ['index.html','page.css','page.js','tokyo.js','size.json']) copy(base + name)
  for (const dir of ['source/', 'source/art/']) {
    for (const f of readdirSync(base + dir, {withFileTypes:true})) {
      if (f.isFile() && /^[a-z][a-z0-9-]*\.(js|cjs|css|json|svg)$/.test(f.name)) copy(base + dir + f.name)
    }
  }
  execFileSync(process.platform === 'win32' ? 'python' : 'python3',
    ['-m','zipfile','-c','kiki-v8.2-source.zip','source'], {cwd:site + base})
}
