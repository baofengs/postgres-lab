import React, { useState, useEffect, useRef } from 'react'
import {
  Table2,
  History,
  LayoutList,
  Copy,
  Download,
  Timer,
  CheckCircle2,
  AlertCircle,
  Database,
  Terminal,
  Play,
  ArrowUpRight,
  Sparkles,
  ChevronDown,
  X,
  ScrollText,
  FileText,
} from 'lucide-react'
const csv = (r, sep = ',') =>
  [r.fields.map((f) => f.name), ...r.rows]
    .map((row) =>
      row
        .map((value) => {
          let s = String(value ?? 'NULL')
          if (sep === '\t') return s
          if (/^[=+@\t\r]|^-\D/.test(s)) s = "'" + s
          return '"' + s.replaceAll('"', '""') + '"'
        })
        .join(sep),
    )
    .join('\r\n')
function download(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 500)
}
export function pick(r) {
  const list = r?.results || []
  if (r?.issue) return -1
  if (r?.id === 56 && list.some((x) => x.text?.startsWith('─ RECORD')))
    return list.findIndex((x) => x.text?.startsWith('─ RECORD'))
  if (r?.id === 56 && r?.files?.['out.txt']) return list.findIndex((x) => x.sql === '\\o')
  if (r?.id === 1 && list[1]?.fields?.[1]?.name === 'greeting') return 1
  if (list.length > 1 && !list.some((x) => x.fields.length || x.text)) return list.length - 1
  const i = list.findIndex(
    (x) => x.fields.length > 0 || x.command.startsWith('pg_') || x.command === 'psql',
  )
  return i < 0 ? Math.max(0, list.length - 1) : i
}
export const errors = {
  42601: '这里有语法错误，请检查标记附近的关键字、逗号和括号。',
  '42P01': '找不到这张表。请检查拼写、模式或建表语句是否一起执行。',
  42703: '列名不存在。文本常量请用单引号，双引号表示列名。',
  23502: '这一列需要一个非空值。',
  23503: '外键引用的记录不存在，或当前记录仍被引用。',
  23505: '主键或唯一键与已有记录重复。',
  23514: '写入的值没有满足 CHECK 约束。',
  42501: '当前角色没有执行这个操作的权限。',
  22012: '分母不能为零。',
  42803: '检查非聚合列是否出现在 GROUP BY 中。',
  57014: '查询超时，请尝试缩小数据范围。',
}
export function Results({
  data,
  idx,
  setIdx,
  view,
  setView,
  history,
  restore,
  copy,
  ask,
  busy,
  expected,
  lesson,
  run,
  stale,
}) {
  const [messages, setMessages] = useState(false)
  const table = useRef(),
    strip = useRef()
  const list = data?.results || [],
    r = list[idx],
    err = data?.issue,
    fail = err && idx === -1
  useEffect(() => {
    if (table.current) table.current.scrollTop = table.current.scrollLeft = 0
    setMessages(false)
    const el = strip.current?.querySelector('.active')
    if (el) {
      const bar = strip.current
      bar.scrollLeft = Math.max(0, el.offsetLeft - bar.clientWidth / 2 + el.offsetWidth / 2)
    }
  }, [data, idx])
  const views = [
    ['result', '查询结果', Table2],
    ['tables', '表结构', LayoutList],
    ['history', '运行历史', History],
  ]
  const downloadable = r && (r.text || r.fields.length > 0)
  return (
    <section className="results panel">
      <div className="tabs outputTabs">
        {views.map(([v, label, Icon]) => (
          <button key={v} onClick={() => setView(v)} className={view === v ? 'active' : ''}>
            <Icon />
            {label}
          </button>
        ))}
        {view === 'result' && downloadable && (
          <div className="tools">
            <button title="复制结果" onClick={() => copy(r.text || csv(r, '\t'))}>
              <Copy />
            </button>
            <button
              title="下载当前结果"
              onClick={() =>
                download(
                  r.text || '\ufeff' + csv(r),
                  'postgres-' + lesson.id + '-' + (idx + 1) + (r.text ? '.txt' : '.csv'),
                )
              }
            >
              <Download />
            </button>
          </div>
        )}
      </div>
      {view === 'history' ? (
        <div className="overflow history">
          {!history.length && (
            <div className="empty">
              <History />
              手动运行的 SQL 会保存在这里
            </div>
          )}
          {history.map((h, i) => (
            <button key={i} onClick={() => restore(h)}>
              <div>
                <b>
                  第 {String(h.id).padStart(2, '0')} 课 · {h.name}
                </b>
                <small>
                  {h.time}　{h.status}
                </small>
              </div>
              <code>{h.sql}</code>
              <ArrowUpRight size={16} />
            </button>
          ))}
        </div>
      ) : view === 'tables' ? (
        <div className="overflow schema">
          {!data?.tables?.length ? (
            <div className="empty">
              <Database />
              {data ? '运行结束时库里没有可见的用户表' : '运行 SQL 后可以查看表结构'}
            </div>
          ) : (
            data.tables.map((t) => (
              <div key={t.schema + t.name}>
                <b>
                  <Table2 size={16} />
                  {t.schema}.{t.name}
                </b>
                <code>{t.columns}</code>
              </div>
            ))
          )}
        </div>
      ) : !data ? (
        <div className="empty">
          <Terminal />
          {busy ? (
            __PAGES__ ? (
              '正在启动浏览器练习库，首次使用需下载数据库引擎…'
            ) : (
              '正在准备独立练习库…'
            )
          ) : (
            <>
              <span>运行 SQL 后，结果会显示在这里</span>
              <button className="textbutton" onClick={run}>
                <Play size={14} />
                运行当前代码
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          {(list.length + (err ? 1 : 0) > 1 || stale) && (
            <div
              className="resultStrip"
              ref={strip}
              onWheel={(e) => {
                if (e.deltaY && !e.deltaX) e.currentTarget.scrollLeft += e.deltaY
              }}
            >
              {list.length > 5 && (
                <label className="jump">
                  全部 {list.length}
                  <ChevronDown size={14} />
                  <select
                    aria-label="跳至语句结果"
                    value={idx}
                    onChange={(e) => setIdx(Number(e.target.value))}
                  >
                    {list.map((x, i) => (
                      <option key={i} value={i}>
                        {i + 1} · {x.session ? '会话 ' + x.session + ' · ' : ''}
                        {(x.sql || x.command).replace(/\s+/g, ' ').slice(0, 65)}
                      </option>
                    ))}
                    {err && <option value={-1}>报错</option>}
                  </select>
                </label>
              )}
              {list.map((x, i) => (
                <button
                  key={i}
                  className={i === idx ? 'active' : ''}
                  title={x.sql || x.command}
                  onClick={() => setIdx(i)}
                >
                  {x.session && x.session + ' · '}
                  {x.fields.length || x.command === 'psql'
                    ? '结果 ' + (i + 1)
                    : x.command + ' ' + (i + 1)}
                </button>
              ))}
              {err && (
                <button className={idx === -1 ? 'active' : ''} onClick={() => setIdx(-1)}>
                  {expected ? '预期报错' : '报错'}
                </button>
              )}
              {stale && <small>代码已改动</small>}
            </div>
          )}
          <div ref={table} className={'tableWrap overflow' + (fail ? ' errorWrap' : '')}>
            {fail ? (
              <div className={expected ? 'error expected' : 'error'}>
                <b>
                  <AlertCircle size={17} />
                  {expected
                    ? '触发了本题预期的约束'
                    : errors[err.code] || err.phase || '运行失败'}{' '}
                  {err.code && '· ' + err.code}
                </b>
                <pre>
                  {err.message}
                  {err.detail ? '\n' + err.detail : ''}
                  {err.hint ? '\n' + err.hint : ''}
                </pre>
                {!!err.sql && (
                  <code>
                    {err.position ? (
                      <>
                        {err.sql.slice(0, err.position - 1)}
                        <mark>{err.sql[err.position - 1] || ' '}</mark>
                        {err.sql.slice(err.position)}
                      </>
                    ) : (
                      err.sql
                    )}
                  </code>
                )}
                <button className="textbutton" onClick={ask}>
                  <Sparkles size={15} />
                  帮我解释这个错误
                </button>
              </div>
            ) : (
              r &&
              (r.text ? (
                <pre className="raw">{r.text}</pre>
              ) : r.fields.length ? (
                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      {r.fields.map((f, i) => (
                        <th data-anchor={'cell-0-' + (i + 1)} key={i}>
                          {f.name}
                          <span>{f.type}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {r.rows.map((row, i) => (
                      <tr key={i}>
                        <td>{i + 1}</td>
                        {row.map((cell, j) => (
                          <td
                            data-anchor={'cell-' + (i + 1) + '-' + (j + 1)}
                            key={j}
                            className={
                              cell === null ? 'null' : /^(-?\d+(\.\d+)?)$/.test(cell) ? 'num' : ''
                            }
                          >
                            {cell ?? 'NULL'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="command">
                  <CheckCircle2 size={17} />
                  {r.command} 已执行{r.count > 0 ? '，影响 ' + r.count + ' 行' : ''}
                  <pre>{r.sql}</pre>
                </div>
              ))
            )}
            {!fail && r?.fields?.length > 0 && !r?.rows?.length && (
              <p className="norows">查询完成，没有匹配的行</p>
            )}
          </div>
          {messages && (
            <div className="notices">
              <button title="关闭消息" onClick={() => setMessages(false)}>
                <X size={15} />
              </button>
              {data.notices.map((s, i) => (
                <pre key={i}>{s}</pre>
              ))}
            </div>
          )}
          <footer className="stats">
            <span className={fail && !expected ? 'bad' : 'ok'}>
              {fail && !expected ? <AlertCircle /> : <CheckCircle2 />}
              {fail ? (expected ? '符合预期' : '执行出错') : '执行成功'}
            </span>
            {r && (
              <>
                <i />
                <span>
                  {r.count > r.rows.length && r.fields.length ? '前 ' + r.rows.length + ' / ' : ''}
                  {r.count} 行
                </span>
                <i />
                <span>
                  <Timer />
                  {r.ms ?? data.ms} ms
                </span>
              </>
            )}
            {data.notices?.length > 0 && (
              <button onClick={() => setMessages(!messages)}>
                <ScrollText />
                {data.notices.length} 条消息
                <ChevronDown />
              </button>
            )}
            {Object.entries(data.files || {}).map(([name, text]) => (
              <button key={name} onClick={() => download(text, name)}>
                <Download />
                {name}
              </button>
            ))}
          </footer>
        </>
      )}
    </section>
  )
}
