import test from 'node:test'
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
  persist: true,
}
const guide = { messages: [{ role: 'user', content: '用中文回答' }], maxTokens: 128 }

test('Pages profiles stay in memory, hide keys and require HTTPS', async () => {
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
