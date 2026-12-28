import { splitSQL, typeNames } from './sql.mjs'
export { splitSQL } from './sql.mjs'
import { Client, Query } from 'pg'
import copyStreams from 'pg-copy-streams'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
const exec = promisify(execFile)
const root = fileURLToPath(new URL('../', import.meta.url))
const bin = process.env.LAB_PG_BIN || resolve(root, 'runtime/bin')
const env = {
  PATH: '/usr/bin:/bin',
  LANG: 'C',
  LC_ALL: 'C',
  PGCLIENTENCODING: 'UTF8',
  PGTZ: 'Asia/Shanghai',
  PGPAGER: '',
}
let folder,
  base,
  admin,
  started = false
const learner = 'student'
const system = 'lab_manager'
const port = 55432
const tool = (name, args, options = {}) =>
  exec(join(bin, name), args, { env, timeout: 15000, maxBuffer: 2e6, ...options })
const conn = async (user, database) => {
  const c = new Client({
    host: folder,
    port,
    user,
    database,
    password: '',
    application_name: 'postgres-lab',
    connectionTimeoutMillis: 4000,
    statement_timeout: 6500,
    lock_timeout: 2000,
    idle_in_transaction_session_timeout: 10000,
    ssl: false,
  })
  c.on('error', () => {})
  await c.connect()
  return c
}
export async function boot() {
  folder = mkdtempSync('/tmp/postgres-lab-')
  base = join(folder, 'data')
  try {
    await tool('initdb', [
      '-D',
      base,
      '--locale=C',
      '-E',
      'UTF8',
      '-U',
      system,
      '-A',
      'trust',
      '--no-sync',
      '--no-instructions',
    ])
    await tool('pg_ctl', [
      '-D',
      base,
      '-w',
      '-l',
      join(folder, 'log'),
      '-o',
      '-k ' +
        folder +
        ' -p ' +
        port +
        " -c listen_addresses='' -c shared_buffers=24MB -c max_connections=18 -c jit=off -c fsync=off -c synchronous_commit=off -c max_parallel_workers_per_gather=0 -c work_mem=4MB -c temp_file_limit=32768 -c timezone=Asia/Shanghai -c log_statement=none -c wal_level=minimal -c max_wal_senders=0",
      'start',
    ])
    started = true
    admin = await conn(system, 'postgres')
    await admin.query(
      'CREATE ROLE student LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE; REVOKE CONNECT ON DATABASE postgres FROM PUBLIC; REVOKE CONNECT ON DATABASE template1 FROM PUBLIC;',
    )
    return (await admin.query('SHOW server_version')).rows[0].server_version
  } catch (e) {
    if (existsSync(join(folder, 'log')))
      console.error(readFileSync(join(folder, 'log'), 'utf8').slice(-900))
    await shutdown()
    throw e
  }
}
export async function shutdown() {
  await admin?.end().catch(() => {})
  if (started) await tool('pg_ctl', ['-D', base, '-w', '-m', 'immediate', 'stop']).catch(() => {})
  if (folder && !existsSync(join(base, 'postmaster.pid')))
    rmSync(folder, { force: true, recursive: true })
  started = false
}

const rawTypes = {
  getTypeParser: (oid) => (s) => (oid === 16 ? (s === 't' ? 'true' : 'false') : s),
}
const tableText = (r) =>
  [r.fields.map((f) => f.name).join(' | '), ...r.rows.map((row) => row.join(' | '))].join('\n')
