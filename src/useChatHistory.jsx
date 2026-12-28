import { useEffect, useRef, useState } from 'react'
import { readHistory, saveTurn, selectThread, deleteThread, clearHistory } from './chat-store.mjs'
import { tr } from './language.mjs'

const empty = () => ({ id: crypto.randomUUID(), turns: [] })
function activate(list, id) {
  const other = list.filter((t) => t.id !== id && t.turns.length)
  return [list.find((t) => t.id === id) || empty(), ...other]
}

export function useChatHistory() {
  const [threads, setThreads] = useState(() => [empty()])
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const queue = useRef(Promise.resolve())
  const memoryOnly = useRef(false)
  const warning = failed
    ? tr(
        'Storage unavailable. Recent changes may only last in this tab.',
        '无法使用浏览器存储，最近的改动可能只在当前标签页有效。',
      )
    : ''

  useEffect(() => {
    let alive = true
    readHistory()
      .then(({ threads, activeId }) => {
        if (alive) setThreads(activate(threads, activeId))
      })
      .catch(() => {
        if (alive) {
          memoryOnly.current = true
          setFailed(true)
        }
      })
      .finally(() => {
        if (alive) setReady(true)
      })
    return () => {
      alive = false
    }
  }, [])

  // Preserve the order of streaming updates and explicit selection/deletion.
  function write(fn) {
    if (memoryOnly.current) return Promise.resolve()
    const result = queue.current.then(fn)
    queue.current = result.catch(() => setFailed(true))
    return result
  }
  function select(thread) {
    setThreads((prev) => activate(prev, thread?.id))
    write(() => selectThread(thread?.id ?? null))
  }
  function begin(initial, replace) {
    const threadId = threads[0].id
    const started = { ...initial, createdAt: Date.now() }
    let latest = started
    let checkpoint = Date.now()
    setThreads(([current, ...rest]) => [
      {
        ...current,
        updatedAt: started.createdAt,
        turns: [...current.turns.filter((t) => t.id !== replace), started],
      },
      ...rest,
    ])
    // Save the question before waiting for a network reply. An interrupted
    // stream is recoverable on the next visit without replaying the request.
    if (started.online) write(() => saveTurn(threadId, started, replace))
    return (values) => {
      const next = { ...latest, ...values }
      latest = next
      setThreads((prev) =>
        prev.map((th) =>
          th.id === threadId
            ? { ...th, turns: th.turns.map((t) => (t.id === next.id ? next : t)) }
            : th,
        ),
      )
      if (next.loading && (!next.online || Date.now() - checkpoint < 1300)) return
      checkpoint = Date.now()
      write(() => saveTurn(threadId, next, next.online ? null : replace, next.online))
    }
  }
  async function remove(id, chapter) {
    // Keep unrelated turns in a conversation that covers several lessons.
    const keep = (thread) => {
      if (id) return thread.id === id ? null : thread
      if (chapter == null) return null
      const kept = thread.turns.filter((t) => t.lessonId !== chapter)
      return kept.length
        ? { ...thread, turns: kept, updatedAt: kept.at(-1).createdAt || thread.updatedAt }
        : null
    }
    await write(() => (id ? deleteThread(id) : clearHistory(chapter)))
    setThreads((prev) => activate(prev.map(keep).filter(Boolean), prev[0].id))
  }
  return { threads, ready, warning, select, begin, remove }
}
