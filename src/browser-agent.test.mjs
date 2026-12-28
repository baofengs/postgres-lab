import test from 'node:test'
import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'

globalThis.__PAGES__ = true
const { agentRequest, streamReply, pages } = await import('./chat.mjs')
const key = 'sk-test-browser-only'
const profile = {
  name: 'demo',
  baseUrl: 'https://gateway.example.test/custom/v1',
  model: 'demo',
  protocol: 'openai',
  key,
}
const guide = { messages: [{ role: 'user', content: '用中文回答' }], maxTokens: 128 }

test('Pages profiles default to memory, hide keys and require HTTPS', async () => {
  assert.equal(pages, true)
  await assert.rejects(
    agentRequest('save', { ...profile, baseUrl: 'http://gateway.test' }),
    /HTTPS/,
  )
  const saved = await agentRequest('save', profile)
  assert.equal(saved.profile.source, 'memory')
  assert.equal(saved.profile.persist, false)
  assert(!JSON.stringify(saved).includes(key))
  const id = saved.profile.id
  assert.deepEqual((await agentRequest('profiles', {})).profiles, [saved.profile])
  await assert.rejects(agentRequest('test', { id, baseUrl: 'https://other.test' }), /重新填写/)
  assert.deepEqual(await agentRequest('delete', { id }), { profiles: [] })
  await assert.rejects(agentRequest('test', { id }), { code: 'profile_not_found' })
})

for (const [protocol, path] of [
  ['openai', 'chat/completions'],
  ['responses', 'responses'],
  ['anthropic', 'messages'],
]) {
  test('Pages direct ' + protocol + ' model list, connection and stream', async (t) => {
    const { id } = (await agentRequest('save', { ...profile, protocol })).profile
    t.after(() => agentRequest('delete', { id }))
    const calls = []
    t.mock.method(globalThis, 'fetch', async (url, opts) => {
      calls.push({ url, ...opts })
      if (opts.method === 'GET')
        return Response.json({ data: [{ id: 'demo' }, { id: key }, { id: 'demo' }] })
      if (!JSON.parse(opts.body).stream) return Response.json({ content: [{ text: 'OK' }] })
      const frame = (text) =>
        ({
          openai: { choices: [{ delta: { content: text } }] },
          responses: { type: 'response.output_text.delta', delta: text },
          anthropic: { type: 'content_block_delta', delta: { type: 'text_delta', text } },
        })[protocol]
      return new Response(
        ['答', key.slice(0, 10), key.slice(10) + '复']
          .map((v) => 'data: ' + JSON.stringify(frame(v)) + '\n\n')
          .join('') + 'data: [DONE]\n\n',
        { headers: { 'content-type': 'text/event-stream' } },
      )
    })
    assert.deepEqual(await agentRequest('models', { id }), { models: ['demo'] })
    assert((await agentRequest('test', { id })).ok)
    const shown = []
    const answer = await streamReply(id, guide, undefined, (text) => shown.push(text))
    assert.equal(answer, '答[密钥已隐藏]复')
    assert.equal(shown.at(-1), answer)
    assert.deepEqual(
      calls.map((call) => call.url),
      ['models', path, path].map((suffix) => profile.baseUrl + '/' + suffix),
    )
    for (const call of calls) {
      assert.equal(call.redirect, 'manual')
      assert.equal(call.credentials, 'omit')
      assert.equal(call.referrerPolicy, 'no-referrer')
      if (protocol === 'anthropic') assert.equal(call.headers['x-api-key'], key)
      else assert.equal(call.headers.Authorization, 'Bearer ' + key)
    }
  })
}

test('Pages surfaces compact retry, CORS and redirect errors without exposing secrets', async (t) => {
  const { id } = (await agentRequest('save', profile)).profile
  t.after(() => agentRequest('delete', { id }))
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(key, { status: 413 }))
  const run = () => streamReply(id, guide, undefined, () => {})
  await assert.rejects(run(), { code: 'context_length' })
  mock.mock.mockImplementation(async () => ({ type: 'opaqueredirect' }))
  await assert.rejects(run(), { code: 'redirect' })
  mock.mock.mockImplementation(async () => {
    throw Error(key)
  })
  await assert.rejects(run(), (e) => e.message.includes('CORS') && !e.message.includes(key))
  const ctl = new AbortController()
  ctl.abort()
  await assert.rejects(
    streamReply(id, guide, ctl.signal, () => {}),
    { name: 'AbortError' },
  )
})

