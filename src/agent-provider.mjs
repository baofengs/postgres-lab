import { tr } from './language.mjs'
import { GatewayError, endpoint } from './agent-config.mjs'

const MAX_BYTES = 1024 * 1024
const testMessage = [{ role: 'user', content: 'Reply with only OK.' }]
const contextError = () =>
  new GatewayError(
    tr(
      'Context limit exceeded. Remove quotes or start a new chat.',
      '上下文过长，请减少引用或重新开始会话。',
    ),
    'context_length',
    413,
  )
const formatError = () =>
  new GatewayError(
    tr(
      'No usable text received. Check the model and protocol.',
      '网关没有返回有效的文本，请检查模型和协议。',
    ),
    'bad_response',
    502,
  )

function checkChat(data) {
  const { messages } = data
  if (!Array.isArray(messages) || !messages.length || !messages.some((m) => m?.role === 'user'))
    throw new GatewayError(tr('Enter a question.', '请输入问题。'))
  if (messages.length > 128) throw contextError()
  const clean = messages.map((m) => {
    if (
      !['assistant', 'user', 'system'].includes(m?.role) ||
      typeof m.content !== 'string' ||
      !m.content.trim()
    )
      throw new GatewayError(tr('Invalid message content or role.', '对话内容或角色格式不正确。'))
    return { role: m.role, content: m.content }
  })
  const maxTokens = data.maxTokens ?? 2048
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 65536)
    throw new GatewayError(tr('Check your answer length settings.', '请检查回答长度设置。'))
  return { messages: clean, maxTokens }
}

function upstreamError(status, payload) {
  const text = String(payload || '').toLowerCase()
  if (
    status === 413 ||
    /context[_ -](?:length|window)|too many (?:tokens|input)|prompt.{0,15}too long|maximum context|input.{0,20}too (?:large|long)|token limit|exceed.{0,15}context|上下文.{0,8}(?:长|限制)/i.test(
      text,
    )
  )
    return contextError()
  if ([401, 403].includes(status) || /authentication_error|invalid_api_key/.test(text))
    return new GatewayError(
      tr(
        'Access denied. Check the key and model permissions.',
        '网关拒绝访问，请检查 API Key 和模型权限。',
      ),
      'auth',
      401,
    )
  if (status === 429 || /rate_limit_error|insufficient_quota/.test(text))
    return new GatewayError(
      tr('Rate limit or quota exceeded. Try again later.', '请求受到限流或额度不足，请稍后重试。'),
      'rate_limit',
      429,
    )
  if (status === 404 || /model_not_found/.test(text))
    return new GatewayError(
      tr(
        'Endpoint or model not found. Check the URL, protocol and model ID.',
        '未找到接口或模型，请检查地址、协议和模型 ID。',
      ),
      'not_found',
      404,
    )
  if (status >= 300 && status < 400)
    return new GatewayError(
      tr(
        'Redirect blocked to protect your key. Enter the final gateway URL.',
        '为保护密钥，已拒绝重定向。请填写实际网关地址。',
      ),
      'redirect',
      502,
    )
  if (/content_filter|safety_block/.test(text))
    return new GatewayError(
      tr('This request was blocked. Rephrase your question.', '网关拦截了此请求，请调整问题。'),
      'content_filter',
      422,
    )
  return new GatewayError(
    tr(
      'Gateway request failed. Check your model and protocol.',
      '网关未能完成请求，请检查模型与协议。',
    ) + (status >= 400 ? ' HTTP ' + status : ''),
    'upstream',
    502,
  )
}

function bodyFor(profile, messages, maxTokens, stream) {
  const { protocol, model } = profile
  const base = { model, stream }
  const system =
    messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n') || undefined
  const conversation = messages.filter((m) => m.role !== 'system')
  if (protocol === 'anthropic')
    return { ...base, system, messages: conversation, max_tokens: maxTokens }
  if (protocol === 'responses')
    return {
      ...base,
      instructions: system,
      input: conversation,
      max_output_tokens: maxTokens,
      store: false,
    }
  const modern = /^(?:o\d|gpt-5)/i.test(model)
  return { ...base, messages, [modern ? 'max_completion_tokens' : 'max_tokens']: maxTokens }
}

