import { tr } from './language.mjs'
// Split on statement boundaries, preserving PL/pgSQL bodies, quoted identifiers and comments.
export function splitSQL(src) {
  let out = [],
    start = 0,
    quote = '',
    block = 0,
    escape = false,
    content = false
  const emit = (i) => {
    if (content) out.push(src.slice(start, i).trim())
    content = false
    start = i
  }
  for (let i = 0; i < src.length; i++) {
    const a = src[i],
      b = src[i + 1],
      pair = a + b
    if (quote) {
      if (escape && a === '\\') {
        i++
        continue
      }
      if (src.startsWith(quote, i)) {
        if (quote.length === 1 && a === b) {
          i++
          continue
        }
        i += quote.length - 1
        quote = ''
      }
      continue
    }
    if (block) {
      if (pair === '/*') {
        block++
        i++
      } else if (pair === '*/') {
        block--
        i++
      }
      continue
    }
    if (pair === '/*') {
      block++
      i++
      continue
    }
    if (pair === '--' || (!content && a === '\\')) {
      let e = src.indexOf('\n', i)
      if (e < 0) e = src.length
      let line = src.slice(i, e).trim()
      if (!content && (a === '\\' || /^--\s*@(A|B|dump|list|restore|schema)$/i.test(line))) {
        out.push(line)
        start = e
      }
      i = e
      continue
    }
    if (a === ';') {
      emit(i + 1)
      continue
    }
    if (/\s/.test(a)) continue
    if (!content) start = i
    content = true
    if (a === "'" || a === '"') {
      quote = a
      escape = a === "'" && /e/i.test(src[i - 1] || '') && !/[\w$]/.test(src[i - 2] || '')
    }
    if (a === '$' && !/[\w$]/.test(src[i - 1] || '')) {
      const tag = src.slice(i).match(/^\$(?:[a-zA-Z_]\w*)?\$/)?.[0]
      if (tag) {
        quote = tag
        i += tag.length - 1
        escape = false
      }
    }
  }
  if (block || quote)
    throw new Error(
      tr('Unclosed quote, dollar-quoted string or comment.', '引号、美元引用或注释没有闭合。'),
    )
  emit(src.length)
  if (out.length > 150)
    throw new Error(tr('Run up to 150 statements at once.', '一次最多运行 150 条语句。'))
  return out
}
export const typeNames = {
  16: 'boolean',
  17: 'bytea',
  18: 'char',
  19: 'name',
  20: 'bigint',
  21: 'smallint',
  23: 'integer',
  25: 'text',
  26: 'oid',
  114: 'json',
  700: 'real',
  701: 'double',
  790: 'money',
  1042: 'char',
  1043: 'varchar',
  1082: 'date',
  1083: 'time',
  1114: 'timestamp',
  1184: 'timestamptz',
  1186: 'interval',
  1700: 'numeric',
  2950: 'uuid',
  3802: 'jsonb',
  1009: 'text[]',
  1007: 'integer[]',
  2278: 'void',
}
