import { setLanguage } from './language.mjs'
import { verify } from './assertions.mjs'
import { readFileSync } from 'node:fs'
const pages = process.argv[2] === '--pages'
if (pages) process.argv.splice(2, 1)
const { boot, sandbox, shutdown } = await import(pages ? './browser-engine.mjs' : './engine.mjs')
const lessons =
  process.argv.length > 2
    ? process.argv.slice(2).flatMap((p) => JSON.parse(readFileSync(p)))
    : JSON.parse(readFileSync(new URL('../public/lessons.json', import.meta.url)))
let verified = 0,
  n = 0,
  expected = 0,
  bad = 0
try {
  console.log('PostgreSQL', pages ? 'PGlite' : await boot())
  for (const l of lessons) {
    setLanguage(l.title === l.en ? 'en' : 'zh')
    for (let i = -1; i < l.tasks.length; i++) {
      const t = l.tasks[i],
        r = await sandbox(l, i, i === -1 ? l.example : t.solution)
      let ok = r.issue
        ? !!t?.errorCode && t.errorCode === r.issue.code
        : !t?.errorCode && r.results.length > 0
      if (ok && !r.issue) {
        try {
          if (verify(l.id, i, r, pages ? 19 : 17)) verified++
        } catch (error) {
          ok = false
          console.error(error)
        }
      }
      n++
      if (!ok) bad++
      else if (r.issue) expected++
      console.log(
        ok ? 'PASS' : 'FAIL',
        l.id,
        i + 1,
        l.title,
        t?.title || '示例',
        r.elapsed + 'ms',
        r.issue
          ? JSON.stringify(r.issue)
          : r.results.map((x) => x.command + ':' + x.count).join(' '),
      )
      if (process.env.SHOW?.split(',').includes(String(l.id)))
        console.log(JSON.stringify(r).slice(-2800))
    }
  }
  console.log({ lessons: lessons.length, total: n, expected, verified, failed: bad })
  process.exitCode = bad ? 1 : 0
} finally {
  await shutdown?.()
}
