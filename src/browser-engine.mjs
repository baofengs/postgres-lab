import { tr } from './language.mjs'
import { PGlite } from '@electric-sql/pglite'
import { splitSQL, typeNames } from './sql.mjs'
import { createCommands } from './browser-commands.mjs'

// Reuse only the empty cluster image. Every run gets a new in-memory database.
let empty,
  engineFiles = {}
export function setEngineFiles(files) {
  engineFiles = files
}
async function createDB() {
  const db = await PGlite.create({ ...engineFiles, loadDataDir: empty })
  if (!empty) empty = await db.dumpDataDir('none')
  await db.exec("SET timezone = 'Asia/Shanghai'; SET client_min_messages = notice")
  return db
}

// Preserve the wire-format strings, including numeric scale, arrays and dates.
const parsers = new Proxy(
  {},
  {
    get: (_, oid) => (oid === '16' ? (value) => (value === 't' ? 'true' : 'false') : (v) => v),
  },
)
const summary = (command, text) => ({ command, text, fields: [], rows: [], count: 0 })
const schemaSQL = `SELECT table_schema AS schema, table_name AS name,
  string_agg(column_name||' '||data_type, ', ' ORDER BY ordinal_position) AS columns
  FROM information_schema.columns WHERE table_schema NOT IN ('information_schema','pg_catalog')
  AND NOT (table_schema LIKE 'pg_temp_%' AND table_name = 'lab_fruits_snapshot')
  GROUP BY 1,2 ORDER BY 1,2 LIMIT 60`

