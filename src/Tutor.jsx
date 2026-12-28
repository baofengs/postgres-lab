import React, { forwardRef, useState, useEffect, useRef, useImperativeHandle, useMemo } from 'react'
import {
  Sparkles,
  X,
  BookOpen,
  ArrowUpRight,
  Check,
  Search,
  Plus,
  History,
  Settings2,
  ArrowUp,
  Square,
  RotateCw,
  Trash2,
  Copy,
  ChevronDown,
  CodeXml,
  Table2,
  Lightbulb,
  Layers,
  AlertCircle,
  MessageSquare,
  Quote,
  ArrowDown,
  TextQuote,
  ScanSearch,
  ClipboardCopy,
  BookOpenCheck,
  Eye,
  Globe,
  LoaderCircle,
  ArrowRight,
} from 'lucide-react'
import { ModelSettings } from './ModelSettings'
import { Answer, Citation, summary } from './Answer'
import { buildGuide, localAnswer } from './guide.mjs'
import { agentRequest, streamReply, snippet, readChat, cacheChat, pages } from './chat.mjs'

export const inline = (s) =>
  String(s ?? '')
    .split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g)
    .map((p, i) =>
      p.startsWith('`') ? (
        <code key={i}>{p.slice(1, -1)}</code>
      ) : p.startsWith('**') ? (
        <strong key={i}>{p.slice(2, -2)}</strong>
      ) : (
        p
      ),
    )
