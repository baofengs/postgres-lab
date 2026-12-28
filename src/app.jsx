import { query } from './database.mjs'
import React, { useState, useRef, useEffect, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  PanelLeft,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Sparkles,
  BookOpen,
  Bookmark,
  Search,
  Check,
  LibraryBig,
  List,
  Database,
  ExternalLink,
  X,
  FileCode2,
  Info,
  GraduationCap,
  Circle,
  CheckCircle2,
  ArrowRight,
  Menu,
  Target,
  Play,
  RotateCcw,
  BookMarked,
  Sidebar,
  Monitor,
  ChevronsUpDown,
  FolderOpen,
  Lightbulb,
  ArrowUpRight,
} from 'lucide-react'
import { Editor } from './Editor'
import { Results, pick } from './Results'
import { Lesson, num, repo } from './Lesson'
import { Tutor } from './Tutor'
import { Selection, revealSource, addSQL } from './Selection'
import './app.css'
import './tutor.css'

const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem('pglab:' + key)) ?? fallback
  } catch {
    return fallback
  }
}
const save = (key, val) => {
  try {
    localStorage.setItem('pglab:' + key, JSON.stringify(val))
  } catch {}
}
function useSave(key, init) {
  const [x, set] = useState(() => read(key, init))
  useEffect(() => save(key, x), [key, x])
  return [x, set]
}
const logMark = (
  <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true">
    <path d="M12 .8a11.5 11.5 0 0 0-3.64 22.4c.57.1.78-.24.78-.55v-2.17c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.95.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.25.45-2.28 1.19-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11.1 11.1 0 0 1 5.76 0c2.2-1.49 3.16-1.18 3.16-1.18.63 1.58.23 2.75.12 3.04.74.8 1.18 1.83 1.18 3.08 0 4.42-2.69 5.39-5.26 5.67.41.36.78 1.06.78 2.14v3.19c0 .31.21.66.79.55A11.5 11.5 0 0 0 12 .8Z" />
  </svg>
)
function SidebarNav({ lessons, l, go, done, marks, search, hide, toggle, progress, onInfo }) {
  const [filter, setFilter] = useState(''),
    [only, setOnly] = useState(false),
    [fold, setFold] = useSave('fold', {})
  const groups = [...new Set(lessons.map((a) => a.group))]
  const items = lessons.filter(
    (a) =>
      (!only || marks.includes(a.id)) &&
      [num(a.id), a.title, a.group, a.en, a.title.replaceAll(' ', '')]
        .join(' ')
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
  )
  const chosen = useRef(),
    scroll = useRef()
  useEffect(() => {
    setFold((prev) => ({ ...prev, [l.group]: false }))
    setOnly(false)
    setFilter('')
  }, [l.id])
  useEffect(() => {
    if (chosen.current && !filter && !only) {
      const box = scroll.current.getBoundingClientRect(),
        row = chosen.current.getBoundingClientRect()
      if (row.top < box.top || row.bottom > box.bottom)
        chosen.current.scrollIntoView({ block: 'center' })
    }
  }, [l.id, hide, fold[l.group], filter, only])
  return (
    <aside className={'side' + (hide ? ' hidden' : '')}>
      <div className="sideTitle">
        <b>课程目录</b>
        <button
          title={only ? '查看全部课程' : '只看收藏'}
          onClick={() => setOnly(!only)}
          className={only ? 'marked' : ''}
        >
          <Bookmark className="bookmark" fill={only ? 'currentColor' : 'none'} />
          {only ? '全部' : '收藏'}
        </button>
        <button className="mobileClose" onClick={toggle} title="收起目录">
          <X />
        </button>
      </div>
      <label className="search">
        <Search size={16} />
        <input
          ref={search}
          value={filter}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && items.length) go(items[0].id, -1)
          }}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="搜索课程…"
          aria-label="搜索课程"
        />
        {filter ? (
          <button title="清空搜索" onClick={() => setFilter('')}>
            <X size={15} />
          </button>
        ) : (
          <kbd>⌘ K</kbd>
        )}
      </label>
      <nav className="catalog overflow" ref={scroll}>
        {groups.map((g) => {
          const group = items.filter((a) => a.group === g)
          if (!group.length) return null
          const closed = fold[g] && !filter && !only
          return (
            <div key={g} className="group">
              <button
                className="groupTitle"
                aria-expanded={!closed}
                onClick={() => {
                  if (!filter && !only) setFold({ ...fold, [g]: !closed })
                }}
              >
                {closed ? <ChevronRight /> : <ChevronDown />}
                {g}
                <small>
                  {group.filter((a) => done.includes(a.id)).length}/{group.length}
                </small>
              </button>
              {!closed &&
                group.map((a) => (
                  <button
                    key={a.id}
                    ref={a.id === l.id ? chosen : null}
                    onClick={() => go(a.id, -1)}
                    className={'course' + (a.id === l.id ? ' current' : '')}
                    title={a.title + ' · ' + a.en}
                    aria-current={a.id === l.id ? 'page' : undefined}
                  >
                    {done.includes(a.id) ? (
                      <CheckCircle2 className="completed" />
                    ) : a.id === l.id ? (
                      <span className="activeDot">
                        <Play size={8} fill="currentColor" />
                      </span>
                    ) : (
                      <Circle className="unstarted" />
                    )}
                    <small>{num(a.id)}</small>
                    <span>{a.title}</span>
                    {marks.includes(a.id) && <Bookmark className="marked" fill="currentColor" />}
                  </button>
                ))}
            </div>
          )
        })}
        {!items.length && (
          <div className="sideEmpty">
            {only && !marks.length
              ? '还没有收藏课程，点击课文旁的书签即可收藏。'
              : '没有找到相关课程'}
            <button
              onClick={() => {
                setOnly(false)
                setFilter('')
              }}
            >
              查看全部课程
            </button>
          </div>
        )}
        <button className="attribution" onClick={onInfo}>
          Postgres by Example · CC BY 4.0
        </button>
      </nav>
      <button className="progress" title="查看学习进度" onClick={progress}>
        <div>
          <GraduationCap size={17} />
          <b>学习进度</b>
          <span>
            {done.length} / {lessons.length}
          </span>
        </div>
        <div className="track">
          <div style={{ width: (done.length / lessons.length) * 100 + '%' }} />
        </div>
      </button>
    </aside>
  )
}
function parseHash(lessons) {
  const m = location.hash.match(/^#(?:lesson\/)?(\d+)(?:\/(\d+))?$/)
  let [id, i] = m ? [+m[1], m[2] ? +m[2] - 1 : -1] : read('where', [1, -1])
  if (!lessons[id - 1]) return [1, -1]
  if (!lessons[id - 1].tasks[i]) i = -1
  return [id, i]
}
function App({ lessons, info }) {
  const [[id, i], setLoc] = useState(() => parseHash(lessons)),
    l = lessons[id - 1],
    t = l.tasks[i]
  const [own, setOwn] = useSave('own', false)
  const key = id + '-' + i + (t && own ? 'solo' : 'guide')
  const defaultSQL = t ? (own ? '-- ' + t.title + '\n\n' : t.solution) : l.example
  const [sql, setSql] = useState(() => read('draft:' + key, defaultSQL))
  const [marks, setMarks] = useSave('marks', []),
    [done, setDone] = useSave('done', []),
    [master, setMaster] = useSave('master', {})
  const [history, setHistory] = useSave('history', [])
  const [data, setData] = useState(null),
    [busy, setBusy] = useState(false),
    [idx, setIdx] = useState(0),
    [view, setView] = useState('result')
  const [status, setStatus] = useState(''),
    [modal, setModal] = useState(''),
    [focus, setFocus] = useState(false)
  const [hide, setHide] = useState(innerWidth <= 1080),
    [split, setSplit] = useSave('split', 55)
  const token = useRef(0),
    timer = useRef(),
    editorBox = useRef(),
    search = useRef(),
    override = useRef(null),
    busyRef = useRef(false)
  const [chat, setChat] = useSave('chat-open-v2', innerWidth >= 1150)
  const [peek, setPeek] = useState(false)
  const [viewport, setViewport] = useState(innerWidth)
  const [pane, setPane] = useSave('chat-width', 0)
  const tutor = useRef()
  const overlay = chat && viewport > 1080 && viewport < 1570
  const collapsed = overlay ? !peek : hide
  function toggleNav() {
    if (focus) setFocus(false)
    if (overlay) setPeek(!peek)
    else setHide(focus ? false : !hide)
  }
  function openTutor(quote, explain = false) {
    setModal('')
    setChat(true)
    setPeek(false)
    if (viewport <= 1080) setHide(true)
    tutor.current?.compose(
      quote?.kind === 'result' ? { ...quote, runId: data?.runId } : quote,
      explain,
    )
  }
  function locate(s) {
    if (s.kind === 'answer' || !lessons[s.lessonId - 1]) return
    if (s.kind === 'result') {
      if (
        s.lessonId !== id ||
        s.taskIndex !== i ||
        !data ||
        (s.runId && s.runId !== data.runId) ||
        (s.resultIndex >= 0 && !data.results[s.resultIndex]) ||
        (s.resultIndex === -1 && !data.issue)
      )
        return toast('本次运行已切换，可在引用预览中查看历史结果')
      setView(s.locator === 'tables' ? 'tables' : 'result')
      if (Number.isInteger(s.resultIndex)) setIdx(s.resultIndex)
    } else go(s.lessonId, s.taskIndex ?? -1)
    if (viewport <= 1080) setChat(false)
    setTimeout(() => revealSource(s, toast), 140)
  }
  function insert(code) {
    if (viewport <= 1080) setChat(false)
    addSQL(code, toast)
  }
  useEffect(() => {
    const update = () => setViewport(innerWidth)
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  const [tip, setTip] = useState('')
  const [comparison, setComparison] = useState(null)
  const book = marks.includes(id),
    finished = done.includes(id),
    tasksDone = l.tasks.map((_, j) => Boolean(master[id + '-' + j]))
  function toast(text) {
    setStatus(text)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setStatus(''), 2300)
  }
  async function copy(s, hint = '已复制') {
    try {
      await navigator.clipboard.writeText(s)
      toast(hint)
    } catch {
      setTip(s)
      setModal('copy')
    }
  }
  function change(s) {
    setSql(s)
    save('draft:' + key, s)
  }
  function go(next, k = -1) {
    if (next < 1 || next > lessons.length) return
    setFocus(false)
    setPeek(false)
    setModal('')
    if (innerWidth <= 1080) setHide(true)
    const nextHash = '#lesson/' + next + (k >= 0 ? '/' + (k + 1) : '')
    if (location.hash !== nextHash) window.history.pushState(null, '', nextHash)
    if (next !== id || i !== k) {
      token.current++
      setLoc([next, k])
      if (innerWidth <= 760) window.scrollTo(0, 0)
    }
  }
  async function run(text = sql, selected = false, auto = false) {
    if (busyRef.current && !auto) return
    const n = ++token.current
    setView('result')
    setComparison(null)
    setBusy(true)
    busyRef.current = true
    try {
      const d = await query(l, i, text)
      if (n !== token.current) return
      const payload = { ...d, id, sql: text, selected, runId: crypto.randomUUID() }
      setData(payload)
      setIdx(pick(payload))
      if (t && !selected && text.trim() !== t.solution.trim() && !d.issue) {
        if (t.errorCode) setComparison('这道题需要触发 ' + t.errorCode + '，本次执行未触发。')
        else if (
          ![2, 13, 14, 22, 23, 41, 43, 44, 45, 50, 51, 53, 54, 56].includes(id) &&
          !(id === 1 && i === 1)
        ) {
          const onlyRows = (x) => x.results.filter((r) => r.fields.length).map((r) => r.rows)
          const mine = onlyRows(d)
          query(l, i, t.solution)
            .then((other) => {
              if (n !== token.current || other.issue || !other.results) return
              const ref = onlyRows(other)
              if (!ref.length || other.results.some((r) => r.count > 500)) return
              if (JSON.stringify(mine) === JSON.stringify(ref))
                setComparison('返回的数据与参考结果一致。')
              else setComparison('本次结果和参考结果有差异。请检查返回值、行序和结果组数。')
            })
            .catch(() => {})
        }
      }
      if (!auto) {
        if (innerWidth <= 760)
          editorBox.current
            ?.querySelector('.results')
            ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
        const h = {
          id,
          i,
          name: t?.title || l.title,
          sql: text,
          time: new Date().toLocaleString('zh-CN', {
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          }),
          status: d.issue ? d.issue.code || '报错' : d.ms + ' ms',
        }
        setHistory((prev) =>
          [h, ...prev.filter((item) => item.sql !== text || item.id !== id || item.i !== i)].slice(
            0,
            24,
          ),
        )
      }
    } catch (e) {
      if (n === token.current) {
        setData({
          issue: {
            phase: '连接练习库',
            message:
              !__PAGES__ && e.message === 'Failed to fetch'
                ? '服务未连接，请重新打开「启动练习.command」。'
                : e.message,
          },
          id,
          results: [],
          sql: text,
        })
        setIdx(-1)
      }
    } finally {
      if (n === token.current) {
        busyRef.current = false
        setBusy(false)
      }
    }
  }
  useEffect(() => {
    const restore = override.current
    override.current = null
    const text = restore ?? read('draft:' + key, defaultSQL)
    setSql(text)
    save('where', [id, i])
    setView('result')
    setBusy(false)
    busyRef.current = false
    setData(null)
    setIdx(0)
    token.current++
    document.title = num(id) + ' · ' + l.title + ' | Postgres Lab'
    if (!t && text === l.example) run(text, false, true)
    if (restore !== null) save('draft:' + key, restore)
    if (innerWidth <= 760 && !restore) window.scrollTo(0, 0)
  }, [key])
  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape') {
        if (modal) setModal('')
        else if (peek) setPeek(false)
        else if (chat && innerWidth <= 1080) setChat(false)
        else if (focus) setFocus(false)
        else if (innerWidth <= 1080) setHide(true)
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setHide(false)
        setPeek(true)
        setFocus(false)
        setModal('')
        setTimeout(() => search.current?.focus(), 50)
      }
    }
    const media = window.matchMedia('(max-width:1080px)')
    const changeSize = (e) => setHide(e.matches)
    media.addEventListener('change', changeSize)
    const back = () => {
      setLoc(parseHash(lessons))
      setModal('')
      setFocus(false)
    }
    document.addEventListener('keydown', handler)
    window.addEventListener('popstate', back)
    return () => {
      media.removeEventListener('change', changeSize)
      document.removeEventListener('keydown', handler)
      window.removeEventListener('popstate', back)
    }
  }, [focus, modal, chat, peek])
  function restore(h) {
    if (h.id === id && h.i === i) {
      change(h.sql)
      setData(null)
      setView('result')
    } else {
      override.current = h.sql
      go(h.id, h.i)
    }
    toast('已载入历史 SQL')
  }
  function toggleDone(next = false) {
    const val = next || !finished
    setDone((prev) => (val ? [...new Set([...prev, id])] : prev.filter((n) => n !== id)))
    toast(val ? '已完成第 ' + num(id) + ' 课' : '已取消完成标记')
    if (next) {
      if (id < 57) go(id + 1, -1)
      else setModal('progress')
    }
  }
  function drag(e) {
    e.preventDefault()
    const rect = editorBox.current.getBoundingClientRect()
    const move = (e) =>
      setSplit(Math.min(73, Math.max(30, ((e.clientY - rect.top) / rect.height) * 100)))
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      document.body.classList.remove('dragging')
    }
    document.body.classList.add('dragging')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
  }
  const expected = !!t?.errorCode && data?.issue?.code === t.errorCode
  const report = {
    ran: !!data && data.sql === sql,
    ok: !data?.issue || expected,
    ref: t && sql.trim() === t.solution.trim(),
    comparison,
  }
  const openInfo = () => setModal('info')
  return (
    <div
      className={
        'shell' +
        (collapsed ? ' narrow' : '') +
        (focus ? ' focus' : '') +
        (chat ? ' withTutor' : '') +
        (overlay ? ' navOverlay' : '')
      }
      style={pane ? { '--chat-width': pane + 'px' } : {}}
    >
      <header className="header">
        <button className="brand" onClick={() => go(1)}>
          <img alt="" src="./logo.svg" />
          Postgres <span>Lab</span>
        </button>
        <div className="crumbs">
          <button
            title={collapsed || focus ? '展开课程目录' : '收起课程目录'}
            className="tog"
            onClick={toggleNav}
          >
            <PanelLeft size={19} />
            {overlay && <span>目录</span>}
          </button>
          <i />
          <button className="level" onClick={openInfo}>
            PostgreSQL 实战教程
          </button>
          <ChevronRight />
          <span>{l.group}</span>
          <ChevronRight />
          <strong>第 {num(id)} 课</strong>
        </div>
        <div className="headerActions">
          <button className="online" onClick={openInfo}>
            <span />
            PostgreSQL {info.version}
          </button>
          <i />
          <a
            href="https://github.com/baofengs/postgres-lab"
            title="GitHub · Postgres Lab"
            target="_blank"
            rel="noreferrer"
          >
            {logMark}
          </a>
          <button
            className="assistant"
            aria-expanded={chat}
            title={chat ? '收起助手' : '打开助手'}
            onClick={() => {
              setChat(!chat)
              setPeek(false)
            }}
          >
            <Sparkles size={17} />
            AI 学习助手
          </button>
        </div>
      </header>
      {!focus && (
        <SidebarNav
          {...{ lessons, l, go, done, marks, search, hide: collapsed }}
          toggle={toggleNav}
          progress={() => setModal('progress')}
          onInfo={openInfo}
        />
      )}
      {!collapsed && !focus && <div className="shade sideShade" onClick={toggleNav} />}
      <main className="main">
        {!focus && (
          <Lesson
            {...{
              lesson: l,
              index: i,
              go,
              book,
              tasksDone,
              done: finished,
              toggleDone,
              report,
              own,
              setOwn,
              openInfo,
            }}
            toggleBook={() => {
              setMarks(book ? marks.filter((n) => n !== id) : [...marks, id])
              toast(book ? '已取消收藏' : '已加入收藏')
            }}
            toggleTask={() => {
              const m = { ...master, [id + '-' + i]: !tasksDone[i] }
              setMaster(m)
              if (l.tasks.every((_, j) => m[id + '-' + j]) && !finished) toggleDone()
            }}
            fill={() => {
              change(t.solution)
              toast('已载入参考 SQL')
            }}
            ask={() => openTutor(undefined, true)}
          />
        )}
        <div className="workspace" ref={editorBox} style={{ '--ratio': split + '%' }}>
          <Editor
            key={key}
            {...{
              value: sql,
              onChange: change,
              run,
              busy,
              expanded: focus,
              copy,
              toast,
              mode: !!t,
              openInfo,
            }}
            reset={() => {
              if (sql === defaultSQL) {
                toast('当前已是初始代码')
                return
              }
              setModal('reset')
            }}
            expand={() => setFocus(!focus)}
          />
          <div
            className="resize"
            onPointerDown={drag}
            onDoubleClick={() => setSplit(55)}
            title="拖动调整编辑器高度，双击恢复"
          >
            <span />
          </div>
          <Results
            {...{
              data,
              idx,
              setIdx,
              view,
              setView,
              history,
              restore,
              copy,
              busy,
              expected,
              lesson: l,
            }}
            run={() => run()}
            ask={() => openTutor(undefined, true)}
            stale={data && data.sql !== sql && !data.selected}
          />
        </div>
      </main>
      {!!modal && <div className="shade" onClick={() => setModal('')} />}
      <Selection lesson={l} taskIndex={i} idx={idx} view={view} onPick={openTutor} />
      {chat && viewport <= 1080 && <div className="agent-shade" onClick={() => setChat(false)} />}
      <Tutor
        ref={tutor}
        {...{
          lessons,
          lesson: l,
          taskIndex: i,
          sql,
          data,
          idx,
          go,
          copy,
          toast,
          locate,
          insert,
          setPane,
          open: chat,
        }}
        close={() => setChat(false)}
      />
      {modal && (
        <div className="modal" role="dialog" aria-modal="true">
          <button title="关闭" className="close" onClick={() => setModal('')}>
            <X size={19} />
          </button>
          {modal === 'info' ? (
            <>
              <h2>练习环境</h2>
              <p>
                {__PAGES__ ? '浏览器内运行的 PGlite · PostgreSQL' : '本机 PostgreSQL'}{' '}
                {info.version} ·
                每次运行都会创建独立的临时库。可以放心改表，运行结束后会自动清理。草稿、最近 24
                次运行和学习进度保存在当前浏览器。每组最多展示 500 行，较大结果会截断。
              </p>
              <p>
                按 ⌘ Enter 或 Ctrl Enter
                运行全部代码。选中部分代码时只执行选中内容，需要的建表和写入语句请一同选中。
              </p>
              <h3>第 {num(id)} 课 · 初始化脚本</h3>
              <p>
                {t ? '练习会预先执行本课的准备脚本和原始示例。' : '示例只预先执行下方准备脚本。'}
              </p>
              <pre>
                {[l.setup, t ? l.example : ''].filter(Boolean).join('\n\n') || '本课从空库开始。'}
              </pre>
              <p>
                支持课程中的 psql 查看命令与虚拟文件。
                {__PAGES__
                  ? '第 46、49 课以已提交的数据快照演示双会话读取。第 54 课用临时表演示水果表的备份和还原。要操作双连接、pg_dump 与 pg_restore，可下载本机版。'
                  : '第 46、49 课用 -- @A 和 -- @B 切换连接。第 54 课用 -- @dump、-- @list、-- @restore、-- @schema 操作临时备份。'}
                第 55 课的演示角色由环境准备。
              </p>
              <small>
                改编自{' '}
                <a href={repo} target="_blank" rel="noreferrer">
                  Dariush Abbasi · Postgres by Example
                </a>
                （ffde0d3），采用{' '}
                <a
                  href="https://creativecommons.org/licenses/by/4.0/"
                  target="_blank"
                  rel="noreferrer"
                >
                  CC BY 4.0
                </a>
                。本版翻译、重写讲解与 SQL，拆分练习并补充测试数据和答案。
              </small>
            </>
          ) : modal === 'progress' ? (
            <>
              <h2>学习进度</h2>
              <p>
                已完成 {done.length} / 57 课，已标记掌握{' '}
                {Object.values(master).filter(Boolean).length} /{' '}
                {lessons.reduce((sum, a) => sum + a.tasks.length, 0)} 题。
              </p>
              <div className="overview">
                {lessons.map((a) => (
                  <button
                    key={a.id}
                    className={done.includes(a.id) ? 'filled' : a.id === id ? 'here' : ''}
                    title={a.title}
                    onClick={() => go(a.id)}
                  >
                    {num(a.id)}
                  </button>
                ))}
              </div>
              <button
                className="primary"
                onClick={() => {
                  toggleDone()
                  setModal('')
                }}
              >
                {finished ? '将本课改为未完成' : '标记本课已完成'}
              </button>
            </>
          ) : modal === 'reset' ? (
            <>
              <h2>重置当前代码？</h2>
              <p>会恢复当前脚本的初始内容。你的学习进度和运行历史都会保留。</p>
              <div className="confirm">
                <button className="secondary" onClick={() => setModal('')}>
                  取消
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    change(defaultSQL)
                    setData(null)
                    setModal('')
                    toast('已重置代码')
                  }}
                >
                  重置代码
                </button>
              </div>
            </>
          ) : (
            <>
              <h2>手动复制</h2>
              <textarea readOnly value={tip} autoFocus onFocus={(e) => e.target.select()} />
            </>
          )}
        </div>
      )}
      {status && (
        <div className="toast" role="status">
          <CheckCircle2 size={17} />
          {status}
        </div>
      )}
    </div>
  )
}
const root = createRoot(document.getElementById('root'))
Promise.all([
  fetch(__PAGES__ ? __LESSONS__ : './lessons.json').then((r) => r.json()),
  __PAGES__ ? { version: '19.0' } : fetch('/api/info').then((r) => r.json()),
])
  .then(([lessons, info]) => root.render(<App lessons={lessons} info={info} />))
  .catch(() => root.render(<p>课程载入失败，请检查连接后刷新页面。</p>))
