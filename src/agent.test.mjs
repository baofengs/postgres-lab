import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, statSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { createAgent } from './agent-gateway.mjs'
import { createProfiles } from './agent-profiles.mjs'

const secret = 'sk-test-never-send-to-client'
const messages = [
  { role: 'system', content: 'SQL tutor' },
  { role: 'user', content: 'hi' },
]

async function serve(t, fn) {
  const server = createServer(fn)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  return 'http://127.0.0.1:' + server.address().port
}
async function read(req) {
  let body = ''
  for await (const chunk of req) body += chunk
  return body ? JSON.parse(body) : {}
}

function storage(t) {
  const dir = mkdtempSync(join(tmpdir(), 'test-pglab-models-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

async function fixture(t, mock, options = {}) {
  const dir = storage(t)
  const handle = createAgent({ dir, env: {}, ...options })
  const bot = await serve(t, mock)
  const base = await serve(t, async (req, res) => {
    await handle(req.url, await read(req), res, (r, status, data) => {
      r.writeHead(status, { 'content-type': 'application/json' })
      r.end(JSON.stringify(data))
    })
  })
  const profile = { name: 'test', protocol: 'openai', model: 'demo', baseUrl: bot, key: secret }
  const post = (method, body, signal) =>
    fetch(base + '/api/agent/' + method, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
      signal,
    })
  const request = async (method, body) => {
    const r = await post(method, body)
    const txt = await r.text()
    assert(!txt.includes(secret))
    return { status: r.status, data: JSON.parse(txt) }
  }
  const saved = await request('save', profile)
  assert.equal(saved.status, 200)
  const { id } = saved.data.profile
  return { request, post, profile, id, dir }
}

test('memory, persistent and injected profile boundaries', (t) => {
  const dir = storage(t)
  const config = { name: 'A', baseUrl: 'https://example.test/v1', key: secret, model: 'm' }
  const profiles = createProfiles({ dir, env: {} })
  const p = profiles.edit('save', config).profile
  assert.equal(p.source, 'memory')
  assert.equal(p.hasKey, true)
  assert(!('key' in p))
  const file = join(dir, 'profiles.json')
  assert(!existsSync(file))
  assert.throws(() => profiles.edit('save', { ...p, baseUrl: 'https://new.test' }), /重新填写/)
  assert.throws(() => profiles.edit('test', { ...p, protocol: 'responses' }), /重新填写/)
  assert.throws(() => profiles.edit('save', { ...p, contextSize: 100 }))
  assert.throws(() => profiles.edit('models', { ...p, baseUrl: 'https://example.test/?key=abc' }))
  assert.throws(() => profiles.edit('models', { ...p, baseUrl: 'https://user:secret@example.test/v1' }))
  profiles.edit('save', { ...p, key: '', persist: true })
  assert.equal(statSync(file).mode & 0o777, 0o600)
  const env = { LAB_AI_PROFILES: JSON.stringify([{ ...config, id: 'ro' }]) }
  const q = createProfiles({ dir, env })
  assert.equal(q.list().length, 2)
  assert.equal(q.fetchProfile(p.id).key, secret)
  assert.throws(() => q.edit('delete', { id: 'ro' }), /无法在页面修改/)
  assert(!JSON.stringify(q.list()).includes(secret))
  assert.equal(
    q.edit('save', { ...p, clearKey: true, baseUrl: 'https://new.test' }).profile.hasKey,
    false,
  )
  assert(!readFileSync(file, 'utf8').includes(secret))
  q.edit('delete', { id: p.id })
  assert.deepEqual(createProfiles({ dir, env: {} }).list(), [])
  writeFileSync(file, '{broken' + secret)
  assert.throws(
    () => createProfiles({ dir, env: {} }).list(),
    (e) => !e.message.includes(secret),
  )
})

for (const protocol of ['openai', 'anthropic', 'responses']) {
  test(protocol + ' streams text, tests a connection and lists models', async (t) => {
    const suffix = { openai: 'chat/completions', anthropic: 'messages', responses: 'responses' }[
      protocol
    ]
    const { request, post, profile, id } = await fixture(t, async (req, res) => {
      if (protocol === 'anthropic') {
        assert.equal(req.headers['x-api-key'], secret)
        assert.equal(req.headers['anthropic-version'], '2023-06-01')
        assert(!req.headers.authorization)
      } else assert.equal(req.headers.authorization, 'Bearer ' + secret)
      if (req.method === 'GET') {
        assert.equal(req.url, '/custom/v1/models')
        res.end(
          JSON.stringify({ data: [{ id: 'demo' }, { id: 'demo' }, { id: 'model-b' }, { id: secret }] }),
        )
        return
      }
      assert.equal(req.url, '/custom/v1/' + suffix)
      const data = await read(req)
      assert.equal(data.model, 'demo')
      const reply = {
        openai: { choices: [{ message: { content: 'OK' } }] },
        anthropic: { content: [{ type: 'text', text: 'OK' }] },
        responses: { output: [{ content: [{ type: 'output_text', text: 'OK' }] }] },
      }[protocol]
      if (!data.stream) {
        res.end(JSON.stringify(reply))
        return
      }
      assert.equal(data.max_output_tokens || data.max_tokens, 256)
      if (protocol === 'openai') assert.deepEqual(data.messages, messages)
      else {
        assert.deepEqual(data.input || data.messages, messages.slice(1))
        assert.equal(data.system || data.instructions, 'SQL tutor')
      }
      const packet = (text) =>
        ({
          openai: { choices: [{ delta: { content: text } }] },
          anthropic: { type: 'content_block_delta', delta: { type: 'text_delta', text } },
          responses: { type: 'response.output_text.delta', delta: text },
        })[protocol]
      const ending = {
        openai: '[DONE]',
        anthropic: '{"type":"message_stop"}',
        responses: '{"type":"response.completed"}',
      }[protocol]
      const frames = ['中', secret.slice(0, 10), secret.slice(10) + '文']
        .map((v) => 'data: ' + JSON.stringify(packet(v)) + '\r\n\r\n')
        .join('')
      const bytes = Buffer.from(': comment\r\n\r\n' + frames + 'data: ' + ending + '\r\n\r\n')
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' })
      const split = bytes.indexOf('中') + 1
      res.write(bytes.subarray(0, split))
      await sleep(5)
      res.end(bytes.subarray(split))
    })
    const config = { ...profile, id, protocol, baseUrl: profile.baseUrl + '/custom/v1/' + suffix }
    const saved = await request('save', config)
    assert.equal(saved.data.profile.protocol, protocol)
    assert.deepEqual((await request('models', { id, model: '' })).data.models, ['demo', 'model-b'])
    assert.equal((await request('test', { id })).data.ok, true)
    const r = await post('chat', { id, messages, maxTokens: 256 })
    const rows = (await r.text()).trim().split('\n').map(JSON.parse)
    assert.equal(rows.at(-1).done, true)
    assert.equal(rows.map((x) => x.delta || '').join(''), '中[密钥已隐藏]文')
  })
}

test('errors redact secrets and distinguish context, auth, redirection, rate and timeout', async (t) => {
  let code = 413
  const { id, request } = await fixture(
    t,
    async (req, res) => {
      const status = code
      if (status === 408) return
      res.writeHead(status, {
        'content-type': 'application/json',
        location: 'http://127.0.0.1:1/ignored',
      })
      res.end(
        JSON.stringify({
          error: { message: secret, code: status === 400 ? 'context_length_exceeded' : 'error' },
        }),
      )
    },
    { timeoutMs: 100 },
  )
  for (const [status, expected] of [
    [413, 'context_length'],
    [400, 'context_length'],
    [401, 'auth'],
    [302, 'redirect'],
    [429, 'rate_limit'],
    [408, 'timeout'],
  ]) {
    code = status
    assert.equal((await request('chat', { id, messages })).data.code, expected)
  }
})

test('partial, malformed and inline stream errors do not become success', async (t) => {
  let frame = 'data: {"choices":[{"delta":{"content":"partial"}}]}\n\n'
  const { id, post } = await fixture(t, async (req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.end(frame)
  })
  for (const [expected, extra] of [
    ['incomplete', ''],
    ['context_length', 'data: {"error":{"code":"context_length_exceeded"}}\n\n'],
    ['bad_response', 'data: x\n\n'],
  ]) {
    const head = frame
    frame += extra
    const stream = await post('chat', { id, messages })
    const txt = await stream.text()
    const result = txt.trim().split('\n').map(JSON.parse)
    assert.equal(result[0].delta, 'partial')
    assert.equal(result[1].code, expected)
    frame = head
  }
})

test('client cancellation closes the upstream socket', async (t) => {
  let closed
  const ended = new Promise((done) => (closed = done))
  const { id, post } = await fixture(t, async (req, res) => {
    res.once('close', () => closed(true))
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write('data: {"choices":[{"delta":{"content":"one"}}]}\n\n')
  })
  const c = new AbortController()
  const stream = await post('chat', { id, messages }, c.signal)
  const reader = stream.body.getReader()
  await reader.read()
  c.abort()
  assert.equal(await Promise.race([ended, sleep(900, false, { ref: false })]), true)
})