async function* chunks(res, limit) {
  let bytes = 0
  const decode = new TextDecoder()
  if (!res.body) throw formatError()
  const reader = res.body.getReader()
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.length
      if (bytes > limit)
        throw new GatewayError(
          tr(
            'The response is too large. Try asking for a shorter answer.',
            '网关响应过大，已停止。请缩短回答后再试。',
          ),
          'output_limit',
          502,
        )
      yield decode.decode(value, { stream: true })
    }
    yield decode.decode()
  } finally {
    await reader.cancel().catch(() => {})
  }
}

async function rawText(res, limit = MAX_BYTES) {
  let raw = ''
  for await (const s of chunks(res, limit)) raw += s
  return raw
}

function parse(raw) {
  try {
    const data = JSON.parse(raw)
    if (data && typeof data === 'object') return data
  } catch {}
  throw formatError()
}

function failure(obj) {
  if (obj.error || ['error', 'response.failed'].includes(obj.type) || obj.status === 'failed')
    throw upstreamError(0, JSON.stringify(obj.error || obj.response?.error || obj))
}

async function request(p, operation, signal, body, browser) {
  const list = operation === 'models'
  const headers = {
    'Content-Type': 'application/json',
    Accept: list || !body.stream ? 'application/json' : 'text/event-stream, application/json',
  }
  if (p.protocol === 'anthropic') {
    headers['anthropic-version'] = '2023-06-01'
    if (p.key) headers['x-api-key'] = p.key
    if (browser && new URL(p.baseUrl).hostname === 'api.anthropic.com')
      headers['anthropic-dangerous-direct-browser-access'] = 'true'
  } else if (p.key) headers.Authorization = 'Bearer ' + p.key
  const res = await fetch(endpoint(p, list), {
    method: list ? 'GET' : 'POST',
    headers,
    body: list ? undefined : JSON.stringify(body),
    redirect: 'manual',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal,
  })
  if (res.type === 'opaqueredirect') throw upstreamError(302)
  if (!res.ok) {
    const text = await rawText(res, 65536).catch(() => '')
    throw upstreamError(res.status, text)
  }
  return res
}

function content(x) {
  if (typeof x === 'string') return x
  return Array.isArray(x) ? x.map((b) => b?.text || b?.refusal || '').join('') : ''
}

function completeText(obj) {
  failure(obj)
  if (obj.output_text) return content(obj.output_text)
  if (Array.isArray(obj.output)) return obj.output.map((x) => content(x.content)).join('')
  const message = obj.choices?.[0]?.message
  return content(message?.content) || content(message?.refusal) || content(obj.content)
}

async function* events(res) {
  // The line framing must survive UTF-8 characters and CRLF separators split across network chunks.
  let buf = '',
    lines = []
  for await (const chunk of chunks(res, 4 * MAX_BYTES)) {
    buf += chunk
    let end
    while ((end = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, end).replace(/\r$/, '')
      buf = buf.slice(end + 1)
      if (line.startsWith('data:')) lines.push(line.slice(5).trimStart())
      if (!line && lines.length) {
        yield lines.join('\n')
        lines = []
      }
    }
  }
  if (buf.startsWith('data:')) lines.push(buf.slice(5).trimStart())
  if (lines.length) yield lines.join('\n')
}