// A fresh module models a new page on the same origin, with a new in-memory Map.
async function reopen() {
  const { browserAgent } = await import('./browser-agent.mjs?' + crypto.randomUUID())
  const result = await browserAgent('profiles', {})
  assert.equal(result.warning, '')
  return { request: browserAgent, profiles: result.profiles }
}

test('only opted-in profiles survive reload, usable without returning or retyping the key', async (t) => {
  const call = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: [{ id: 'demo' }] }),
  )
  const initial = await reopen()
  const first = await initial.request('save', profile)
  const saved = await initial.request('save', { id: first.profile.id, persist: true })
  assert.equal(saved.profile.source, 'browser')
  const second = await initial.request('save', { ...profile, name: 'Other', persist: true })
  await initial.request('save', { ...profile, name: 'Temporary' })
  const reloaded = await reopen()
  assert.equal(call.mock.callCount(), 0)
  assert.equal(reloaded.profiles.length, 2)
  assert.deepEqual(
    reloaded.profiles.find((p) => p.id === first.profile.id),
    saved.profile,
  )
  assert(!JSON.stringify(reloaded.profiles).includes(key))
  const id = first.profile.id
  await reloaded.request('models', { id })
  assert.equal(call.mock.calls[0].arguments[1].headers.Authorization, 'Bearer ' + key)
  await assert.rejects(reloaded.request('save', { id, baseUrl: 'https://other.test' }), {
    code: 'key_required',
  })
  const edited = await reloaded.request('save', { id, model: 'another-model', contextSize: 8192 })
  assert.equal(edited.profile.hasKey, true)
  const next = await reopen()
  assert.deepEqual(
    next.profiles.find((p) => p.id === id),
    edited.profile,
  )
  await next.request('save', { id, clearKey: true })
  const cleared = await reopen()
  assert.equal(cleared.profiles.find((p) => p.id === id).hasKey, false)
  const temporary = await cleared.request('save', { id, persist: false })
  assert.equal(temporary.profile.source, 'memory')
  assert.equal(temporary.profiles.length, 2)
  const remaining = await reopen()
  assert.deepEqual(remaining.profiles, [second.profile])
  await remaining.request('delete', { id: second.profile.id })
  assert.deepEqual((await reopen()).profiles, [])
})

test('failed browser storage writes never claim success or discard an existing profile', async (t) => {
  const { request } = await reopen()
  const saved = await request('save', { ...profile, persist: true })
  const id = saved.profile.id
  const mock = t.mock.method(indexedDB, 'open', () => {
    throw Error('blocked: ' + key)
  })
  const denied = (e) => e.code === 'storage' && !e.message.includes(key)
  await assert.rejects(request('save', { ...profile, persist: true }), denied)
  await assert.rejects(request('delete', { id }), denied)
  await assert.rejects(request('save', { id, persist: false }), denied)
  const temporary = await request('save', profile)
  assert.equal(temporary.profiles.length, 2)
  assert.equal(temporary.profiles[0].persist, true)
  mock.mock.restore()
  const persisted = await reopen()
  assert.deepEqual(persisted.profiles, [saved.profile])
  await persisted.request('delete', { id })
})

test('browser storage contains encrypted records with non-exportable keys and no plaintext API key', async () => {
  const { request } = await reopen()
  const saved = await request('save', { ...profile, persist: true })
  const [{ name }] = await indexedDB.databases()
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open(name)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  })
  try {
    const record = await new Promise((resolve, reject) => {
      const req = db.transaction('profiles').objectStore('profiles').get(saved.profile.id)
      req.onerror = () => reject(req.error)
      req.onsuccess = () => resolve(req.result)
    })
    assert.equal(record.key.extractable, false)
    assert.equal(record.key.algorithm.name, 'AES-GCM')
    assert(!JSON.stringify(record).includes(key))
    assert(!new TextDecoder().decode(record.data).includes(key))
  } finally {
    db.close()
    await request('delete', { id: saved.profile.id })
  }
})