function executeStatement(c, text) {
  return new Promise((ok, fail) => {
    const rows = []
    const query = new Query({ text, rowMode: 'array', types: rawTypes })
    let size = 0
    query.on('row', (row) => {
      if (rows.length < 500 && size < 280000) {
        const cells = row.map((v) => (v != null && v.length > 15000 ? v.slice(0, 15000) + '…' : v))
        size += JSON.stringify(cells).length
        rows.push(cells)
      }
    })
    query.on('error', fail)
    query.on('end', (r) => {
      if (Array.isArray(r)) return fail(new Error('请用分号将语句分开。'))
      const fields =
        r?.fields?.map((f) => ({ name: f.name, type: typeNames[f.dataTypeID] || 'other' })) || []
      ok({ fields, rows, count: r?.rowCount ?? rows.length, command: r?.command || 'OK' })
    })
    const timer = setTimeout(() => {
      c.end().catch(() => {})
      fail(new Error('本次查询超时，请缩小数据规模。'))
    }, 9000)
    query.once('end', () => clearTimeout(timer))
    query.once('error', () => clearTimeout(timer))
    c.query(query)
  })
}
const summary = (command, text) => ({ command, text, fields: [], rows: [], count: 0 })
const roleNames = new Set(['app_read', 'fruit_reader', 'app_write', 'alice', 'tenant_reader'])
async function ensureRole(name) {
  if (!roleNames.has(name)) throw new Error('本地实验只开放课程中的演示角色。')
  if (!(await admin.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [name])).rowCount)
    await admin.query('CREATE ROLE ' + name + ' NOLOGIN')
  await admin.query('GRANT ' + name + ' TO student WITH ADMIN TRUE')
}
export async function sandbox(lesson, taskIndex, sql) {
  const now = performance.now()
  const dbname = 'practice_' + randomBytes(5).toString('hex')
  const archive = join(folder, dbname + '.dump')
  const args = ['-h', folder, '-p', String(port), '-U', learner, '-d', dbname]
  const results = [],
    notices = [],
    tables = [],
    files = {}
  let session = 'A',
    showSessions = false,
    expanded = false,
    redirect = false,
    timing = false,
    stop = true,
    active = '',
    phase = '准备数据',
    issue
  const clients = {}
  const connect = async (k) => {
    if (!clients[k]) {
      const c = await conn(learner, dbname)
      c.on('notice', (n) => {
        if (notices.length < 60) notices.push(n.message.slice(0, 2000))
      })
      clients[k] = c
    }
    return clients[k]
  }
  const close = async () => {
    for (const k of Object.keys(clients)) {
      await clients[k].end().catch(() => {})
      delete clients[k]
    }
  }
  const fresh = async () => {
    await close()
    await admin.query('DROP DATABASE IF EXISTS ' + dbname + ' WITH (FORCE)')
    await admin.query('CREATE DATABASE ' + dbname + ' OWNER student TEMPLATE template0')
  }
  const run = async (script, visible) => {
    const statements = splitSQL(script)
    if (visible && !statements.length) throw new Error('编辑器里还没有可执行的语句。')
    let volume = 0
    for (const stmt of statements) {
      active = stmt
      if (performance.now() - now > 15000) throw new Error('这次运行超过了 15 秒，请分段执行。')
      const startedAt = performance.now()
      let r
      const directive = stmt.match(/^--\s*@(\w+)$/)?.[1]?.toLowerCase()
      if (directive) {
        if (/^[AB]$/i.test(directive)) {
          session = directive.toUpperCase()
          showSessions = true
          continue
        }
        if (lesson.id !== 54) throw new Error('请在第 54 课使用备份指令。')
        if (directive === 'dump') {
          await tool('pg_dump', [...args, '-Fc', '-f', archive])
          r = summary('pg_dump', '已生成自定义格式的完整备份 backup.dump。')
        } else {
          if (!existsSync(archive)) throw new Error('请先执行 -- @dump 生成备份。')
          if (directive === 'list') {
            const { stdout } = await tool('pg_restore', ['--list', archive])
            r = summary('pg_restore --list', stdout)
          } else {
            await fresh()
            const schema = directive === 'schema'
            await tool('pg_restore', [
              ...args,
              '--exit-on-error',
              '--no-owner',
              ...(schema ? ['--schema-only'] : []),
              archive,
            ])
            r = summary(
              'pg_restore',
              schema ? '已在空库中恢复结构。' : '已在空库中恢复结构和数据。',
            )
          }
        }
      } else if (stmt.startsWith('\\')) {
        // Only fixed psql commands reach the client. Arbitrary input always goes through the PostgreSQL protocol.
        if (/^\\(?:l|dt\+?|d\+?|dn|df|du|dx|h|\?|conninfo)(?:\s+[a-zA-Z0-9_.*]+)?$/.test(stmt)) {
          const current = await connect(session)
          const path = (await current.query('SHOW search_path')).rows[0].search_path
          const applyPath = /^[a-zA-Z0-9_,$" ]{1,200}$/.test(path)
            ? ['-c', 'SET search_path TO ' + path]
            : []
          const { stdout, stderr } = await tool('psql', [
            ...args,
            '-X',
            '-q',
            '-P',
            'pager=off',
            ...applyPath,
            '-c',
            stmt,
          ])
          r = summary('psql', stdout.trim() || stderr.trim())
        } else if (/^\\(x|timing)(?: (on|off))?$/.test(stmt)) {
          const change = (v) => (stmt.endsWith('on') ? true : stmt.endsWith('off') ? false : !v)
          if (stmt.startsWith('\\x')) {
            expanded = change(expanded)
            r = summary('psql', '展开显示已' + (expanded ? '开启' : '关闭'))
          } else {
            timing = change(timing)
            r = summary('psql', '计时已' + (timing ? '开启' : '关闭'))
          }
        } else if (/^\\o(?: out\.txt)?$/.test(stmt)) {
          redirect = stmt.includes('out.txt')
          if (redirect) files['out.txt'] = ''
          r = summary('psql', redirect ? '正在写入 out.txt' : files['out.txt'] || '输出已恢复')
        } else if (/^\\copy\s+/i.test(stmt)) {
          const match = stmt.match(
            /^\\copy\s+(.+?)\s+(FROM|TO)\s+['"]?out\.csv['"]?\s+(WITH\s*\([\w\s,]+\));?$/i,
          )
          if (!match || /[;\\]/.test(match[1]))
            throw new Error('请使用本课的 out.csv 和 WITH (FORMAT csv, HEADER true)。')
          const c = await connect(session)
          if (match[2].toUpperCase() === 'FROM') {
            if (!files['out.csv']) throw new Error('请先导出 out.csv。')
            const sink = c.query(copyStreams.from('COPY ' + match[1] + ' FROM STDIN ' + match[3]))
            await pipeline(Readable.from([Buffer.from(files['out.csv'])]), sink)
            r = summary('COPY', '已从 out.csv 导入 ' + sink.rowCount + ' 行。')
          } else {
            const data = await readCopy(c, 'COPY ' + match[1] + ' TO STDOUT ' + match[3])
            files['out.csv'] = data
            r = summary('COPY', data)
          }
        } else if (/^\\set ON_ERROR_STOP (on|off)$/i.test(stmt)) {
          stop = stmt.endsWith('on')
          continue
        } else if (stmt === '\\q') {
          r = summary('psql', '已退出本次会话。')
          if (visible) results.push(r)
          break
        } else throw new Error('本地练习仅支持课程所用的 psql 命令，文件限 out.csv 和 out.txt。')
      } else {
        const c = await connect(session)
        const role = stmt.match(/^CREATE ROLE (\w+)(?: NOLOGIN)?\s*;?$/i)
        if (lesson.id === 55 && role) {
          await ensureRole(role[1])
          r = summary('CREATE ROLE', '练习环境已准备 NOLOGIN 角色 ' + role[1])
        } else if (/^COPY\s/i.test(stmt) && /\bTO\s+STDOUT\b/i.test(stmt)) {
          const data = await readCopy(c, stmt)
          files['out.csv'] = data
          r = summary('COPY', data)
        } else if (/\bFROM\s+STDIN\b/i.test(stmt))
          throw new Error('从标准输入读取需要使用本课的 \\copy 导入示例。')
        else {
          try {
            r = await executeStatement(c, stmt)
          } catch (e) {
            if (stop) throw e
            r = summary('ERROR ' + (e.code || ''), e.message)
          }
          if (redirect && r.fields.length) {
            files['out.txt'] += tableText(r) + '\n'
            r = summary('psql', '结果已写入 out.txt')
          }
          if (expanded && r.fields.length)
            r.text = r.rows
              .map(
                (row, i) =>
                  '─ RECORD ' +
                  (i + 1) +
                  ' ─\n' +
                  r.fields.map((f, j) => f.name + ' | ' + (row[j] ?? 'NULL')).join('\n'),
              )
              .join('\n')
        }
      }
      if (visible) {
        r.sql = stmt
        r.ms = +(performance.now() - startedAt).toFixed(2)
        if (showSessions) r.session = session
        volume += JSON.stringify(r).length
        if (volume > 2e6) throw new Error('结果太大，请使用 LIMIT 缩小范围。')
        results.push(r)
      }
    }
  }
  try {
    await fresh()
    if (lesson.id === 55) {
      await ensureRole('app_read')
      await ensureRole('fruit_reader')
    }
    await run(lesson.setup, false)
    if (taskIndex >= 0) await run(lesson.example, false)
    notices.length = 0
    expanded = false
    redirect = false
    stop = true
    session = 'A'
    showSessions = false
    phase = '执行 SQL'
    await run(sql, true)
    if (!results.length) throw new Error('请输入一条查询。')
  } catch (e) {
    issue = {
      message: e.message.slice(0, 1800),
      code: e.code,
      detail: e.detail,
      hint: e.hint,
      sql: active,
      position: e.position,
      phase,
    }
  } finally {
    try {
      const c = await connect('A')
      const schema = await c.query(
        "SELECT table_schema AS schema,table_name AS name, string_agg(column_name||' '||data_type,', ' ORDER BY ordinal_position) AS columns FROM information_schema.columns WHERE table_schema NOT IN ('information_schema','pg_catalog') GROUP BY 1,2 ORDER BY 1,2 LIMIT 60",
      )
      tables.push(...schema.rows)
    } catch {}
    await close()
    await admin.query('DROP DATABASE IF EXISTS ' + dbname + ' WITH (FORCE)').catch(() => {})
    rmSync(archive, { force: true })
  }
  return {
    results,
    issue,
    notices,
    tables,
    files,
    ms: +results.reduce((a, b) => a + (b.ms || 0), 0).toFixed(2),
    elapsed: Math.round(performance.now() - now),
  }
}
async function readCopy(c, sql) {
  const chunks = []
  let size = 0
  for await (const chunk of c.query(copyStreams.to(sql))) {
    size += chunk.length
    if (size > 700000) throw new Error('导出超过 700 KB，请减少数据行数。')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}
