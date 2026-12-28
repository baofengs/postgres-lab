import { randomUUID } from 'node:crypto'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { GatewayError, field, prepare, publicInfo } from './agent-config.mjs'
export { endpoint, GatewayError } from './agent-config.mjs'

function ensurePrivate(path, directory = false) {
  const st = lstatSync(path)
  if (
    !(directory ? st.isDirectory() : st.isFile()) ||
    st.mode & 0o077 ||
    st.uid !== process.getuid() ||
    (!directory && st.size > 1024 * 1024)
  )
    throw new GatewayError('模型配置只允许当前用户读取，请检查目录权限 700 和文件权限 600。')
}

function privateText(path) {
  ensurePrivate(path)
  return readFileSync(path, 'utf8')
}

export function createProfiles({
  dir = join(homedir(), 'Library', 'Application Support', 'Postgres Lab'),
  env = process.env,
} = {}) {
  const file = join(dir, 'profiles.json')
  const profiles = new Map()
  let problem = ''
  function load(text, locked) {
    const items = JSON.parse(text)
    if (!Array.isArray(items) || items.length + profiles.size > 64)
      throw new GatewayError('配置应为最多 64 个模型组成的数组。')
    for (const [index, item] of items.entries()) {
      const p = prepare(item, null, 'save')
      p.id = field(item.id ?? 'preset-' + (index + 1), '配置 ID', 128, true)
      if (profiles.has(p.id)) throw new GatewayError('有重复的模型配置 ID。')
      p.persist = !locked
      p.readOnly = locked
      profiles.set(p.id, p)
    }
  }
  try {
    if (existsSync(file)) {
      ensurePrivate(dir, true)
      load(privateText(file), false)
    }
    if (env.LAB_AI_PROFILES_FILE) load(privateText(env.LAB_AI_PROFILES_FILE), true)
    if (env.LAB_AI_PROFILES) load(env.LAB_AI_PROFILES, true)
  } catch (error) {
    // Never print JSON parse errors here. Their excerpts may contain credentials.
    problem =
      error instanceof GatewayError
        ? error.message
        : '无法载入模型配置，请检查 JSON 数组与文件权限。'
  }
  function check() {
    if (problem) throw new GatewayError(problem, 'invalid_config', 422)
  }
  function syncFile(data) {
    const tmp = join(dir, 'profiles-' + randomUUID() + '.tmp')
    try {
      mkdirSync(dir, { mode: 0o700, recursive: true })
      ensurePrivate(dir, true)
      if (existsSync(file)) ensurePrivate(file)
      const rows = data.filter((p) => p.persist && !p.readOnly)
      writeFileSync(tmp, JSON.stringify(rows), { mode: 0o600, flag: 'wx' })
      renameSync(tmp, file)
    } catch {
      throw new GatewayError('无法写入私有配置文件，请检查权限或关闭本机保存。', 'storage', 500)
    } finally {
      try {
        rmSync(tmp, { force: true })
      } catch {}
    }
  }
  function fetchProfile(id) {
    check()
    const p = profiles.get(id)
    if (!p) throw new GatewayError('未找到模型配置，请重新选择或添加。', 'profile_not_found', 404)
    return p
  }
  function list() {
    check()
    return [...profiles.values()].map(publicInfo)
  }
  function edit(operation, input) {
    check()
    const prev = input.id ? fetchProfile(input.id) : undefined
    if (prev?.readOnly && ['save', 'delete'].includes(operation))
      throw new GatewayError('此配置由启动环境提供，无法在页面修改。', 'read_only', 403)
    if (operation === 'delete') {
      if (!prev) throw new GatewayError('请选择要删除的配置。')
      if (prev.persist) syncFile([...profiles.values()].filter((p) => p.id !== prev.id))
      profiles.delete(prev.id)
      return { profiles: list() }
    }
    const p = prepare(input, prev, operation)
    if (operation !== 'save') return p
    if (!prev && profiles.size >= 64) throw new GatewayError('最多保存 64 个配置。')
    const next = new Map(profiles)
    next.set(p.id, p)
    if (p.persist || prev?.persist) syncFile([...next.values()])
    profiles.set(p.id, p)
    return { profile: publicInfo(p), profiles: list() }
  }
  return { list, fetchProfile, edit }
}
