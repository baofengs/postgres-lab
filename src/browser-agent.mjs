import { GatewayError, prepare, publicInfo } from './agent-config.mjs'
import { contactProvider } from './agent-provider.mjs'
import {
  readBrowserProfiles,
  saveBrowserProfile,
  removeBrowserProfile,
} from './browser-profiles.mjs'

function info(profile) {
  return { ...publicInfo(profile), source: profile.persist ? 'browser' : 'memory' }
}

const profiles = new Map()
const list = () => [...profiles.values()].map(info)
let active = 0

export async function browserAgent(op, data, signal, onDelta) {
  signal?.throwIfAborted()
  if (op === 'profiles') {
    const saved = await readBrowserProfiles()
    for (const [id, profile] of profiles) if (profile.persist) profiles.delete(id)
    for (const profile of saved.profiles) profiles.set(profile.id, profile)
    return { profiles: list(), warning: saved.warning }
  }
  const prev = profiles.get(data.id)
  if (!prev && (data.id || op === 'chat' || op === 'delete'))
    throw new GatewayError('当前页面没有此模型，请重新配置。', 'profile_not_found', 404)
  if (op === 'delete') {
    if (prev.persist) await removeBrowserProfile(prev.id)
    profiles.delete(data.id)
    return { profiles: list() }
  }
  const p = op === 'chat' ? prev : prepare(data, prev, op)
  if (new URL(p.baseUrl).protocol !== 'https:') throw new GatewayError('在线版只支持 HTTPS 网关。')
  if (op === 'save') {
    if (!prev && profiles.size >= 64) throw new GatewayError('最多保存 64 个配置。')
    if (p.persist) await saveBrowserProfile(p)
    else if (prev?.persist) await removeBrowserProfile(prev.id)
    profiles.set(p.id, p)
    return { profile: info(p), profiles: list() }
  }
  if (!['chat', 'test', 'models'].includes(op)) throw new GatewayError('没有此操作。')
  if (active >= 4) throw new GatewayError('当前请求较多，请稍后再试。', 'busy', 429)
  active++
  const ctl = new AbortController()
  const cancel = () => ctl.abort()
  const timer = setTimeout(cancel, op === 'chat' ? 150000 : 30000)
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    return await contactProvider(p, op, data, ctl.signal, onDelta, true)
  } catch (error) {
    signal?.throwIfAborted()
    if (ctl.signal.aborted) throw new GatewayError('网关响应超时，请稍后重试。', 'timeout', 504)
    if (error instanceof GatewayError) throw error
    throw new GatewayError(
      '无法直连网关。请检查 HTTPS 地址、网络和网关的跨域设置（CORS），也可使用本地版。',
      'network',
      502,
    )
  } finally {
    active--
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
    cancel()
  }
}
