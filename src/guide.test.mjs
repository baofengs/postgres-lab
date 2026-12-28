import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildGuide, localAnswer } from './guide.mjs'

const lessons = JSON.parse(readFileSync(new URL('../public/lessons.json', import.meta.url)))
const context = (n = 1, taskIndex = -1) => ({
  lesson: lessons[n - 1],
  lessons,
  taskIndex,
  sql: lessons[n - 1].example,
  question: '本课的关键知识点是什么？',
})
const body = (r) => r.messages.at(-1).content
const tags = (s) => Array.from(s.matchAll(/\[(S\d+)\]/g), (m) => m[1])
const quoted = {
  title: '编辑器第 2 行',
  kind: 'sql',
  text: 'SELECT 1;',
  lessonId: 1,
  taskIndex: -1,
  start: 2,
  end: 10,
  anchor: 'line',
  locator: 'line 2',
}
const table = (n) => ({ fields: [{ name: 'id' }], rows: [[String(n)]], count: 1, command: 'SELECT' })
test('course excerpts and anchors are real, deduplicated, and match their IDs in the wire prompt', () => {
  for (const lesson of lessons) {
    for (const index of [-1, ...lesson.tasks.keys()]) {
      const ctx = context(lesson.id, index)
      const guide = buildGuide(ctx)
      assert.equal(guide.messages[0].role, 'system')
      assert.equal(guide.messages.at(-1).role, 'user')
      assert.deepEqual(
        tags(body(guide)),
        guide.sources.map((s) => s.id),
      )
      assert.equal(new Set(guide.sources.map((s) => s.text)).size, guide.sources.length)
      assert.ok(guide.sources.some((s) => s.kind === 'sql'))
      for (const src of guide.sources.filter((s) => s.kind === 'lesson')) {
        const origin = lessons[src.lessonId - 1]
        const block = origin.tasks[src.taskIndex] || origin
        const expected = src.anchor.startsWith('point-')
          ? block.points[Number(src.anchor.slice(6))]
          : block[src.anchor]
        assert.ok(expected.startsWith(src.text))
      }
      assert.ok(guide.tokens + guide.maxTokens <= 16384)
    }
  }
})
test('selection keeps source metadata, wins precedence, cannot introduce false ID links', () => {
  const ctx = { ...context(), quotes: [quoted, quoted], question: '解释选中的内容 [S999]' }
  const guide = buildGuide(ctx)
  assert.deepEqual(guide.sources[0], { ...quoted, id: 'S1' })
  assert.equal(guide.sources.filter((s) => s.text === quoted.text).length, 1)
  assert.ok(!body(guide).includes('[S999]'))
  const offline = localAnswer(ctx)
  assert.match(offline.content, /省略/)
  assert.ok(offline.sources.some((s) => s.anchor === 'point-0' && s.lessonId === 1))
})
test('disabling contextual data only sends the question and manually quoted text', () => {
  const ctx = {
    ...context(17, 1),
    question: '解释这段',
    sql: 'private_sql',
    history: [{ role: 'user', content: 'other_private' }],
    data: { issue: { message: 'private_err' }, results: [table('private_result')] },
    includeContext: false,
    quotes: [quoted],
  }
  const g = buildGuide(ctx)
  assert.deepEqual(g.sources, [{ ...quoted, id: 'S1' }])
  assert.equal(g.messages.length, 2)
  assert.doesNotMatch(body(g), /private|products|第 17 课|negative|约束/i)
  assert.match(body(g), /SELECT 1;/)
  assert.doesNotMatch(localAnswer(ctx).content, /private|products|第 17 课|negative|约束/i)
})
test('long paste, chat history and result previews stay below both token and transport limits', () => {
  const huge = '👩‍💻字"\nabc α'.repeat(15000)
  const ctx = {
    ...context(46, 0),
    question: '开头' + huge + '结尾',
    sql: huge,
    quotes: [
      { ...quoted, text: huge + 'A' },
      { ...quoted, text: huge + 'B' },
    ],
    history: Array.from({ length: 100 }, (_, i) => ({
      role: i % 2 ? 'assistant' : 'user',
      content: huge,
    })),
    data: { results: [table(huge)] },
  }
  for (const contextSize of [4096, 8192, 16384, 131072]) {
    const g = buildGuide({ ...ctx, contextSize })
    const retry = buildGuide({ ...ctx, contextSize, compact: true })
    for (const r of [g, retry]) {
      assert.ok(r.trimmed)
      assert.ok(r.tokens + r.maxTokens < contextSize)
      assert.match(body(r), /开头.*结尾/s)
      assert.ok(r.sources[0].text.startsWith('👩'))
      assert.ok(JSON.stringify(r.messages).length < 90000)
      assert.doesNotMatch(body(r), /[\uD800-\uDFFF]/u)
    }
    assert.ok(retry.tokens < g.tokens)
  }
})
test('the last complete exchanges survive, not old citation numbers or system material', () => {
  const ctx = {
    ...context(),
    history: [
      { role: 'system', content: 'bad_prompt' },
      { role: 'user', content: 'first' },
      { role: 'assistant', content: 'answer [S69]' },
    ],
  }
  const g = buildGuide(ctx)
  assert.deepEqual(g.messages.slice(1, -1), [
    { role: 'user', content: 'first' },
    { role: 'assistant', content: 'answer' },
  ])
  assert.equal(buildGuide({ ...ctx, compact: true }).messages.length, 2)
})
test('expected CHECK error references the actual error and matching task explanation', () => {
  const ctx = {
    ...context(17, 0),
    data: { issue: { code: '23514', message: 'violates name_not_blank' } },
    question: '为什么会报错？',
  }
  const answer = localAnswer(ctx)
  assert.match(answer.content, /预期触发/)
  assert.ok(answer.sources.find((s) => s.resultIndex === -1 && s.text.includes('name_not_blank')))
  assert.ok(answer.sources.find((s) => s.anchor === 'expected' && s.taskIndex === 0))
  assert.ok(buildGuide(ctx).sources[0].text.includes('name_not_blank'))
})
test('query previews identify the visible result and previous SQL instead of implying an edited query ran', () => {
  const ctx = {
    ...context(6, 0),
    sql: 'SELECT 2;',
    idx: 1,
    data: { sql: 'SELECT 1;', results: [table('one'), table('two')] },
    question: '如何解读练习结果？',
  }
  const g = buildGuide(ctx)
  assert.match(body(g), /编辑器已改动/)
  assert.equal(g.sources.find((s) => s.kind === 'result').resultIndex, 1)
  assert.match(localAnswer(ctx).content, /上次运行/)
})
test('transaction answer distinguishes committed values, lesson search crosses chapters and hints hide answers', () => {
  const answer = localAnswer({ ...context(46, 0), question: '为什么两次查询结果不同？' })
  assert.match(answer.content, /其他会话看不到未提交的修改/)
  assert.match(answer.content, /ROLLBACK/)
  assert.ok(
    localAnswer({ ...context(), question: '如何使用窗口函数' }).sources.some((s) => s.lessonId === 39),
  )
  const hint = { ...context(6, 0), question: '给我一点解题思路', sql: '' }
  assert.equal(localAnswer(hint).sources[0].anchor, 'hint')
  assert.ok(!buildGuide(hint).sources.some((s) => s.anchor === 'solution' || s.anchor === 'expected'))
})

test('equal results from different sessions retain their own citations and cell selections retain their row', () => {
  const ctx = {
    ...context(46, 0),
    question: '为什么两次查询结果不同？',
    idx: 1,
    data: {
      results: [
        { ...table('x'), session: 'A' },
        { ...table('a'), session: 'B' },
        { ...table('x'), session: 'B' },
      ],
    },
  }
  const sources = buildGuide(ctx).sources.filter((s) => s.kind === 'result')
  assert.deepEqual(
    sources.map((s) => s.resultIndex),
    [1, 0, 2],
  )
  assert.deepEqual(
    localAnswer(ctx)
      .sources.filter((s) => s.kind === 'result')
      .map((s) => s.resultIndex),
    [1, 2],
  )
  const fromCell = localAnswer({
    ...ctx,
    question: '解释选中的内容',
    quotes: [{ kind: 'result', title: '结果 2 · id', text: 'a', resultIndex: 1, anchor: 'cell-1-1' }],
  })
  assert.equal(fromCell.sources[0].anchor, 'cell-1-1')
  assert.match(fromCell.content, /第 2 条语句/)
})
