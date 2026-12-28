import { tr } from './language.mjs'
// The browser has a PostgreSQL engine but no psql process. Query its live
// catalogs and use PGlite's Blob device for the course's virtual CSV file.
const output = (command, text) => ({ command, text, fields: [], rows: [], count: 0 })
const psql = (text) => output('psql', text)

function render({ fields, rows }) {
  return [
    fields.map((f) => f.name).join(' | '),
    ...rows.map((row) => row.map((v) => v ?? '').join(' | ')),
    '(' + rows.length + tr(' rows)', ' 行)'),
  ].join('\n')
}

const catalogs = {
  l: 'SELECT datname, pg_get_userbyid(datdba) AS owner, pg_encoding_to_char(encoding) AS encoding, datistemplate FROM pg_database ORDER BY 1',
  dn: "SELECT nspname, pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema' ORDER BY 1",
  du: 'SELECT rolname, rolsuper, rolcreaterole, rolcreatedb, rolcanlogin FROM pg_roles ORDER BY 1',
  dx: 'SELECT extname, extversion, extnamespace::regnamespace AS schema FROM pg_extension ORDER BY 1',
  conninfo: 'SELECT current_database(), current_user, current_schema(), version()',
}
const help = String.raw`浏览器版可用命令
  \l   数据库       \dn  模式         \du  角色
  \dt  表           \d 表名  结构     \df  函数
  \dx  扩展         \conninfo  连接   \h SELECT  语法
  \x   展开显示     \timing  计时     \o out.txt  保存文本
  \copy  导入或导出 out.csv           \q  结束脚本`

async function meta(stmt, execute) {
  // Restrict identifiers before interpolating a simple schema.name pattern.
  const match = /^\\(l|dt\+?|d\+?|dn|df|du|dx|h|\?|conninfo)(?:\s+([a-zA-Z0-9_.*]+))?$/.exec(stmt)
  if (!match)
    throw new Error(
      tr(
        'Only course psql commands are available. Enter \\? for help.',
        '浏览器版仅支持课内的 psql 命令，输入 \\? 查看列表。',
      ),
    )
  const cmd = match[1].replace('+', '')
  const arg = match[2]?.toLowerCase()
  if (cmd === '?')
    return psql(
      tr(
        String.raw`Browser commands
  \l  databases    \dn  schemas        \du  roles
  \dt tables       \d name  structure  \df  functions
  \dx extensions   \conninfo           \h SELECT
  \x  expanded output    \timing       \o out.txt
  \copy  import/export out.csv         \q  end script`,
        help,
      ),
    )
  if (cmd === 'h') {
    if (arg && arg !== 'select')
      return psql(
        tr('Use \\h SELECT for common query syntax.', '浏览器版支持 \\h SELECT 查看常用查询语法。'),
      )
    return psql(
      tr(
        `SELECT [DISTINCT] column_or_expression [, ...]
  [FROM table_name [JOIN table_name ON condition]]
  [WHERE condition]
  [GROUP BY expression [, ...]]
  [HAVING condition]
  [ORDER BY expression [ASC | DESC] [, ...]]
  [LIMIT count] [OFFSET start];`,
        `SELECT [DISTINCT] 列或表达式 [, ...]
  [FROM 表名 [JOIN 表名 ON 条件]]
  [WHERE 条件]
  [GROUP BY 表达式 [, ...]]
  [HAVING 条件]
  [ORDER BY 表达式 [ASC | DESC] [, ...]]
  [LIMIT 行数] [OFFSET 偏移量];`,
      ),
    )
  }
  const table = async (sql) => render(await execute(sql))
  if (catalogs[cmd]) return psql(await table(catalogs[cmd]))
  const parts = (arg || '*').split('.')
  const name = parts.pop()
  const schema = parts.pop()
  if (parts.length || !name || schema === '')
    throw new Error(tr('Use table or schema.table.', '请使用 表名 或 模式名.表名。'))
  const pattern = (s) => "'" + s.replaceAll('_', '\\_').replaceAll('*', '%') + "'"
  const scope = schema ? 'n.nspname LIKE ' + pattern(schema) : null
  if (cmd === 'df')
    return psql(
      await table(`
      SELECT n.nspname AS schema, p.proname AS name,
             pg_get_function_result(p.oid) AS result,
             pg_get_function_arguments(p.oid) AS arguments
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE ${scope || 'pg_function_is_visible(p.oid)'} AND p.proname LIKE ${pattern(name)}
      ORDER BY 1,2,4 LIMIT 300`),
    )
  if (cmd === 'dt' || !arg || arg.includes('*'))
    return psql(
      await table(`
      SELECT n.nspname AS schema, c.relname AS name,
             CASE c.relkind WHEN 'v' THEN 'view' WHEN 'm' THEN 'materialized view'
                  WHEN 'S' THEN 'sequence' ELSE 'table' END AS type,
             pg_get_userbyid(c.relowner) AS owner
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN (${cmd === 'dt' ? "'r','p'" : "'r','p','v','m','S'"})
        AND ${scope || "pg_table_is_visible(c.oid) AND n.nspname NOT IN ('pg_catalog','information_schema')"}
        AND c.relname LIKE ${pattern(name)}
      ORDER BY 1,2 LIMIT 300`),
    )

  const relation = "to_regclass('" + arg + "')"
  const columns = await execute(`
    SELECT a.attname AS column, format_type(a.atttypid,a.atttypmod) AS type,
           CASE WHEN a.attnotnull THEN 'NOT NULL' ELSE '' END AS nullable,
           pg_get_expr(d.adbin, d.adrelid) AS default_value
    FROM pg_attribute a LEFT JOIN pg_attrdef d ON a.attrelid=d.adrelid AND a.attnum=d.adnum
    WHERE a.attrelid=${relation} AND a.attnum>0 AND NOT a.attisdropped ORDER BY a.attnum`)
  if (!columns.rows.length) return psql(tr('Relation not found ', '未找到关系 ') + arg)
  const indexes = await execute(`
    SELECT CASE WHEN indisprimary THEN 'PRIMARY KEY' WHEN indisunique THEN 'UNIQUE' ELSE 'INDEX' END AS type,
           pg_get_indexdef(indexrelid) AS definition
    FROM pg_index WHERE indrelid=${relation} ORDER BY indisprimary DESC, indexrelid`)
  return psql(
    arg +
      '\n' +
      render(columns) +
      (indexes.rows.length ? tr('\n\nIndexes\n', '\n\n索引\n') + render(indexes) : ''),
  )
}

