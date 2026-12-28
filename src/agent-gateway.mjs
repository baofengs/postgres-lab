import { once } from 'node:events'
import { createProfiles, GatewayError } from './agent-profiles.mjs'
import { contactProvider } from './agent-provider.mjs'

export function createAgent(options = {}) {
  const store = createProfiles(options)
  let active = 0
  return async function handleAgent(path, data, res, answer) {
    const op = path.slice('/api/agent/'.length)
    const cancel = new AbortController()
    let timer,
      timeout = false
    const closed = () => cancel.abort()
    res.once('close', closed)
    try {
      if (!data || typeof data !== 'object' || Array.isArray(data))
        throw new GatewayError('请求内容格式不正确。')
      if (op === 'profiles') return answer(res, 200, { profiles: store.list() })
      if (op === 'save' || op === 'delete') return answer(res, 200, store.edit(op, data))
      if (!['chat', 'test', 'models'].includes(op))
        throw new GatewayError('没有此接口。', 'not_found', 404)
      if (active >= 4) throw new GatewayError('当前请求较多，请稍后再试。', 'busy', 429)
      const chat = op === 'chat'
      const p = chat ? store.fetchProfile(data.id) : store.edit(op, data)
      const deadline = options.timeoutMs ?? (chat ? 150000 : 30000)
      timer = setTimeout(() => {
        timeout = true
        cancel.abort()
      }, deadline)
      active++
      const result = await contactProvider(p, op, data, cancel.signal, async (delta) => {
        if (!res.headersSent)
          res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' })
        if (!res.write(JSON.stringify({ delta }) + '\n'))
          await once(res, 'drain', { signal: cancel.signal })
      })
      if (!chat) return answer(res, 200, result)
      res.end(JSON.stringify(result) + '\n')
    } catch (err) {
      if (res.destroyed) return
      const e = timeout
        ? new GatewayError('网关响应超时，请稍后重试。', 'timeout', 504)
        : err instanceof GatewayError
          ? err
          : new GatewayError('无法连接模型网关，请检查地址与网络。', 'network', 502)
      const result = { error: e.message, code: e.code }
      if (res.headersSent) res.end(JSON.stringify(result) + '\n')
      else answer(res, e.status, result)
    } finally {
      if (timer) {
        clearTimeout(timer)
        active--
      }
      res.removeListener('close', closed)
      cancel.abort()
    }
  }
}
