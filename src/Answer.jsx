import { tr } from './language.mjs'
import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import {
  ArrowDownToLine,
  BookOpen,
  Table2,
  CodeXml,
  Quote,
  ChevronLeft,
  ChevronRight,
  X,
  Copy,
  LocateFixed,
  ExternalLink,
  MessageSquarePlus,
} from 'lucide-react'
import { inline } from './Tutor'
const kindIcon = { sql: CodeXml, lesson: BookOpen, result: Table2, question: Quote, answer: Quote }
const plain = (s) =>
  s
    .replace(/[`*_#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
export function summary(s, n = 53) {
  const text = plain(s || '')
  return text.length <= n ? text : text.slice(0, n) + '…'
}
function short(s) {
  if (s.kind === 'lesson') {
    const name = s.title.split(' · ').at(-1)
    return tr('Lesson ', '第 ') + (s.lessonId || '') + tr(' · ', ' 课 · ') + summary(name, 9)
  }
  return summary(s.title.split(' · ').slice(0, 2).join(' · '), 15)
}

function SourcePreview({
  items,
  pos,
  anchor,
  pinned,
  close,
  enter,
  leave,
  locate,
  attach,
  lessons,
}) {
  const [index, setIndex] = useState(0)
  const [where, setWhere] = useState({})
  const ref = useRef()
  const s = items[index] || items[0]
  const Icon = kindIcon[s.kind] || Quote
  const lesson = lessons[s.lessonId - 1]
  useEffect(() => {
    const update = () => {
      if (!anchor.isConnected) {
        close()
        return
      }
      const b = anchor.getBoundingClientRect(),
        p = ref.current
      if (!p) return
      const left = Math.max(
        10,
        Math.min(innerWidth - p.offsetWidth - 12, b.left + b.width / 2 - p.offsetWidth / 2),
      )
      const dy =
        b.bottom + 9 + p.offsetHeight <= innerHeight - 8 ? b.bottom + 9 : b.top - p.offsetHeight - 9
      setWhere({ left, top: Math.max(8, Math.min(innerHeight - p.offsetHeight - 8, dy)) })
    }
    const escape = (e) => {
      if (e.key === 'Escape') {
        close()
        e.stopPropagation()
      }
    }
    const outside = (e) => {
      if (!ref.current?.contains(e.target) && !anchor.contains(e.target)) close()
    }
    const scroll = (e) => {
      if (!ref.current?.contains(e.target)) close()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape, true)
    window.addEventListener('resize', update)
    document.addEventListener('scroll', scroll, true)
    const obs = new ResizeObserver(update)
    obs.observe(ref.current)
    update()
    return () => {
      obs.disconnect()
      document.removeEventListener('keydown', escape, true)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('scroll', scroll, true)
      window.removeEventListener('resize', update)
    }
  }, [anchor, index])
  const canLocate = ['sql', 'lesson', 'result'].includes(s.kind)
  return createPortal(
    <section
      className="source-preview"
      role="dialog"
      aria-label={tr('Citations', '引用原文')}
      style={where}
      ref={ref}
      onMouseEnter={enter}
      onMouseLeave={leave}
    >
      <header>
        <Icon size={16} />
        <b>{s.title}</b>
        <button title={tr('Close citation', '关闭引用')} onClick={close}>
          <X size={16} />
        </button>
      </header>
      <div className="source-body overflow">
        {s.kind === 'sql' || s.kind === 'result' || s.anchor === 'solution' ? (
          <pre>{s.text}</pre>
        ) : (
          <div>{inline(s.text)}</div>
        )}
      </div>
      <footer>
        {items.length > 1 && (
          <div>
            <button
              disabled={!index}
              onClick={() => setIndex(index - 1)}
              aria-label={tr('Previous citation', '上一条引用')}
            >
              <ChevronLeft />
            </button>
            {index + 1}/{items.length}
            <button
              disabled={index + 1 === items.length}
              onClick={() => setIndex(index + 1)}
              aria-label={tr('Next citation', '下一条引用')}
            >
              <ChevronRight />
            </button>
          </div>
        )}
        {s.kind === 'lesson' && lesson && (
          <a
            target="_blank"
            rel="noreferrer"
            href={
              'https://github.com/boringcollege/postgres-by-example/blob/ffde0d3/chapters/' +
              lesson.file
            }
          >
            {tr('Source', '原文')}
            <ExternalLink />
          </a>
        )}
        <button
          title={tr('Attach to question', '加入本轮提问')}
          onClick={() => {
            close()
            attach(s)
          }}
        >
          <MessageSquarePlus />
          {tr('Follow up', '追问')}
        </button>
        {canLocate && (
          <button
            onClick={() => {
              close()
              locate(s)
            }}
          >
            <LocateFixed />
            {tr('Go to source', '定位原文')}
          </button>
        )}
      </footer>
    </section>,
    document.body,
  )
}
export function Citation({ items, tools, children, card = false }) {
  const [popup, setPopup] = useState(null),
    timer = useRef()
  useEffect(() => () => clearTimeout(timer.current), [])
  if (!items?.length) return null
  const s = items[0],
    Icon = kindIcon[s.kind] || Quote
  const cancel = () => clearTimeout(timer.current)
  const close = () => {
    cancel()
    setPopup(null)
  }
  const show = (e, pinned = false) => {
    const anchor = e.currentTarget
    cancel()
    if (pinned) {
      setPopup((p) => (p?.pinned ? null : { anchor, pinned }))
      return
    }
    timer.current = setTimeout(() => setPopup((p) => (p?.pinned ? p : { anchor, pinned })), 210)
  }
  const leave = () => {
    cancel()
    timer.current = setTimeout(() => setPopup((p) => (p?.pinned ? p : null)), 210)
  }
  return (
    <>
      <button
        className={card ? 'source-card' : 'cite'}
        type="button"
        aria-expanded={!!popup}
        onMouseEnter={(e) => show(e)}
        onMouseLeave={leave}
        onFocus={(e) => {
          if (e.target.matches(':focus-visible')) show(e)
        }}
        onBlur={leave}
        onClick={(e) => show(e, true)}
      >
        <Icon size={card ? 15 : 12} />
        {children || (
          <>
            {short(s)}
            {items.length > 1 ? ' +' + (items.length - 1) : ''}
          </>
        )}
      </button>
      {popup && (
        <SourcePreview
          items={items}
          {...popup}
          {...tools}
          close={close}
          enter={cancel}
          leave={leave}
        />
      )}
    </>
  )
}
// Only bind source IDs issued for this specific turn. Leave all literal SQL untouched.
function references() {
  return (tree) => {
    function walk(parent) {
      if (!parent.children || ['link', 'code', 'inlineCode', 'html'].includes(parent.type)) return
      parent.children = parent.children.flatMap((node) => {
        if (node.type !== 'text') {
          walk(node)
          return [node]
        }
        const out = [],
          re = /(?:[\[【]S\d+(?:[,，、 ]+S?\d+)*[\]】][ \t]*)+/gi
        let m,
          start = 0
        while ((m = re.exec(node.value))) {
          if (m.index > start) out.push({ type: 'text', value: node.value.slice(start, m.index) })
          const ids = m[0].match(/\d+/g).map((n) => 'S' + n)
          out.push({
            type: 'link',
            url: '#lab-source-' + ids.join('-'),
            children: [{ type: 'text', value: '' }],
          })
          start = m.index + m[0].length
        }
        if (start < node.value.length) out.push({ type: 'text', value: node.value.slice(start) })
        return out
      })
    }
    walk(tree)
  }
}
function Code({ node, children, tools }) {
  const codeNode = node.children?.find((n) => n.tagName === 'code')
  const raw = codeNode?.children?.[0]?.value?.replace(/\n$/, '')
  if (!raw) return <pre>{children}</pre>
  const language = codeNode.properties?.className?.[0]?.replace('language-', '') || ''
  const isSQL =
    /^(sql|postgres|postgresql|psql|pgsql)$/i.test(language) ||
    (!language && /^\s*(select|with|insert|update|delete|create|explain|alter)\b/i.test(raw))
  return (
    <div className="chat-code">
      <header>
        <b>{language || (isSQL ? 'sql' : tr('Code', '代码'))}</b>
        {isSQL && (
          <button
            title={tr(
              'Append and select SQL without running it',
              '追加到编辑器并选中，不会自动执行',
            )}
            onClick={() => tools.insert(raw)}
          >
            <ArrowDownToLine />
            {tr('Add to editor', '放入编辑器')}
          </button>
        )}
        <button title={tr('Copy code', '复制代码')} onClick={() => tools.copy(raw)}>
          <Copy />
        </button>
      </header>
      <pre>{raw}</pre>
    </div>
  )
}
function Fold({ children }) {
  const [all, setAll] = useState(false)
  return (
    <blockquote className={all ? 'expanded' : ''}>
      <div>{children}</div>
      <button onClick={() => setAll(!all)}>
        {all ? tr('Collapse quote', '收起引文') : tr('Expand quote', '展开引文')}
      </button>
    </blockquote>
  )
}
export function Answer({ text, sources, tools }) {
  const sourcesMap = new Map(sources.map((s) => [s.id, s]))
  const components = {
    a({ href, children }) {
      if (href?.startsWith('#lab-source-')) {
        const items = [...new Set(href.slice(12).split('-'))]
          .map((id) => sourcesMap.get(id))
          .filter(Boolean)
        return items.length ? (
          <Citation items={items} tools={tools} />
        ) : (
          <small className="unverified">{tr('Source unavailable', '来源未匹配')}</small>
        )
      }
      return /^https?:\/\//i.test(href || '') ? (
        <a href={href} target="_blank" rel="noreferrer">
          {children}
          <ExternalLink size={12} />
        </a>
      ) : (
        <span>{children}</span>
      )
    },
    img() {
      return null
    },
    pre: (props) => <Code {...props} tools={tools} />,
    table: ({ children }) => (
      <div className="chat-table">
        <table>{children}</table>
      </div>
    ),
    blockquote: ({ node, children }) =>
      JSON.stringify(node).length > 2300 ? (
        <Fold>{children}</Fold>
      ) : (
        <blockquote>{children}</blockquote>
      ),
  }
  return (
    <div className="agent-md">
      <Markdown remarkPlugins={[gfm, references]} components={components} skipHtml>
        {text}
      </Markdown>
    </div>
  )
}
