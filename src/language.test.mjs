import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setLanguage, tr } from './language.mjs'
import { buildGuide, localAnswer } from './guide.mjs'

const read = (file) => JSON.parse(readFileSync(new URL('../public/' + file, import.meta.url)))
const en = read('lessons.en.json')
const zh = read('lessons.json')

test('All lessons and exercises are available in both languages, in the same order', () => {
  assert.equal(en.length, 57)
  assert.equal(en.flatMap((l) => l.tasks).length, 126)
  assert.doesNotMatch(JSON.stringify(en), /\p{Script=Han}/u)
  for (const [i, l] of en.entries()) {
    const source = zh[i]
    assert.equal(l.id, source.id)
    assert.equal(l.file, source.file)
    assert.equal(l.tasks.length, source.tasks.length)
    assert.equal(l.points.length, source.points.length)
    for (const s of [l.title, l.group, l.intro, ...l.points, l.tip, l.example]) assert.ok(s?.trim())
    for (const [j, task] of l.tasks.entries()) {
      for (const k of ['title', 'prompt', 'hint', 'solution', 'expected'])
        assert.ok(task[k]?.trim(), l.id + ' ' + j + ' ' + k)
      assert.equal(task.errorCode, source.tasks[j].errorCode)
    }
  }
})

test('English tutor instructions, suggestions, search and citations follow the language switch', () => {
  setLanguage('en')
  try {
    for (const lesson of en) {
      const opts = { lessons: en, lesson, sql: lesson.example, question: 'What are the key ideas?' }
      const body = buildGuide(opts)
      assert.match(body.messages[0].content, /English/)
      assert.doesNotMatch(JSON.stringify(body), /\p{Script=Han}/u)
      const reply = localAnswer(opts)
      assert.ok(reply.content.includes(lesson.points[0]))
      assert.match(reply.sources[0].title, /^Lesson /)
      const hint = localAnswer({ ...opts, taskIndex: 0, question: 'Give me a hint' })
      assert.ok(hint.content.includes(lesson.tasks[0].hint))
    }
    assert.ok(
      localAnswer({
        lessons: en,
        lesson: en[0],
        question: 'Explain window functions',
      }).sources.some((s) => s.lessonId === 39),
    )
    assert.match(
      localAnswer({ lessons: en, lesson: en[0], question: 'Why can I omit FROM?' }).content,
      /SELECT 2 \+ 3/,
    )
    assert.match(
      localAnswer({ lessons: en, lesson: en[45], question: 'Why do the two results differ?' })
        .content,
      /ROLLBACK/,
    )
  } finally {
    setLanguage('zh')
  }
  assert.equal(tr('English', '中文'), '中文')
  assert.match(
    buildGuide({ lessons: zh, lesson: zh[0], question: '你好' }).messages[0].content,
    /中文助教/,
  )
})
