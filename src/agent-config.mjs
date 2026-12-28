import { tr } from './language.mjs'
export class GatewayError extends Error {
  constructor(message, code = 'invalid_request', status = 400) {
    super(message)
    this.code = code
    this.status = status
  }
}

export function field(value, label, limit, required = false) {
  if (typeof value !== 'string' || /[\x00-\x1f\x7f]/.test(value) || value.length > limit)
    throw new GatewayError(label + tr(' has an invalid format or length.', '的格式或长度不正确。'))
  const text = value.trim()
  if (required && !text) throw new GatewayError(tr('Enter ', '请填写') + label + tr('.', '。'))
  return text
}

const endpoints = {
  openai: '/chat/completions',
  responses: '/responses',
  anthropic: '/messages',
}

function normalizeBase(value, protocol) {
  const text = field(value, tr('Gateway', '网关地址'), 2048, true)
  let url
  try {
    url = new URL(text)
  } catch {
    throw new GatewayError(
      tr(
        'Enter a complete gateway URL such as https://example.com/v1.',
        '请填写完整的网关地址，例如 https://example.com/v1。',
      ),
    )
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    /[?#]/.test(text)
  )
    throw new GatewayError(
      tr(
        'Use an HTTP(S) gateway without credentials, query strings or fragments.',
        '网关地址只支持 HTTP(S)，不能包含凭据、查询参数或锚点。',
      ),
    )
  let path = url.pathname.replace(/\/+$/, '')
  const suffix = Object.values(endpoints).find((s) => path.endsWith(s))
  if (suffix && endpoints[protocol] !== suffix)
    throw new GatewayError(
      tr(
        'The endpoint does not match the selected protocol.',
        '地址中的接口与协议不一致，请检查协议选择。',
      ),
    )
  if (!path) path = '/v1'
  return url.origin + path
}

export function endpoint(profile, list = false) {
  const path = endpoints[profile.protocol]
  const base = profile.baseUrl.endsWith(path)
    ? profile.baseUrl.slice(0, -path.length)
    : profile.baseUrl
  return base + (list ? '/models' : path)
}

export function prepare(input, prev, operation) {
  const protocol = input.protocol ?? prev?.protocol ?? 'openai'
  if (typeof protocol !== 'string' || !Object.hasOwn(endpoints, protocol))
    throw new GatewayError(tr('Unsupported protocol.', '不支持这个模型协议。'))
  const baseUrl = normalizeBase(input.baseUrl ?? prev?.baseUrl ?? '', protocol)
  const model = field(
    input.model ?? prev?.model ?? '',
    tr('Model ID', '模型 ID'),
    320,
    operation !== 'models',
  )
  const name =
    field(input.name ?? prev?.name ?? '', tr('Profile name', '配置名称'), 100) ||
    model.slice(0, 100)
  const contextSize = Number(input.contextSize ?? prev?.contextSize ?? 32768)
  if (!Number.isInteger(contextSize) || contextSize < 4096 || contextSize > 2000000)
    throw new GatewayError(
      tr(
        'Context size must be between 4,096 and 2,000,000.',
        '上下文长度需要在 4096 到 2000000 之间。',
      ),
    )
  let key = field(input.key ?? '', 'API Key', 8192)
  if (key && !/^[\x21-\x7e]+$/.test(key))
    throw new GatewayError(tr('Unsupported characters in the API key.', 'API Key 含不支持的字符。'))
  if (input.clearKey === true) key = ''
  else if (!key && prev?.key) {
    if (prev.protocol !== protocol || prev.baseUrl !== baseUrl)
      throw new GatewayError(
        tr(
          'After changing the gateway or protocol, enter the key again or clear the old key.',
          '更改网关地址或协议后，请重新填写 API Key 或确认清空旧密钥。',
        ),
        'key_required',
      )
    key = prev.key
  }
  return {
    id: prev?.id || crypto.randomUUID(),
    name,
    protocol,
    baseUrl,
    model,
    contextSize,
    key,
    persist: (input.persist ?? prev?.persist) === true,
    readOnly: false,
  }
}

export function publicInfo(p) {
  const { id, name, protocol, baseUrl, model, contextSize, persist, readOnly } = p
  return {
    id,
    name,
    protocol,
    baseUrl,
    model,
    contextSize,
    persist,
    readOnly,
    hasKey: Boolean(p.key),
    source: readOnly ? 'env' : persist ? 'file' : 'memory',
  }
}
