'use strict'

const copyButton = document.querySelector('#copy-script')
const message = document.querySelector('#status')
const manual = document.querySelector('#manual')
const checksum = document.querySelector('#checksum').textContent.trim()

function report(text, state) {
  message.dataset.state = state
  message.textContent = text
}

async function prepare() {
  const response = await fetch('tokyo.js', {credentials:'omit', cache:'no-cache'})
  if (!response.ok) throw Error('Missing script')
  const bytes = await response.arrayBuffer()
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const hex = Array.from(digest, b => b.toString(16).padStart(2,'0')).join('')
  if (hex !== checksum) throw Error('Unexpected script')
  const script = new TextDecoder('utf-8', {fatal:true}).decode(bytes)
  report('SHA-256 校验通过', 'ok')
  copyButton.disabled = false
  let timer
  copyButton.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(script)
      manual.hidden = true
      copyButton.querySelector('use').setAttribute('href', '#tick')
      copyButton.querySelector('span').textContent = '已复制'
      report('已复制完整脚本', 'ok')
      clearTimeout(timer)
      timer = setTimeout(() => {
        copyButton.querySelector('use').setAttribute('href', '#copy')
        copyButton.querySelector('span').textContent = '复制脚本'
        report('SHA-256 校验通过', 'ok')
      }, 2600)
    } catch {
      manual.value = script
      manual.hidden = false
      manual.focus()
      manual.select()
      report('请手动复制下方选中的脚本', 'ok')
    }
  })
}

prepare().catch(() => report('校验未完成，请刷新重试', 'error'))