const newThread = () => ({ id: crypto.randomUUID(), turns: [] })
const two = (n) => String(n).padStart(2, '0')
const labels = { lesson: '课文', result: '结果', sql: 'SQL', question: '问题', answer: '引用' }
function Quoted({ items, tools, remove }) {
  return (
    <div className="quote-stack">
      {items.map((s, j) => (
        <div className="attached" key={j}>
          <Citation items={[s]} tools={tools} card>
            <span>
              <strong>{s.title || labels[s.kind]}</strong>
              <span>{summary(s.text, 90)}</span>
            </span>
          </Citation>
          {remove && (
            <button onClick={() => remove(j)} title="移除引用">
              <X size={14} />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
function Reply({ turn: t, last, busy, tools, copy, retry }) {
  const refs = t.sources || []
  const used = refs.filter((s) =>
    new RegExp('(?:\\[|【|[,，、 ]+)' + s.id + '(?:\\]|】|[,，、 ])', 'i').test(t.content),
  )
  return (
    <article className="turn">
      <div className="ask-block">
        {t.quotes?.length > 0 && <Quoted items={t.quotes} tools={tools} />}
        <div className="question-text">{t.question}</div>
      </div>
      <div className="model-label">
        <span className={'response-icon' + (t.loading ? ' pulse' : '')}>
          {t.online ? <Sparkles /> : <BookOpen />}
        </span>
        <b>{t.label}</b>
        <small>第 {two(t.lessonId)} 课</small>
        {t.trimmed && <small title="按照模型窗口裁剪过长的引用、历史或运行数据">已精简</small>}
      </div>
      {!!t.content && <Answer text={t.content} sources={refs} tools={tools} />}
      {t.loading && (
        <div className="wait-chat">
          <LoaderCircle size={14} className="spin" />
          {t.retrying ? '正在压缩上下文并重试…' : t.content ? '正在回答…' : '正在思考…'}
        </div>
      )}
      {t.error && (
        <div className="chat-err" role="alert">
          <AlertCircle size={16} />
          {t.error}
        </div>
      )}
      {!t.loading && (
        <>
          {!!refs.length && (
            <details className="refs">
              <summary>
                <BookOpen size={14} />
                {used.length ? '引用原文' : '相关资料'} · {used.length || refs.length}
                <ChevronDown />
              </summary>
              <Quoted items={used.length ? used : refs} tools={tools} />
            </details>
          )}
          <div className="reply-actions">
            {t.content && (
              <button
                onClick={() =>
                  copy(
                    t.content.replace(/\[(S\d+)\]/g, (_, id) => {
                      const s = refs.find((r) => r.id === id)
                      return s ? '（' + s.title + '）' : ''
                    }),
                  )
                }
              >
                <Copy />
                复制回答
              </button>
            )}
            {last && (
              <button disabled={busy} onClick={() => retry(t)}>
                <RotateCw />
                {t.error ? '重试' : '重新回答'}
              </button>
            )}
            {t.content && (
              <button
                onClick={() =>
                  tools.attach({
                    kind: 'answer',
                    lessonId: t.lessonId,
                    taskIndex: t.taskIndex,
                    title: '助手回复',
                    text: t.content,
                  })
                }
              >
                <Quote />
                追问
              </button>
            )}
          </div>
        </>
      )}
    </article>
  )
}
const selectedModelKey = pages
  ? 'pglab:selected-model:' + new URL('.', location.href).pathname
  : 'pglab:selected-model'

export const Tutor = forwardRef(function Tutor(
  { open, close, lesson, lessons, sql, data, idx, taskIndex, copy, toast, locate, insert, setPane },
  ref,
) {
  const [profiles, setProfiles] = useState([]),
    [chosen, setChosen] = useState(''),
    [profileError, setProfileError] = useState('')
  const [draft, setDraft] = useState(''),
    [quotes, setQuotes] = useState([]),
    [include, setInclude] = useState(true)
  const [threads, setThreads] = useState(() => {
    const all = readChat()
    return all.length ? all : [newThread()]
  })
  const [layer, setLayer] = useState(''),
    [query, setQuery] = useState(''),
    [busy, setBusy] = useState(false),
    [jump, setJump] = useState(false)
  const [modelQuery, setModelQuery] = useState('')
  const input = useRef(),
    feed = useRef(),
    cancel = useRef(),
    stick = useRef(true),
    panel = useRef(),
    preview = useRef()
  const task = lesson.tasks[taskIndex],
    current = threads[0],
    turns = current.turns,
    profile = profiles.find((p) => p.id === chosen)
  const edited = !!data && data.sql !== sql && !data.selected
  const brief = profile?.name || '课内检索'
  function updateProfiles(list, id) {
    setProfiles(list)
    setChosen(id || '')
    setProfileError('')
    try {
      if (pages && !list.some((p) => p.id === id && p.persist))
        localStorage.removeItem(selectedModelKey)
      else localStorage.setItem(selectedModelKey, id || '')
    } catch {}
  }
  function load() {
    agentRequest('profiles', {})
      .then(({ profiles: list, warning }) => {
        setProfiles(list)
        setProfileError(warning || '')
        let saved
        try {
          saved = localStorage.getItem(selectedModelKey)
        } catch {}
        setChosen(list.some((p) => p.id === saved && (!pages || p.persist)) ? saved : '')
      })
      .catch((e) => setProfileError(e.message))
  }
  useEffect(() => {
    load()
    return () => cancel.current?.abort()
  }, [])
  useEffect(() => {
    if (!busy) cacheChat(threads)
  }, [threads, busy])
  useEffect(() => {
    if (!open) setLayer('')
  }, [open])
  useEffect(() => {
    if (layer !== 'models') setModelQuery('')
    if (layer !== 'history') setQuery('')
    const key = (e) => {
      if (e.key === 'Escape' && layer && layer !== 'settings') {
        setLayer('')
        e.stopPropagation()
      }
    }
    const outside = (e) => {
      if (layer === 'models' && !e.target.closest('.model-fly,.choose-model')) setLayer('')
    }
    document.addEventListener('keydown', key, true)
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('keydown', key, true)
      document.removeEventListener('pointerdown', outside)
    }
  }, [layer])
  useEffect(() => {
    if (stick.current && feed.current) feed.current.scrollTop = feed.current.scrollHeight
  }, [turns, open, layer])
  useEffect(() => {
    const el = input.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.max(61, Math.min(140, el.scrollHeight)) + 'px'
  }, [draft, open, layer])
  function focus() {
    setTimeout(() => input.current?.focus({ preventScroll: true }), 35)
  }
  function attach(q) {
    if (!q?.text?.trim()) return
    const item = {
      ...q,
      text: snippet(q.text.trim()),
      title: String(q.title || '选中内容').slice(0, 60),
    }
    if (
      quotes.some(
        (x) =>
          x.text === item.text &&
          (x.kind !== 'result' ||
            (x.resultIndex === item.resultIndex &&
              x.runId === item.runId &&
              x.anchor === item.anchor)),
      )
    ) {
      toast('这段内容已经在提问里')
      return
    }
    if (quotes.length >= 8) {
      toast('一次最多引用 8 段，请先移除部分引用')
      return
    }
    if (q.text.length > 12000) toast('这段较长，已保留开头和结尾，发送前可预览')
    setQuotes((prev) => [...prev, item])
    setLayer('')
    focus()
  }
  function compose(q, explain = false) {
    setLayer('')
    if (q) attach(q)
    if (explain)
      setDraft(
        (prev) => prev || (q ? '解释选中的内容' : '为什么会报错？请结合我的 SQL，指出原因和改法。'),
      )
    focus()
  }
  useImperativeHandle(ref, () => ({ compose }))
  const tools = { attach, insert, locate, copy, lessons }
  const hist = useMemo(
    () =>
      turns
        .filter(
          (t) => t.content && !t.error && !t.loading && (!profile || t.profileId === profile.id),
        )
        .slice(-12)
        .flatMap((t) => [
          { role: 'user', content: t.question },
          { role: 'assistant', content: t.content },
        ]),
    [turns, profile?.id],
  )
  function args(question, q, prev) {
    return {
      lessons,
      lesson,
      taskIndex,
      sql,
      data,
      idx,
      question,
      quotes: q,
      history: prev,
      contextSize: profile?.contextSize || 16384,
      includeContext: profile ? include : true,
    }
  }
  function updateTurn(id, patch) {
    setThreads((prev) =>
      prev.map((th, i) =>
        i ? th : { ...th, turns: th.turns.map((t) => (t.id === id ? { ...t, ...patch } : t)) },
      ),
    )
  }
  async function send(value = draft, again = null) {
    const selected = again?.quotes || quotes
    const question = value.trim() || (selected.length ? '解释选中的内容' : '')
    if (!question || busy || cancel.current) return
    if (again && (again.lessonId !== lesson.id || again.taskIndex !== taskIndex)) {
      setDraft(question)
      setQuotes(selected)
      toast('已切换课程，请确认当前资料后再发送')
      focus()
      return
    }
    const previous =
      again && !again.error && again.profileId === profile?.id ? hist.slice(0, -2) : hist
    const options = args(question, selected, previous)
    const turn = {
      id: crypto.randomUUID(),
      question,
      quotes: selected,
      lessonId: lesson.id,
      taskIndex,
      online: !!profile,
      profileId: profile?.id,
      label: brief,
      content: '',
      sources: [],
      loading: true,
    }
    stick.current = true
    setJump(false)
    setLayer('')
    if (!again) {
      setDraft('')
      setQuotes([])
    }
    setThreads((prev) => [
      {
        ...prev[0],
        turns: [...(again ? prev[0].turns.slice(0, -1) : prev[0].turns), turn].slice(-60),
      },
      ...prev.slice(1),
    ])
    const controller = new AbortController()
    cancel.current = controller
    setBusy(true)
    const patch = (values) => updateTurn(turn.id, values)
    try {
      if (!profile) {
        const local = localAnswer(options)
        patch({
          ...local,
          trimmed: local.trimmed || selected.some((q) => q.text.includes('…已截取首尾…')),
        })
      } else {
        const answer = async (compact) => {
          const guide = buildGuide({ ...options, compact })
          patch({
            sources: guide.sources,
            trimmed: guide.trimmed || compact,
            content: '',
            retrying: compact,
          })
          return streamReply(profile.id, guide, controller.signal, (content) =>
            patch({ content, retrying: false }),
          )
        }
        try {
          await answer(false)
        } catch (e) {
          if (e.code !== 'context_length' || controller.signal.aborted) throw e
          await answer(true)
        }
      }
    } catch (e) {
      patch({
        error: controller.signal.aborted
          ? '已停止生成。'
          : !pages && e.message === 'Failed to fetch'
            ? '本地服务未连接，请检查启动器。'
            : e.message,
      })
    } finally {
      patch({ loading: false })
      cancel.current = null
      setBusy(false)
    }
  }
  function choose(p) {
    if (busy) return
    updateProfiles(profiles, p?.id)
    setLayer('')
    focus()
  }
  function create() {
    if (busy) return
    setThreads((prev) => (prev[0].turns.length ? [newThread(), ...prev].slice(0, 20) : prev))
    setQuotes([])
    setDraft('')
    setLayer('')
    stick.current = true
    focus()
  }
  function loadThread(thread) {
    setThreads((prev) => [thread, ...prev.filter((m) => m.id !== thread.id && m.turns.length)])
    stick.current = true
    setQuotes([])
    setDraft('')
    setLayer('')
    focus()
  }
  function resize(e) {
    e.preventDefault()
    const move = (e) => setPane(Math.max(335, Math.min(580, innerWidth - e.clientX)))
    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      document.body.style.removeProperty('user-select')
    }
    document.body.style.userSelect = 'none'
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
  }
  function paste(e) {
    const text = e.clipboardData.getData('text/plain')
    if (text.length < 1000 && text.length + draft.length <= 6000) return
    e.preventDefault()
    attach({
      text,
      title: '粘贴的内容 · ' + text.length + ' 字',
      kind: 'question',
      lessonId: lesson.id,
      taskIndex,
    })
  }
  const presets = quotes.length
    ? [
        [Quote, '解释选中的内容'],
        [Lightbulb, '结合选中内容给我一个例子'],
      ]
    : [
        [CodeXml, '解释这段 SQL'],
        [data?.issue ? AlertCircle : Table2, data?.issue ? '为什么会报错？' : '如何解读练习结果？'],
        [
          Lightbulb,
          task
            ? '给我一点解题思路'
            : lesson.id === 1
              ? '为什么可以不写 FROM？'
              : lesson.id === 46
                ? '为什么两次查询结果不同？'
                : '本课的关键知识点是什么？',
        ],
      ]
  const prompt = () =>
    buildGuide(args(draft || (quotes.length ? '解释选中的内容' : '请讲解这节课。'), quotes, hist))
  const guide = layer === 'context' ? prompt() : null
  const modelRows = profiles.filter((p) =>
    [p.name, p.model, p.baseUrl].join(' ').toLowerCase().includes(modelQuery.toLowerCase()),
  )
  const matches = threads.filter(
    (th) =>
      th.turns.length &&
      th.turns.some((t) =>
        (t.question + ' ' + t.content).toLowerCase().includes(query.trim().toLowerCase()),
      ),
  )
  const onScroll = () => {
    const el = feed.current
    if (el) {
      stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 55
      setJump(!stick.current)
    }
  }
  if (!open) return null
  return (
    <aside className="guide-panel" aria-label="AI 学习助手" ref={panel}>
      <div
        className="guide-drag"
        title="拖动调整助手宽度，双击复原"
        onPointerDown={resize}
        onDoubleClick={() => setPane(0)}
      />
      <header className="guide-top">
        <span className="agent-star">
          <Sparkles size={17} />
        </span>
        <b>AI 学习助手</b>
        <button onClick={create} disabled={busy} title="新对话" aria-label="新对话">
          <Plus />
        </button>
        <button
          className={layer === 'history' ? 'on' : ''}
          onClick={() => setLayer(layer === 'history' ? '' : 'history')}
          disabled={busy}
          title="搜索历史对话"
          aria-label="搜索历史对话"
        >
          <History />
        </button>
        <button
          onClick={() => setLayer('settings')}
          title="模型设置"
          aria-label="模型设置"
          disabled={busy}
        >
          <Settings2 />
        </button>
        <button onClick={close} title="收起助手" aria-label="收起助手">
          <X />
        </button>
      </header>
      <div ref={feed} onScroll={onScroll} className="guide-feed overflow">
        {!turns.length ? (
          <div className="guide-hello">
            <div className="topic">
              <BookOpen />第 {two(lesson.id)} 课<span>/</span>
              <b>{task?.title || lesson.title}</b>
            </div>
            <h2>想了解哪一部分？</h2>
            <p>选中课文、SQL 或查询结果，点「添加到聊天」就能带着原文提问。</p>
            <div className="guide-prompts">
              {presets.map(([Icon, s]) => (
                <button
                  key={s}
                  onClick={() => {
                    setDraft(s)
                    focus()
                  }}
                >
                  <Icon />
                  {s}
                  <ArrowUpRight />
                </button>
              ))}
            </div>
            {!profiles.length && (
              <button className="connect-model" onClick={() => setLayer('settings')}>
                <span>
                  <Sparkles />
                </span>
                <div>
                  <strong>接入你的 AI 模型</strong>
                  <small>填写网关地址、模型名和 API Key</small>
                </div>
                <ArrowRight />
              </button>
            )}
          </div>
        ) : (
          turns.map((t, j) => (
            <Reply
              key={t.id}
              turn={t}
              last={j === turns.length - 1}
              busy={busy}
              tools={tools}
              copy={copy}
              retry={(turn) => send(turn.question, turn)}
            />
          ))
        )}
      </div>
      <div className="compose-area">
        {jump && (
          <button
            title="跳到最新消息"
            className="latest"
            onClick={() => {
              feed.current.scrollTop = feed.current.scrollHeight
              stick.current = true
              setJump(false)
            }}
          >
            <ArrowDown size={15} />
          </button>
        )}
        {profileError && (
          <div className="chat-err">
            {profileError}
            <button onClick={load}>重新连接</button>
          </div>
        )}
        <div className="context-switch">
          <button onClick={() => setLayer('context')} title="查看将发送的内容">
            <Layers size={14} />
            {profile && !include
              ? '仅问题和引用'
              : '第 ' +
                two(lesson.id) +
                ' 课 · ' +
                (data?.issue
                  ? 'SQL 与报错'
                  : data
                    ? edited
                      ? 'SQL 与上次结果'
                      : 'SQL 与结果'
                    : '当前 SQL')}
            <Eye size={14} />
          </button>
          {quotes.length > 0 ? (
            <button onClick={() => setQuotes([])}>清除引用</button>
          ) : (
            <button
              onClick={() =>
                attach({
                  kind: 'sql',
                  text: sql,
                  title: '当前 SQL',
                  lessonId: lesson.id,
                  taskIndex,
                })
              }
              title="引用编辑器内容"
            >
              <Plus size={13} />
              SQL
            </button>
          )}
        </div>
        <div className="compose-box">
          {!!quotes.length && (
            <Quoted
              items={quotes}
              tools={tools}
              remove={(j) => setQuotes((q) => q.filter((_, i) => i !== j))}
            />
          )}
          <textarea
            ref={input}
            value={draft}
            maxLength={6000}
            onChange={(e) => setDraft(e.target.value)}
            onPaste={paste}
            rows="2"
            aria-label="提问"
            placeholder={
              quotes.length
                ? '想问这段内容的什么问题？'
                : profile
                  ? '输入问题，Shift + Enter 换行…'
                  : '搜索课程知识，或选择模型提问…'
            }
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                e.keyCode !== 229
              ) {
                e.preventDefault()
                send()
              }
            }}
          />
          <div className="composer-tools">
            <button
              className="choose-model"
              aria-label="选择模型"
              disabled={busy}
              onClick={() => setLayer(layer === 'models' ? '' : 'models')}
            >
              {profile ? <Sparkles /> : <ScanSearch />}
              <span>{brief}</span>
              <ChevronDown />
            </button>
            <button
              className="transfer"
              title="复制问题和上下文给 Codex"
              aria-label="复制给 Codex"
              onClick={() =>
                copy(
                  prompt()
                    .messages.filter((m) => m.role !== 'system')
                    .map((m) => m.content)
                    .join('\n\n'),
                  '已复制，可以粘贴到 Codex 对话',
                )
              }
            >
              <ClipboardCopy size={16} />
            </button>
            {busy ? (
              <button
                className="send-chat"
                onClick={() => cancel.current?.abort()}
                aria-label="停止生成"
              >
                <Square fill="currentColor" size={14} />
              </button>
            ) : (
              <button
                className="send-chat"
                disabled={!draft.trim() && !quotes.length}
                onClick={() => send()}
                title="发送 · Enter"
                aria-label="发送"
              >
                <ArrowUp size={19} />
              </button>
            )}
          </div>
          {layer === 'models' && (
            <div className="model-fly">
              {profiles.length > 2 && (
                <label>
                  <Search size={15} />
                  <input
                    autoFocus
                    placeholder="搜索模型或网关"
                    value={modelQuery}
                    onChange={(e) => setModelQuery(e.target.value)}
                  />
                </label>
              )}
              <div className="model-list overflow">
                <button onClick={() => choose(null)}>
                  <ScanSearch />
                  <span>
                    课内检索<small>本机查找 57 课，不发送到模型</small>
                  </span>
                  {!profile && <Check />}
                </button>
                {modelRows.map((p) => (
                  <button key={p.id} onClick={() => choose(p)}>
                    <Sparkles />
                    <span>
                      {p.name}
                      <small>
                        {p.model} · {new URL(p.baseUrl).host}
                      </small>
                    </span>
                    {chosen === p.id && <Check />}
                  </button>
                ))}
              </div>
              <button onClick={() => setLayer('settings')}>
                <Settings2 />
                管理模型与网关
              </button>
            </div>
          )}
        </div>
        <footer>
          {profile
            ? '发送至 ' + new URL(profile.baseUrl).host + ' · ' + profile.model
            : '当前仅在本机检索课程'}
          <button disabled={busy} onClick={() => setLayer('settings')}>
            {profile ? '配置' : '配置模型'}
          </button>
        </footer>
      </div>
      {layer === 'history' && (
        <section className="guide-sub">
          <header>
            <b>历史对话</b>
            <button title="关闭历史" onClick={() => setLayer('')}>
              <X size={17} />
            </button>
          </header>
          <label>
            <Search size={16} />
            <input
              value={query}
              autoFocus
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索问题和回答"
            />
          </label>
          <div className="overflow">
            {matches.map((th) => (
              <div key={th.id} className={'thread-row' + (th.id === current.id ? ' current' : '')}>
                <button onClick={() => loadThread(th)}>
                  <MessageSquare size={15} />
                  <span>
                    {summary(th.turns[0].question, 32)}
                    <small>
                      第 {th.turns[0].lessonId} 课 · {th.turns.length} 轮对话
                    </small>
                  </span>
                </button>
                <button
                  title="删除这段对话"
                  onClick={() => {
                    if (confirm('删除这段对话？'))
                      setThreads((prev) => {
                        const kept = prev.filter((t) => t.id !== th.id)
                        return kept.length ? kept : [newThread()]
                      })
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            {!matches.length && <p>{query ? '没有匹配的对话' : '还没有对话'}</p>}
          </div>
          <small>仅保留当前标签页的近期对话。关闭标签页后会清除。</small>
        </section>
      )}
      {layer === 'context' && (
        <section className="guide-sub">
          <header>
            <b>本次提问的上下文</b>
            <button onClick={() => setLayer('')} title="关闭预览">
              <X size={18} />
            </button>
          </header>
          {profile && (
            <label className="switch-auto">
              <input
                type="checkbox"
                checked={include}
                onChange={(e) => setInclude(e.target.checked)}
              />
              自动附上课程、SQL、结果与近期对话
            </label>
          )}
          <p>
            {profile
              ? '将发送至 ' + new URL(profile.baseUrl).host
              : '课内检索只使用本地资料。下方可预览复制给 Codex 的内容。'}
          </p>
          <small>
            输入保守估算 {guide.tokens} tokens{guide.trimmed ? ' · 已自动精简长内容' : ''}
            {!draft.trim() ? ' · 当前为示例问题' : ''}
          </small>
          <div className="overflow preview-raw">
            {guide.messages.map((m, i) => (
              <details key={i} open={i === guide.messages.length - 1}>
                <summary>
                  {m.role === 'system'
                    ? '助教指令'
                    : m.role === 'assistant'
                      ? '历史回答'
                      : i === guide.messages.length - 1
                        ? '问题与引用'
                        : '历史问题'}
                  <ChevronDown size={14} />
                </summary>
                <pre>{m.content}</pre>
              </details>
            ))}
          </div>
        </section>
      )}
      {layer === 'settings' && (
        <ModelSettings
          profiles={profiles}
          currentId={chosen}
          onUpdate={updateProfiles}
          onClose={() => setLayer('')}
          toast={toast}
        />
      )}
    </aside>
  )
})