export async function sandbox(lesson, task, sql) {
  if (!lesson || !Number.isInteger(task) || task < -1 || task >= lesson.tasks.length)
    throw Error(tr('Invalid lesson or task.', '课号或练习编号有误。'))
  if (typeof sql !== 'string' || sql.length > 50000)
    throw Error(tr('Scripts can contain up to 50,000 characters.', '一次最多运行 50000 个字符。'))
  const started = performance.now()
  const results = [],
    notices = [],
    files = {},
    tables = []
  const db = await createDB()
  const command = createCommands(db, files)
  let issue,
    active = '',
    phase = tr('Preparing data', '准备数据'),
    expanded,
    redirect,
    session = 'A'
  let stop = true,
    dual = false,
    snapshot,
    reader,
    size = 0,
    timing = false
  const onNotice = (n) => {
    if (notices.length < 60) notices.push(n.message.slice(0, 2000))
  }
  async function execute(text, conn = db) {
    const [result, more] = await conn.exec(text, { rowMode: 'array', parsers, onNotice })
    if (!result || more)
      throw Error(tr('Separate SQL statements with semicolons.', '请用分号分隔 SQL 语句。'))
    const fields = result.fields.map(({ name, dataTypeID }) => ({
      name,
      type: typeNames[dataTypeID] || 'other',
    }))
    const rows = []
    let bytes = 0
    for (const values of result.rows) {
      if (rows.length >= 500 || bytes >= 280000) break
      const row = values.map((v) => (v?.length > 15000 ? v.slice(0, 15000) + '…' : v))
      bytes += JSON.stringify(row).length
      rows.push(row)
    }
    return {
      command: result.command || 'OK',
      fields,
      rows,
      count: result.rowCount ?? (fields.length ? result.rows.length : result.affectedRows || 0),
    }
  }
  // PGlite has a single connection. B reads the last committed image while
  // A is in a transaction, then reads the live database at READ COMMITTED.
  async function statement(s) {
    if (dual && session === 'B') {
      if (/^BEGIN(?:\s+ISOLATION LEVEL READ COMMITTED)?\s*;?$/i.test(s))
        return summary(
          'BEGIN',
          tr('Session B · Read-only demo (READ COMMITTED)', '会话 B · 只读演示（READ COMMITTED）'),
        )
      if (/^(COMMIT|ROLLBACK)\s*;?$/i.test(s))
        return summary(
          s.replace(';', '').toUpperCase(),
          tr('Session B · End of read-only demo', '会话 B · 结束只读演示'),
        )
      if (!/^SELECT\s/i.test(s))
        throw Error(
          tr(
            'Session B supports SELECT at READ COMMITTED. Use the local edition for two full connections.',
            '网页版的会话 B 仅演示 READ COMMITTED 下的 SELECT。完整双会话请使用本机版。',
          ),
        )
      if (snapshot) {
        if (!reader) reader = await PGlite.create({ ...engineFiles, loadDataDir: snapshot })
        return execute(s, reader)
      }
      return execute(s)
    }
    if (dual && !snapshot && /^(BEGIN|START TRANSACTION)\b/i.test(s)) {
      snapshot = await db.dumpDataDir('none')
    }
    const r = await execute(s)
    if (snapshot && /^(COMMIT|END|ABORT|ROLLBACK(?!\s+TO))\b/i.test(s)) {
      await reader?.close()
      reader = snapshot = null
    }
    return r
  }
  async function run(script, visible) {
    const statements = splitSQL(script)
    if (visible && !statements.length)
      throw Error(tr('Enter SQL to run.', '编辑器里还没有可执行的语句。'))
    dual = statements.some((s) => /^--\s*@[ab]$/i.test(s))
    if (dual && visible)
      notices.push(
        tr(
          'Session B reads the last committed snapshot at READ COMMITTED in this browser demo.',
          '浏览器双会话演示 · B 读取最近提交的快照，仅支持 READ COMMITTED 查询。',
        ),
      )
    for (const s of statements) {
      active = s
      const start = performance.now()
      let r
      if (/^--\s*@[ab]$/i.test(s)) {
        session = s.at(-1).toUpperCase()
        continue
      } else if (/^\\set ON_ERROR_STOP (on|off)$/i.test(s)) {
        stop = /on$/i.test(s)
        continue
      } else if (/^\\(x|timing)(?: (on|off))?$/.test(s)) {
        const change = (v) => (s.endsWith('on') ? true : s.endsWith('off') ? false : !v)
        const x = s.startsWith('\\x')
        const mode = x ? (expanded = change(expanded)) : (timing = change(timing))
        r = summary(
          'psql',
          (x ? tr('Expanded display', '展开显示') : tr('Timing', '计时')) +
            (mode ? tr(' on', '已开启') : tr(' off', '已关闭')),
        )
      } else if (/^\\o(?: out\.txt)?$/.test(s)) {
        redirect = s.includes('out.txt')
        if (redirect) files['out.txt'] = ''
        r = summary(
          'psql',
          redirect
            ? tr('Writing to out.txt', '正在写入 out.txt')
            : files['out.txt'] || tr('Output restored', '输出已恢复'),
        )
      } else if (s === '\\q') {
        r = summary('psql', tr('Session ended.', '已退出本次会话。'))
      } else if (
        s.startsWith('\\') ||
        /^--\s*@/.test(s) ||
        (/^COPY\s/i.test(s) && /\bTO\s+STDOUT\b/i.test(s))
      ) {
        if (s.startsWith('--') && lesson.id !== 54)
          throw Error(
            tr('Backup directives are available in lesson 54.', '请在第 54 课使用备份指令。'),
          )
        r = await command(s, execute)
      } else if (/\bFROM\s+STDIN\b/i.test(s)) {
        throw Error(
          tr(
            'Use the \\copy example to read from standard input.',
            '从标准输入读取需要使用本课的 \\copy 导入示例。',
          ),
        )
      } else if (
        lesson.id === 55 &&
        /^CREATE ROLE (app_read|fruit_reader)(?: NOLOGIN)?\s*;?$/i.test(s)
      ) {
        r = summary(
          'CREATE ROLE',
          tr('This NOLOGIN demo role already exists.', '已预建此 NOLOGIN 演示角色。'),
        )
      } else {
        try {
          r = await statement(s)
        } catch (e) {
          if (stop) throw e
          r = summary('ERROR ' + (e.code || ''), e.message)
        }
        if (redirect && r.fields.length) {
          files['out.txt'] +=
            [r.fields.map((f) => f.name), ...r.rows].map((row) => row.join(' | ')).join('\n') + '\n'
          r = summary('psql', tr('Results written to out.txt', '结果已写入 out.txt'))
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
      if (visible) {
        r.sql = s
        r.ms = +(performance.now() - start).toFixed(2)
        if (dual) r.session = session
        size += JSON.stringify(r).length
        if (size > 2e6)
          throw Error(tr('Results too large. Add a LIMIT.', '结果太大，请使用 LIMIT 缩小范围。'))
        results.push(r)
      }
      if (s === '\\q') break
    }
  }
  try {
    if (lesson.id === 55)
      await db.exec(`
      CREATE ROLE student LOGIN; CREATE ROLE app_read NOLOGIN; CREATE ROLE fruit_reader NOLOGIN;
      GRANT app_read, fruit_reader TO student WITH ADMIN TRUE;
      ALTER SCHEMA public OWNER TO student;
      SET SESSION AUTHORIZATION student;`)
    await run(lesson.setup, false)
    if (task >= 0) await run(lesson.example, false)
    notices.length = 0
    expanded = redirect = false
    session = 'A'
    stop = true
    phase = tr('Running SQL', '执行 SQL')
    await run(sql, true)
    if (!results.length) throw Error(tr('Enter a query.', '请输入一条查询。'))
  } catch (e) {
    issue = {
      message: String(e.message || e).slice(0, 1800),
      code: e.code,
      detail: e.detail,
      hint: e.hint,
      sql: active,
      position: e.position,
      phase,
    }
  } finally {
    try {
      tables.push(...(await db.query(schemaSQL)).rows)
    } catch {}
    await reader?.close().catch(() => {})
    await db.close().catch(() => {})
  }
  return {
    results,
    issue,
    notices,
    tables,
    files,
    ms: +results.reduce((a, b) => a + (b.ms || 0), 0).toFixed(2),
    elapsed: Math.round(performance.now() - started),
  }
}
