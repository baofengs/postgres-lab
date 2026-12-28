import { tr } from './language.mjs'
// Store a single turn per row. Streaming updates and concurrent tabs never
// overwrite an entire history snapshot. The primary key preserves turn order.
const folder = typeof location === 'undefined' ? '/' : new URL('.', location.href).pathname
const legacyKey = 'pglab:threads:v1'
let connection

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function connect() {
  const op = indexedDB.open('postgres-lab:chats:' + folder, 1)
  op.onupgradeneeded = () => {
    const turns = op.result.createObjectStore('turns', { autoIncrement: true })
    turns.createIndex('identity', ['threadId', 'turn.id'], { unique: true })
    turns.createIndex('thread', 'threadId')
    turns.createIndex('lesson', 'turn.lessonId')
    op.result.createObjectStore('state')
  }
  const db = await request(op)
  db.onclose = db.onversionchange = () => {
    db.close()
    connection = undefined
  }
  return db
}

async function transaction(mode, fn) {
  connection ??= connect().catch((e) => {
    connection = undefined
    throw e
  })
  const db = await connection
  const tx = db.transaction(['turns', 'state'], mode)
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve
    tx.onabort = () =>
      reject(tx.error || new Error(tr('Could not save the conversation', '保存对话失败')))
  })
  try {
    const result = await fn(tx.objectStore('turns'), tx.objectStore('state'))
    await done
    return result
  } catch (err) {
    try {
      tx.abort()
    } catch {}
    await done.catch(() => {})
    throw err
  }
}

// Keep only display and citation metadata. Credentials and request objects
// never belong in history. A partial reply can be retried after a reload.
function citations(items) {
  if (!Array.isArray(items)) return []
  return items
    .filter((item) => typeof item?.text === 'string')
    .map((item) => {
      const citation = { text: item.text, title: item.title || '' }
      for (const field of [
        'id',
        'kind',
        'lessonId',
        'taskIndex',
        'anchor',
        'resultIndex',
        'locator',
        'runId',
        'start',
        'end',
      ]) {
        if (['string', 'number'].includes(typeof item[field])) citation[field] = item[field]
      }
      return citation
    })
}
function snapshot(t, time = Date.now()) {
  return {
    id: t.id,
    createdAt: Number.isFinite(t.createdAt) ? t.createdAt : time,
    lessonId: t.lessonId,
    taskIndex: t.taskIndex ?? -1,
    question: t.question,
    content: t.content || '',
    online: !!t.online,
    profileId: t.profileId,
    label: t.label,
    trimmed: !!t.trimmed,
    loading: false,
    error:
      t.error ||
      (t.loading
        ? tr('The previous answer was interrupted. You can retry.', '上次回答中断，可重新提问。')
        : undefined),
    sources: citations(t.sources),
    quotes: citations(t.quotes),
  }
}

function legacyThreads() {
  try {
    const old = JSON.parse(sessionStorage.getItem(legacyKey))
    if (Array.isArray(old))
      return old.filter((th) => typeof th?.id === 'string' && Array.isArray(th.turns))
  } catch {}
  return []
}

async function migrate(old, turns, state) {
  let time = Date.now()
  for (const thread of old) {
    const marker = 'migrated:' + thread.id
    if (await request(state.get(marker))) continue
    const imported = new Set()
    for (const t of thread.turns) {
      if (
        !t?.id ||
        typeof t.question !== 'string' ||
        !Number.isInteger(t.lessonId) ||
        imported.has(t.id)
      )
        continue
      imported.add(t.id)
      turns.add({ threadId: thread.id, turn: snapshot(t, time) })
    }
    state.put(true, marker)
    time--
  }
  if ((await request(state.get('active'))) === undefined) {
    state.put(old[0].turns.length ? old[0].id : null, 'active')
  }
}

export async function readHistory() {
  const old = legacyThreads()
  const result = await transaction(old.length ? 'readwrite' : 'readonly', async (turns, state) => {
    if (old.length) await migrate(old, turns, state)
    const active = await request(state.get('active'))
    const groups = new Map()
    for (const { threadId, turn } of await request(turns.getAll())) {
      if (!groups.has(threadId)) groups.set(threadId, { id: threadId, turns: [], updatedAt: 0 })
      const thread = groups.get(threadId)
      thread.turns.push(turn)
      thread.updatedAt = Math.max(thread.updatedAt, turn.createdAt)
    }
    return {
      threads: [...groups.values()].sort((a, b) => b.updatedAt - a.updatedAt),
      activeId: groups.has(active) ? active : null,
    }
  })
  if (old.length) {
    try {
      sessionStorage.removeItem(legacyKey)
    } catch {}
  }
  return result
}

export function saveTurn(threadId, turn, replaceId = null, updateOnly = false) {
  const entry = { threadId, turn: snapshot(turn) }
  return transaction('readwrite', async (turns, state) => {
    const index = turns.index('identity')
    const key = await request(index.getKey([threadId, turn.id]))
    if (key !== undefined) {
      turns.put(entry, key)
      return
    }
    // An in-flight response must not recreate a deleted/retried question.
    if (updateOnly) return
    if (replaceId) {
      const previous = await request(index.getKey([threadId, replaceId]))
      if (previous === undefined) return
      turns.put(entry, previous)
    } else turns.add(entry)
    state.put(threadId, 'active')
  })
}

export function selectThread(id) {
  return transaction('readwrite', (_, state) => {
    state.put(id, 'active')
  })
}

function remove(index, value) {
  return transaction('readwrite', async (turns, state) => {
    if (!index) {
      turns.clear()
      state.put(null, 'active')
      return
    }
    const keys = await request(turns.index(index).getAllKeys(value))
    for (const key of keys) turns.delete(key)
    const active = await request(state.get('active'))
    if (active && !(await request(turns.index('thread').count(active)))) state.put(null, 'active')
  })
}

export function deleteThread(id) {
  if (!id) throw new Error(tr('Choose a chat to delete', '请选择要删除的对话'))
  return remove('thread', id)
}

export function clearHistory(lessonId = null) {
  if (lessonId !== null && !Number.isInteger(lessonId))
    throw new Error(tr('Select a lesson', '请选择章节'))
  return lessonId === null ? remove() : remove('lesson', lessonId)
}
