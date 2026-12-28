import { tr } from './language.mjs'
import { browserAgent } from './browser-agent.mjs'

export const pages = typeof __PAGES__ !== 'undefined' && __PAGES__

export async function agentRequest(endpoint, data, signal) {
  if (pages) return browserAgent(endpoint, data, signal)
  const res = await fetch('/api/agent/' + endpoint, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', 'X-Postgres-Lab': '1' },
    body: JSON.stringify(data),
  })
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}))
    throw Object.assign(
      Error(
        payload.error ||
          tr('Check your local service and model settings', '请检查本地服务和模型设置'),
      ),
      { code: payload.code },
    )
  }
  if (endpoint === 'chat') return res
  return res.json()
}
export async function streamReply(id, guide, signal, onText) {
  const { messages, maxTokens } = guide
  const data = { id, messages, maxTokens }
  let partial = '',
    response = '',
    last = 0
  const append = (delta) => {
    response += delta
    if (performance.now() - last > 65) {
      onText(response)
      last = performance.now()
    }
  }
  if (pages) {
    await browserAgent('chat', data, signal, append)
    onText(response)
    return response
  }
  const res = await agentRequest('chat', data, signal)
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      const pieces = (partial + value).split('\n')
      partial = pieces.pop()
      for (const part of pieces) {
        if (!part.trim()) continue
        const item = JSON.parse(part)
        if (item.error) throw Object.assign(Error(item.error), { code: item.code })
        if (item.done) {
          onText(response)
          return response
        }
        if (item.delta) append(item.delta)
      }
    }
    throw Error(tr('The response was interrupted. Try again.', '回复意外中断，请重试。'))
  } finally {
    await reader.cancel().catch(() => {})
  }
}
export const snippet = (s, size = 12000) =>
  s.length <= size
    ? s
    : s.slice(0, Math.floor(size * 0.72)) +
      tr('\n…excerpt…\n', '\n…已截取首尾…\n') +
      s.slice(-Math.floor(size * 0.28))
