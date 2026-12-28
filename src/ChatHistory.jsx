import React, { useMemo, useState } from 'react'
import { BookOpen, ChevronDown, MessagesSquare, Search, Trash2, X } from 'lucide-react'
import { tr } from './language.mjs'
import './chat-history.css'

const number = (n) => String(n).padStart(2, '0')
const chapter = (id) => tr('Lesson ' + number(id), '第 ' + number(id) + ' 课')
const count = (n, noun) => n + ' ' + noun + (n === 1 ? '' : 's')
function when(time) {
  if (!time) return ''
  const d = new Date(time)
  if (isNaN(d.getTime())) return ''
  const now = new Date()
  if (d.toDateString() === now.toDateString())
    return number(d.getHours()) + ':' + number(d.getMinutes())
  return (
    (d.getFullYear() === now.getFullYear() ? '' : d.getFullYear() + '/') +
    (d.getMonth() + 1) +
    '/' +
    d.getDate()
  )
}

// Keep a match in a long answer visible without rendering the Markdown or its links.
function excerpt(value, query) {
  const text = String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
  const start = query ? text.toLowerCase().indexOf(query) : -1
  if (start < 0) return text.slice(0, 150)
  const from = Math.max(0, start - 7)
  return (
    <>
      {from > 0 && '…'}
      {text.slice(from, start)}
      <mark>{text.slice(start, start + query.length)}</mark>
      {text.slice(start + query.length, start + query.length + 100)}
    </>
  )
}

