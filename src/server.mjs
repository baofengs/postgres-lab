import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { boot, shutdown, sandbox } from './engine.mjs'
import { createAgent } from './agent-gateway.mjs'
const agent = createAgent()
const host = '127.0.0.1',
  port = Number(process.env.LAB_PORT || 5447)
const base = 'http://' + host + ':' + port
const root = fileURLToPath(new URL('../public/', import.meta.url))
const lessons = JSON.parse(readFileSync(root + 'lessons.json', 'utf8'))
const english = JSON.parse(readFileSync(root + 'lessons.en.json', 'utf8'))
const types = {
  '/': 'text/html',
  '/index.html': 'text/html',
  '/app.js': 'text/javascript',
  '/app.css': 'text/css',
  '/lessons.json': 'application/json',
  '/lessons.en.json': 'application/json',
  '/logo.svg': 'image/svg+xml',
  '/cover.svg': 'image/svg+xml',
}
const answer = (res, code, data) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}
let version,
  queued = 0,
  chain = Promise.resolve()
const http = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  )
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (req.headers.host !== host + ':' + port || (req.headers.origin && req.headers.origin !== base))
    return answer(res, 403, { error: '限本机同源访问' })
  try {
    const path = req.url.split('?')[0]
    if (req.method === 'GET' && Object.hasOwn(types, path)) {
      const body = readFileSync(root + (path === '/' ? 'index.html' : path.slice(1)))
      res.writeHead(200, { 'content-type': types[path] + '; charset=utf-8' })
      res.end(body)
      return
    }
    if (path === '/api/info' && req.method === 'GET')
      return answer(res, 200, { version, pid: process.pid, name: 'postgres-lab' })
    if (
      req.method !== 'POST' ||
      req.headers['content-type'] !== 'application/json' ||
      req.headers['x-postgres-lab'] !== '1'
    )
      return answer(res, 404, { error: '未找到该地址' })
    const isAgent = path.startsWith('/api/agent/')
    const maxLength = path === '/api/agent/chat' ? 512 * 1024 : isAgent ? 32768 : 110000
    let raw = ''
    req.setEncoding('utf8')
    for await (const s of req) {
      raw += s
      if (raw.length > maxLength)
        return answer(res, 413, { error: '内容过长，请分段提交。', code: 'context_length' })
    }
    let data
    try {
      data = JSON.parse(raw)
    } catch {
      return answer(res, 400, { error: '请求需要有效的 JSON。' })
    }
    if (isAgent) return await agent(path, data, res, answer)
    if (path !== '/api/run') return answer(res, 404, { error: '无此接口' })
    const { id, task, sql } = data,
      l = (data.language === 'en' ? english : lessons)[id - 1]
    if (
      !l ||
      !Number.isInteger(task) ||
      task < -1 ||
      task >= l.tasks.length ||
      typeof sql !== 'string' ||
      sql.length > 50000
    )
      return answer(res, 400, { error: '课号、练习编号或脚本长度有误。' })
    if (queued >= 8) return answer(res, 429, { error: '运行队列已满，请稍后重试。' })
    queued++
    const job = chain.then(() => (res.destroyed ? null : sandbox(l, task, sql)))
    chain = job.catch(() => {}).finally(() => queued--)
    answer(res, 200, await job)
  } catch (e) {
    if (!res.headersSent)
      answer(res, 500, { error: '没有完成操作，请重试。' + e.message.slice(0, 500) })
  }
})
let closing = false
async function stop(code) {
  if (closing) return
  closing = true
  http.close()
  await chain
  await shutdown()
  process.exit(code)
}
http.on('error', (e) => {
  console.error(e.message)
  stop(1)
})
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
process.on('SIGHUP', () => stop(0))
version = await boot()
http.listen(port, host, () => console.log('Postgres Lab · PostgreSQL ' + version + ' · ' + base))
