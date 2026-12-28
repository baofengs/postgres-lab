import { spawn, execFileSync } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, openSync, readFileSync, closeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const path = fileURLToPath(new URL('./server.mjs', import.meta.url))
const url = 'http://127.0.0.1:' + (Number(process.env.LAB_PORT) || 5447)
async function status() {
  try {
    const reply = await fetch(url + '/api/info', { signal: AbortSignal.timeout(700) })
    const info = await reply.json()
    return info.name === 'postgres-lab' ? info : null
  } catch {
    return null
  }
}
let state = await status()
if (process.argv.includes('--stop')) {
  if (!state) {
    console.log('练习服务已停止。')
    process.exit(0)
  }
  const cmd = execFileSync('/bin/ps', ['-p', String(state.pid), '-o', 'command='], {
    encoding: 'utf8',
  }).trim()
  if (!cmd.endsWith(' ' + path)) throw Error('该端口并非由本目录的启动器管理，已保留原服务。')
  process.kill(state.pid, 'SIGTERM')
  console.log('正在关闭临时数据库。草稿与学习进度会保留。')
  process.exit(0)
}
if (!state) {
  const log = join(mkdtempSync(join(tmpdir(), 'pglab-launch-')), 'server.log')
  const out = openSync(log, 'w', 0o600)
  const child = spawn(process.execPath, [path], {
    detached: true,
    stdio: ['ignore', out, out],
    cwd: fileURLToPath(new URL('../', import.meta.url)),
  })
  closeSync(out)
  child.unref()
  for (let i = 0; i < 100 && !state && child.exitCode === null; i++) {
    await sleep(160)
    state = await status()
  }
  if (!state) {
    console.error(
      '没有启动成功。请检查端口和内置 PostgreSQL。',
      log,
      readFileSync(log, 'utf8').slice(-1600),
    )
    process.exit(1)
  }
}
console.log('Postgres Lab · PostgreSQL ' + state.version + ' · ' + url)
if (!process.argv.includes('--quiet')) execFileSync('/usr/bin/open', [url])