async function copy(db, files, stmt) {
  let sql = stmt
  let from = false
  if (/^\\copy\s/i.test(stmt)) {
    const match = stmt.match(
      /^\\copy\s+(.+?)\s+(FROM|TO)\s+['"]?out\.csv['"]?\s+(WITH\s*\([\w\s,]+\));?$/i,
    )
    if (!match || /[;\\]/.test(match[1]))
      throw new Error(
        tr(
          'Use out.csv and WITH (FORMAT csv, HEADER true).',
          '请使用本课的 out.csv 和 WITH (FORMAT csv, HEADER true)。',
        ),
      )
    from = match[2].toUpperCase() === 'FROM'
    sql = `COPY ${match[1]} ${match[2]} '/dev/blob' ${match[3]}`
  } else {
    if (!/^COPY\s/i.test(stmt) || !/\bTO\s+STDOUT\b/i.test(stmt))
      throw new Error(tr('Use COPY … TO STDOUT or \\copy.', '请使用 COPY … TO STDOUT 或 \\copy。'))
    sql = stmt.replace(/\bTO\s+STDOUT(?=\s*(?:WITH\s*\([\w\s,]+\))?\s*;?$)/i, "TO '/dev/blob'")
    if (sql === stmt)
      throw new Error(
        tr(
          'Use COPY … TO STDOUT WITH (FORMAT csv, HEADER true).',
          '请使用本课的 COPY … TO STDOUT WITH (FORMAT csv, HEADER true)。',
        ),
      )
  }
  if (from) {
    if (!Object.hasOwn(files, 'out.csv'))
      throw new Error(tr('Export out.csv first.', '请先导出 out.csv。'))
    const r = await db.query(sql, [], { blob: new Blob([files['out.csv']]) })
    return output(
      'COPY',
      tr('Rows imported from out.csv · ', '已从 out.csv 导入 ') +
        r.affectedRows +
        tr(' rows.', ' 行。'),
    )
  }
  const { blob } = await db.query(sql)
  if (!blob)
    throw new Error(
      tr('No CSV file created. Check the COPY statement.', '未生成 CSV 文件，请检查 COPY 语句。'),
    )
  if (blob.size > 700000)
    throw new Error(
      tr('Export exceeds 700 KB. Try fewer rows.', '导出超过 700 KB，请减少数据行数。'),
    )
  files['out.csv'] = await blob.text()
  return output('COPY', files['out.csv'])
}

export function createCommands(db, files) {
  let snapshot = false
  return async (stmt, execute) => {
    const directive = /^--\s*@(dump|list|restore|schema)$/i.exec(stmt)?.[1]?.toLowerCase()
    if (!directive) {
      if (/^\\?copy\s/i.test(stmt)) return copy(db, files, stmt)
      return meta(stmt, execute)
    }

    // Lesson 54 uses an independent temporary copy of the real practice
    // table. It outlives DROP TABLE fruits but never leaves this sandbox.
    const backup = (text) => output(tr('Browser snapshot', '浏览器快照'), text)
    if (directive === 'dump') {
      await db.exec(`
        ${snapshot ? 'DROP TABLE pg_temp.lab_fruits_snapshot;' : ''}
        CREATE TEMP TABLE lab_fruits_snapshot (LIKE public.fruits INCLUDING ALL);
        INSERT INTO pg_temp.lab_fruits_snapshot SELECT * FROM public.fruits;`)
      snapshot = true
      return backup(
        tr(
          'Saved public.fruits in a temporary table with its data. This browser demo does not run pg_dump.',
          '已在浏览器中保存 public.fruits 的结构和数据。本课用临时表演示备份，未调用 pg_dump。',
        ),
      )
    }
    if (!snapshot)
      throw new Error(
        tr('Run -- @dump to save the fruits table first.', '请先执行 -- @dump 保存水果表。'),
      )
    if (directive === 'list') {
      const count = await execute('SELECT count(*) FROM pg_temp.lab_fruits_snapshot')
      return backup(
        tr(
          'Snapshot contents\nTABLE public fruits\nTABLE DATA public fruits  (',
          '浏览器快照清单\nTABLE public fruits\nTABLE DATA public fruits  (',
        ) +
          count.rows[0][0] +
          tr(' rows)', ' 行)'),
      )
    }
    const schemaOnly = directive === 'schema'
    await db.exec(`
      DROP TABLE IF EXISTS public.fruits;
      CREATE TABLE public.fruits (LIKE pg_temp.lab_fruits_snapshot INCLUDING ALL);
      ${schemaOnly ? '' : 'INSERT INTO public.fruits SELECT * FROM pg_temp.lab_fruits_snapshot;'}`)
    return backup(
      schemaOnly
        ? tr('Restored the table structure only.', '已从快照恢复水果表结构，未恢复数据。')
        : tr('Restored the table structure and data.', '已从快照恢复水果表结构和数据。'),
    )
  }
}