async function* readReply(res) {
  if (!res.headers.get('content-type')?.toLowerCase().includes('text/event-stream')) {
    const obj = parse(await rawText(res))
    const text = completeText(obj)
    if (text) yield text
    else throw formatError()
    if (
      obj.choices?.[0]?.finish_reason === 'length' ||
      obj.status === 'incomplete' ||
      obj.stop_reason === 'max_tokens'
    )
      throw new GatewayError(
        tr(
          'The reply reached its limit. Ask the model to continue.',
          '回答达到长度限制，可以追问“请继续”。',
        ),
        'output_limit',
        422,
      )
    return
  }
  let seen = false,
    done = false,
    limited = false
  for await (const raw of events(res)) {
    if (!raw) continue
    if (raw.trim() === '[DONE]') {
      done = true
      break
    }
    const obj = parse(raw)
    failure(obj)
    const choice = obj.choices?.[0]
    let text = content(choice?.delta?.content) || content(choice?.delta?.refusal)
    if (obj.type === 'content_block_delta' && obj.delta?.type === 'text_delta')
      text = content(obj.delta.text)
    if (obj.type === 'response.output_text.delta' || obj.type === 'response.refusal.delta')
      text = content(obj.delta)
    if (!seen && obj.type === 'response.completed') text = completeText(obj.response || {})
    if (text) {
      seen = true
      yield text
    }
    if (
      choice?.finish_reason === 'length' ||
      obj.delta?.stop_reason === 'max_tokens' ||
      obj.type === 'response.incomplete'
    )
      limited = true
    if (
      choice?.finish_reason ||
      ['response.completed', 'response.incomplete', 'message_stop'].includes(obj.type)
    ) {
      done = true
      break
    }
  }
  if (limited)
    throw new GatewayError(
      tr(
        'The reply reached its limit. Ask the model to continue.',
        '回答达到长度限制，可以追问“请继续”。',
      ),
      'output_limit',
      422,
    )
  if (!seen) throw formatError()
  if (!done)
    throw new GatewayError(
      tr('The stream was interrupted. Please try again.', '回答传输中断，请重新发送。'),
      'incomplete',
      502,
    )
}

// Withhold only a potential key prefix. Never forward a literal credential echoed across SSE frames.
async function* cleanReply(reply, key) {
  if (!key) {
    yield* reply
    return
  }
  let tail = ''
  for await (const delta of reply) {
    let text = (tail + delta).replaceAll(key, tr('[key hidden]', '[密钥已隐藏]'))
    let n = Math.min(key.length - 1, text.length)
    while (n > 0 && !text.endsWith(key.slice(0, n))) n--
    tail = text.slice(text.length - n)
    if (text.length > n) yield text.slice(0, text.length - n)
  }
  if (tail) yield tail
}

// Both the local relay and the static site use the same protocol and response limits.
export async function contactProvider(p, op, data, signal, onDelta, browser = false) {
  const chat = op === 'chat'
  const payload = chat ? checkChat(data) : { messages: testMessage, maxTokens: 64 }
  const requestBody = bodyFor(p, payload.messages, payload.maxTokens, chat)
  const upstream = await request(p, op, signal, requestBody, browser)
  if (op === 'models') {
    const obj = parse(await rawText(upstream, 4 * MAX_BYTES))
    failure(obj)
    const list = obj.data || obj.models || obj
    if (!Array.isArray(list)) throw formatError()
    const models = [
      ...new Set(
        list
          .map((m) => (typeof m === 'string' ? m : m?.id || m?.name || m?.model))
          .filter(
            (id) =>
              typeof id === 'string' &&
              id.trim().length &&
              id.length <= 320 &&
              (!p.key || !id.includes(p.key)),
          ),
      ),
    ].slice(0, 5000)
    return { models }
  }
  let total = 0
  for await (const delta of cleanReply(readReply(upstream), p.key)) {
    signal.throwIfAborted()
    total += delta.length
    if (total > 160000)
      throw new GatewayError(
        tr('Stopped receiving an oversized response.', '回答过长，已停止接收。'),
        'output_limit',
        502,
      )
    if (!chat) continue
    await onDelta(delta)
  }
  if (!total) throw formatError()
  if (!chat)
    return {
      ok: true,
      message: tr('Connection successful. The model returned text.', '连接成功，模型已返回文本。'),
    }
  return { done: true }
}