export function ChatHistory({
  threads,
  currentId,
  lessons,
  lessonId,
  onClose,
  onOpen,
  onDelete,
  onClear,
  warning,
}) {
  const [search, setSearch] = useState('')
  const [scope, setScope] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const query = search.trim().toLowerCase()
  const items = useMemo(
    () =>
      threads
        .filter((th) => th.turns.length)
        .map((thread) => ({
          thread,
          chapters: new Set(thread.turns.map((t) => t.lessonId)),
        }))
        .sort((a, b) => (b.thread.updatedAt || 0) - (a.thread.updatedAt || 0)),
    [threads],
  )
  const chapters = lessons.filter(
    (l) => l.id === lessonId || l.id === scope || items.some((row) => row.chapters.has(l.id)),
  )
  const rows = useMemo(
    () =>
      items.flatMap(({ thread, chapters }) => {
        const turn = thread.turns.findLast(
          (t) =>
            (!scope || t.lessonId === scope) &&
            (!query ||
              t.question.toLowerCase().includes(query) ||
              t.content?.toLowerCase().includes(query)),
        )
        return turn ? [{ thread, chapters, turn }] : []
      }),
    [items, scope, query],
  )

  async function remove() {
    setBusy(true)
    try {
      if (confirm.thread) await onDelete(confirm.thread)
      else await onClear(scope)
      setConfirm(null)
      setError('')
    } catch {
      setError(tr('Could not delete. Try again.', '删除失败，请重试。'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="guide-sub chat-history" aria-label={tr('Chat history', '历史对话')}>
      <header>
        <b>{tr('Chat history', '历史对话')}</b>
        <button
          title={tr('Close history', '关闭历史')}
          aria-label={tr('Close history', '关闭历史')}
          onClick={onClose}
        >
          <X size={17} />
        </button>
      </header>
      <label className="ch-search">
        <Search size={16} />
        <input
          value={search}
          autoFocus={window.matchMedia('(pointer: fine)').matches}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={tr('Search questions and answers', '搜索问题和回答')}
          placeholder={tr('Search questions and answers', '搜索问题和回答')}
        />
        {search && (
          <button aria-label={tr('Clear search', '清除搜索')} onClick={() => setSearch('')}>
            <X size={15} />
          </button>
        )}
      </label>
      <div className="ch-filters">
        <div className="ch-select">
          <select
            aria-label={tr('Filter by lesson', '按章节筛选')}
            value={scope || ''}
            onChange={(e) => setScope(Number(e.target.value) || null)}
          >
            <option value="">{tr('All lessons', '全部章节')}</option>
            {chapters.map((l) => (
              <option key={l.id} value={l.id}>
                {chapter(l.id)} · {l.title}
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </div>
        <button
          aria-pressed={scope === lessonId}
          onClick={() => setScope(scope === lessonId ? null : lessonId)}
        >
          <BookOpen size={14} />
          {tr('This lesson', '只看本课')}
        </button>
      </div>
      <div className="ch-count">
        <span aria-live="polite">{tr(count(rows.length, 'chat'), rows.length + ' 段对话')}</span>
        {!!rows.length && !query && (
          <button onClick={() => setConfirm({ count: rows.length })}>
            {scope ? tr('Clear lesson', '清空本课') : tr('Clear all', '清空全部')}
          </button>
        )}
      </div>
      <div className="overflow ch-list" key={scope + ':' + query}>
        {rows.map(({ thread, chapters, turn }) => {
          const title = lessons[turn.lessonId - 1]?.title
          const answer = (turn.content || turn.error || '')
            .replace(/\[S\d+\]/g, '')
            .replace(/\*\*|\x60/g, '')
          return (
            <div
              key={thread.id}
              className={'ch-row' + (currentId === thread.id ? ' is-current' : '')}
            >
              <button
                className="ch-resume"
                onClick={() => onOpen(thread, turn)}
                aria-current={currentId === thread.id || undefined}
              >
                <span className="ch-meta">
                  <span title={title}>
                    {chapter(turn.lessonId)} · {title}
                  </span>
                  {chapters.size > 1 && (
                    <span>{tr(count(chapters.size, 'lesson'), '共 ' + chapters.size + ' 课')}</span>
                  )}
                  <span>{tr(count(thread.turns.length, 'turn'), thread.turns.length + ' 轮')}</span>
                  <time>{when(thread.updatedAt)}</time>
                </span>
                <strong>{excerpt(turn.question, query)}</strong>
                {answer && <span className="ch-preview">{excerpt(answer, query)}</span>}
              </button>
              <button
                className="ch-delete"
                title={tr('Delete chat', '删除这段对话')}
                aria-label={tr('Delete chat', '删除这段对话')}
                onClick={() => setConfirm({ thread, chapters })}
              >
                <Trash2 size={15} />
              </button>
            </div>
          )
        })}
        {!rows.length && (
          <div className="ch-empty">
            <MessagesSquare size={26} />
            <p>
              {query
                ? tr('No matching chats', '没有匹配的对话')
                : scope
                  ? tr('No chats for this lesson yet', '这节课还没有对话')
                  : tr('No chats yet', '还没有对话')}
            </p>
            {(query || scope) && items.length > 0 && (
              <button
                onClick={() => {
                  setSearch('')
                  setScope(null)
                }}
              >
                {tr('View all chats', '查看全部对话')}
              </button>
            )}
          </div>
        )}
      </div>
      <small className={warning ? 'ch-warning' : ''}>
        {warning ||
          tr(
            'Chats stay in this browser until you delete them or clear site data.',
            '对话保存在此浏览器中，清除网站数据后将丢失。',
          )}
      </small>
      {confirm && (
        <div className="ch-mask">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="ch-delete-title"
            aria-describedby="ch-delete-text"
          >
            <b id="ch-delete-title">
              {confirm.thread
                ? tr('Delete this chat?', '删除整段对话？')
                : scope
                  ? tr(
                      'Clear chats for ' + chapter(scope) + '?',
                      '清空' + chapter(scope) + '的记录？',
                    )
                  : tr('Clear all chats?', '清空全部历史对话？')}
            </b>
            <p id="ch-delete-text">
              {confirm.thread
                ? confirm.chapters.size > 1
                  ? tr(
                      'This deletes the entire chat across ' +
                        count(confirm.chapters.size, 'lesson') +
                        '.',
                      '这段对话涉及 ' +
                        confirm.chapters.size +
                        ' 节课。删除将移除整段对话的全部 ' +
                        confirm.thread.turns.length +
                        ' 轮问答。',
                    )
                  : tr(
                      'All questions and answers in this chat will be removed.',
                      '将移除这段对话的全部 ' + confirm.thread.turns.length + ' 轮问答。',
                    )
                : scope
                  ? tr(
                      'Only questions and answers from this lesson will be removed from ' +
                        count(confirm.count, 'chat') +
                        '. Other lessons will be kept.',
                      '仅移除 ' + confirm.count + ' 段对话中属于该课的问答，保留其他课的内容。',
                    )
                  : tr(
                      'This will remove ' + count(confirm.count, 'chat') + ' from this browser.',
                      '将移除此浏览器内的全部 ' + confirm.count + ' 段对话。',
                    )}
              {tr(' This cannot be undone.', '此操作无法撤销。')}
            </p>
            {error && <p role="alert">{error}</p>}
            <div>
              <button
                autoFocus
                disabled={busy}
                onClick={() => {
                  setConfirm(null)
                  setError('')
                }}
              >
                {tr('Cancel', '取消')}
              </button>
              <button disabled={busy} onClick={remove}>
                {confirm.thread ? tr('Delete', '确认删除') : tr('Clear', '确认清空')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
