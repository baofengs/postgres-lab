import 'fake-indexeddb/auto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readHistory, saveTurn, selectThread, deleteThread, clearHistory } from './chat-store.mjs'

function turn(id, lessonId = 1, createdAt = 1) {
  return { id, lessonId, createdAt, taskIndex: 0, question: '问题 ' + id, content: '答案 ' + id }
}

test('legacy tab history migrates once and stale tabs do not restore deleted conversations', async (t) => {
  const old = JSON.stringify([{ id: 'old', turns: [turn('a')] }])
  let stored = old
  globalThis.sessionStorage = {
    getItem: () => stored,
    removeItem: () => {
      stored = null
    },
  }
  t.after(() => {
    delete globalThis.sessionStorage
  })
  const first = await readHistory()
  assert.equal(first.activeId, 'old')
  assert.equal(first.threads[0].turns[0].question, '问题 a')
  assert.equal(stored, null)
  await deleteThread('old')
  stored = old
  assert.deepEqual(await readHistory(), { threads: [], activeId: null })
})

test('reload restores complete evidence and selected thread without storing model credentials', async () => {
  await clearHistory()
  const quote = { text: 'SELECT 1', title: 'SQL', start: 4, end: 12, kind: 'sql' }
  const source = { id: 'S1', text: '5', title: '结果', kind: 'result', runId: 'r', resultIndex: 1 }
  await saveTurn('x', {
    ...turn('a'),
    profileId: 'profile',
    key: 'private',
    quotes: [quote],
    sources: [{ ...source, apiKey: 'private' }],
  })
  await saveTurn('y', turn('b', 2, 20))
  await selectThread('x')
  const { readHistory: reload } = await import('./chat-store.mjs?reload')
  const state = await reload()
  assert.equal(state.activeId, 'x')
  assert.deepEqual(
    state.threads.map((t) => t.id),
    ['y', 'x'],
  )
  const a = state.threads[1].turns[0]
  assert.deepEqual(a.quotes, [quote])
  assert.deepEqual(a.sources, [source])
  assert.equal(a.profileId, 'profile')
  assert(!JSON.stringify(state).includes('private'))
  await selectThread(null)
  assert.equal((await reload()).activeId, null)
})

test('concurrent replies, interrupted streams and retries update only the right turn', async () => {
  await clearHistory()
  const other = await import('./chat-store.mjs?another')
  await Promise.all([saveTurn('x', turn('a')), other.saveTurn('x', turn('b'))])
  await saveTurn('x', { ...turn('c'), loading: true })
  let stored = (await readHistory()).threads[0].turns
  assert.equal(stored.length, 3)
  assert.equal(stored[2].loading, false)
  assert.match(stored[2].error, /中断/)
  await selectThread(null)
  await saveTurn('x', turn('c'), null, true)
  assert.equal((await readHistory()).activeId, null)
  await saveTurn('x', turn('d'), 'c')
  await other.saveTurn('x', turn('c'), null, true)
  stored = (await readHistory()).threads[0].turns
  assert.equal(stored.length, 3)
  assert.equal(stored[2].id, 'd')
  await deleteThread('x')
  await other.saveTurn('x', turn('d'), null, true)
  assert.deepEqual(await readHistory(), { threads: [], activeId: null })
})

test('chapter deletion retains unrelated turns and resets selection only if emptied', async () => {
  await clearHistory()
  await saveTurn('a', turn('1', 5))
  await saveTurn('b', turn('2', 4, 5))
  await saveTurn('b', turn('3', 5, 9))
  await saveTurn('c', turn('4', 6))
  await selectThread('b')
  await clearHistory(5)
  const { threads, activeId } = await readHistory()
  assert.equal(activeId, 'b')
  assert.deepEqual(
    threads.map((th) => th.id),
    ['b', 'c'],
  )
  assert.equal(threads[0].updatedAt, 5)
  assert.deepEqual(
    threads[0].turns.map((t) => t.id),
    ['2'],
  )
  await clearHistory(4)
  assert.equal((await readHistory()).activeId, null)
  await clearHistory()
  assert.deepEqual(await readHistory(), { threads: [], activeId: null })
})

test('history exceeds prior turn and session-size limits without silent truncation', async () => {
  const content = 'x'.repeat(14000)
  await Promise.all(
    Array.from({ length: 70 }, (_, i) => saveTurn('large', { ...turn(String(i)), content })),
  )
  const { threads } = await readHistory()
  assert.equal(threads[0].turns.length, 70)
  assert.equal(threads[0].turns[0].content, content)
  await clearHistory()
})
