import { tr } from './language.mjs'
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
    throw new GatewayError(
      tr('This model is unavailable. Configure it again.', '当前页面没有此模型，请重新配置。'),
      'profile_not_found',
      404,
    )
  if (op === 'delete') {
    if (prev.persist) await removeBrowserProfile(prev.id)
    profiles.delete(data.id)
    return { profiles: list() }
  }
  const p = op === 'chat' ? prev : prepare(data, prev, op)
  if (new URL(p.baseUrl).protocol !== 'https:')
    throw new GatewayError(
      tr('The web edition requires an HTTPS gateway.', '在线版只支持 HTTPS 网关。'),
    )
  if (op === 'save') {
    if (!prev && profiles.size >= 64)
      throw new GatewayError(tr('Save up to 64 profiles.', '最多保存 64 个配置。'))
    if (p.persist) await saveBrowserProfile(p)
    else if (prev?.persist) await removeBrowserProfile(prev.id)
    profiles.set(p.id, p)
    return { profile: info(p), profiles: list() }
  }
  if (!['chat', 'test', 'models'].includes(op))
    throw new GatewayError(tr('Unknown operation.', '没有此操作。'))
  if (active >= 4)
    throw new GatewayError(
      tr('Too many requests. Try again shortly.', '当前请求较多，请稍后再试。'),
      'busy',
      429,
    )
  active++
  const ctl = new AbortController()
  const cancel = () => ctl.abort()
  const timer = setTimeout(cancel, op === 'chat' ? 150000 : 30000)
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    return await contactProvider(p, op, data, ctl.signal, onDelta, true)
  } catch (error) {
    signal?.throwIfAborted()
    if (ctl.signal.aborted)
      throw new GatewayError(
        tr('Gateway timed out. Try again later.', '网关响应超时，请稍后重试。'),
        'timeout',
        504,
      )
    if (error instanceof GatewayError) throw error
    throw new GatewayError(
      tr(
        'Could not reach the gateway. Check HTTPS, connectivity and CORS or try the local edition.',
        '无法直连网关。请检查 HTTPS 地址、网络和网关的跨域设置（CORS），也可使用本地版。',
      ),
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
