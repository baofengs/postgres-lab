import { tr } from './language.mjs'
import React, { useEffect, useRef, useState } from 'react'
import { MessageSquarePlus, Sparkles } from 'lucide-react'
import { EditorView } from '@codemirror/view'

const compact = (s) => s.replace(/[`*\s]/g, '')
export function revealSource(s, toast) {
  let found = null
  if (s.kind === 'sql' && !s.anchor) {
    const editor = document.querySelector('.cm-editor')
    const view = editor && EditorView.findFromDOM(editor)
    if (view) {
      const text = view.state.doc.toString(),
        part = s.text.trim().split(/\n?…/)[0].trim()
      const start = text.slice(s.start, s.end) === s.text ? s.start : text.indexOf(part)
      if (start >= 0 && part) {
        view.dispatch({
          selection: { anchor: start, head: start + part.length },
          effects: EditorView.scrollIntoView(start, { y: 'center' }),
        })
        found = editor
      }
    }
  } else {
    const selector =
      s.kind === 'result' ? (s.locator === 'tables' ? '.schema' : '.tableWrap') : '.lesson'
    const node = document.querySelector(selector)
    if (node) {
      const target = compact(s.text).slice(0, 45)
      const candidates = [
        ...node.querySelectorAll(
          '[data-anchor],.articleText p,.articleText li,td,th,pre,.schema>div,.error',
        ),
      ]
      found =
        (s.anchor && candidates.find((n) => n.dataset.anchor === s.anchor)) ||
        (target && candidates.find((n) => compact(n.textContent).includes(target))) ||
        candidates.find((n) => {
          const v = compact(n.textContent)
          return v.length > 8 && compact(s.text).includes(v.slice(0, 35))
        })
      if (!found && s.kind === 'result' && !s.anchor) found = node
      if (found?.closest('details')) found.closest('details').open = true
    }
  }
  if (!found) {
    toast(
      tr(
        'The source has changed. See the original excerpt in the citation.',
        '当前内容已变化，请在引用卡片里查看原始片段',
      ),
    )
    return
  }
  found.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
  found.classList.add('lab-flash')
  setTimeout(() => found.classList.remove('lab-flash'), 2300)
}
export function addSQL(code, toast) {
  const editor = document.querySelector('.cm-editor')
  const view = editor && EditorView.findFromDOM(editor)
  if (!view) return
  const len = view.state.doc.length
  const prefix = len ? '\n\n' : ''
  const start = len + prefix.length
  view.dispatch({
    changes: { from: len, insert: prefix + code },
    selection: { anchor: start, head: start + code.length },
    scrollIntoView: true,
  })
  view.focus()
  toast(
    tr(
      'SQL added and selected. Run the selection or undo the change.',
      '已追加并选中 SQL，可运行选中部分或撤销',
    ),
  )
}

function selected(lesson, taskIndex, idx, view) {
  const sel = getSelection()
  if (!sel || sel.isCollapsed || !sel.rangeCount) return
  const range = sel.getRangeAt(0)
  const node =
    range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement
  const area = node?.closest(
    '.cm-editor,.lessonScroll,.tableWrap,.schema,.notices,.agent-md,.modal pre',
  )
  if (!area || !area.contains(range.endContainer)) return
  const rects = range.getClientRects()
  let box = rects[0] || range.getBoundingClientRect()
  if (!box.height) return
  const q = { lessonId: lesson.id, taskIndex, text: sel.toString().trim(), title: lesson.title }
  if (area.matches('.cm-editor')) {
    const v = EditorView.findFromDOM(area)
    if (!v) return
    const { from, to } = v.state.selection.main
    const doc = v.state.doc
    if (from === to) return
    const a = doc.lineAt(from).number,
      b = doc.lineAt(to - 1).number
    Object.assign(q, {
      kind: 'sql',
      text: doc.sliceString(from, to),
      start: from,
      end: to,
      title: tr('SQL · Line ', 'SQL · 第 ') + a + (b !== a ? '–' + b : '') + tr('', ' 行'),
    })
  } else if (area.matches('.lessonScroll')) {
    const tag = node.closest('[data-anchor]')?.dataset.anchor
    const name =
      {
        intro: tr('Lesson', '课文'),
        tip: tr('Tip', '小提示'),
        prompt: tr('Task', '题目'),
        hint: tr('Hint', '解题提示'),
        expected: tr('Expected result', '结果解读'),
        solution: tr('Sample solution', '参考 SQL'),
      }[tag] ||
      (tag?.startsWith('point-')
        ? tr('Point ', '要点 ') + (Number(tag.slice(6)) + 1)
        : tr('Lesson', '课文'))
    Object.assign(q, {
      kind: 'lesson',
      anchor: tag,
      title: tr('Lesson ', '第 ') + lesson.id + tr(' · ', ' 课 · ') + name,
    })
  } else if (area.matches('.tableWrap,.schema,.notices')) {
    const cell = node.closest('td,th')
    const header =
      cell?.closest('table')?.tHead?.rows[0]?.cells[cell.cellIndex]?.firstChild?.textContent
    const row = cell?.closest('tr')?.rowIndex
    const label =
      view === 'tables'
        ? tr('Schema', '表结构')
        : idx === -1
          ? tr('Error', '报错')
          : tr('Result ', '结果 ') + (idx + 1)
    Object.assign(q, {
      kind: 'result',
      resultIndex: idx,
      locator: view,
      title: label + (header ? ' · ' + header + (row ? tr(' · Row ', ' · 行 ') + row : '') : ''),
    })
    if (cell && cell.contains(range.endContainer)) q.anchor = 'cell-' + row + '-' + cell.cellIndex
  } else {
    Object.assign(q, {
      kind: 'answer',
      title: area.matches('.modal pre')
        ? tr('Setup SQL', '初始化 SQL')
        : tr('Tutor reply', '助手回复'),
    })
  }
  if (!q.text.trim()) return
  if (box.top < 0) box = Array.from(rects).find((r) => r.top > 0) || box
  const x = Math.max(111, Math.min(innerWidth - 111, box.left + Math.min(180, box.width) / 2))
  const y = box.top > 54 ? box.top - 46 : box.bottom + 8
  if (y < 0 || y > innerHeight - 36) return
  return { x, y, q }
}
export function Selection({ lesson, taskIndex, idx, view, onPick }) {
  const [menu, setMenu] = useState()
  const latest = useRef()
  latest.current = () => selected(lesson, taskIndex, idx, view)
  useEffect(() => {
    let timer,
      down = false
    const hide = () => {
      clearTimeout(timer)
      setMenu(null)
    }
    const check = () => {
      clearTimeout(timer)
      if (!down) timer = setTimeout(() => setMenu(latest.current()), 85)
    }
    const start = (e) => {
      if (e.target.closest('.quote-menu')) return
      down = true
      hide()
    }
    const end = (e) => {
      down = false
      if (!e.target.closest('.quote-menu')) check()
    }
    const key = (e) => {
      if (e.key === 'Escape') hide()
      else if (e.shiftKey || e.metaKey || e.ctrlKey) check()
    }
    const events = {
      pointerdown: start,
      pointerup: end,
      pointercancel: end,
      selectionchange: check,
      keyup: key,
      scroll: hide,
    }
    for (const [event, listener] of Object.entries(events))
      document.addEventListener(event, listener, true)
    return () => {
      clearTimeout(timer)
      for (const [event, listener] of Object.entries(events))
        document.removeEventListener(event, listener, true)
    }
  }, [])
  useEffect(() => setMenu(null), [lesson.id, taskIndex, idx, view])
  if (!menu) return null
  function pick(explain) {
    onPick(menu.q, explain)
    setMenu(null)
    getSelection()?.removeAllRanges()
  }
  return (
    <div
      role="toolbar"
      aria-label={tr('Quote selection', '引用所选内容')}
      className="quote-menu"
      style={{ left: menu.x, top: menu.y }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <button onClick={() => pick(false)}>
        <MessageSquarePlus />
        {tr('Add to chat', '添加到聊天')}
      </button>
      <i />
      <button onClick={() => pick(true)}>
        <Sparkles />
        {tr('Explain', '解释')}
      </button>
    </div>
  )
}
