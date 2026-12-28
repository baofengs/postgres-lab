import { build } from 'esbuild'
import { readFile, writeFile, mkdir, copyFile, rm } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const dist = 'dist/'
await rm(dist, { recursive: true, force: true })
await mkdir(dist)
const hash = (data) => createHash('sha256').update(data).digest('hex').slice(0, 10)
const store = async (stem, extension, data) => {
  const file = stem + '-' + hash(data) + '.' + extension
  await writeFile(dist + file, data)
  return './' + file
}
const files = await Promise.all(
  ['pglite.wasm', 'initdb.wasm', 'pglite.data'].map(async (file) => {
    const bytes = await readFile('node_modules/@electric-sql/pglite/dist/' + file)
    return store(file.replace('.', '-'), 'bin', gzipSync(bytes, { level: 9 }))
  }),
)
const bundle = async (name, define) => {
  const result = await build({
    entryPoints: [name],
    outdir: dist,
    entryNames: '[name]-[hash]',
    bundle: true,
    minify: true,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    legalComments: 'eof',
    metafile: true,
    external: ['node:*'],
    define: { __PAGES__: 'true', ...define },
  })
  return Object.keys(result.metafile.outputs).map((path) => './' + basename(path))
}
const [worker] = await bundle('src/browser-worker.mjs', {
  __DATABASE_FILES__: JSON.stringify(files),
})
const lessons = JSON.parse(await readFile('public/lessons.json', 'utf8'))
for (const l of lessons) {
  if ([46, 49].includes(l.id))
    l.tip += ' 网页版中，A 执行写入，B 通过快照读取最近提交的数据，仅演示 READ COMMITTED 查询。'
  if (l.id === 54)
    l.tip =
      '网页版使用临时表保存和还原 public.fruits 的结构与数据。在本机版可使用真正的 pg_dump 和 pg_restore。'
}
const lessonFile = await store('lessons', 'json', JSON.stringify(lessons))
const app = await bundle('src/app.jsx', {
  __DB_WORKER__: JSON.stringify(worker),
  __LESSONS__: JSON.stringify(lessonFile),
})
const csp =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https:; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"
const html = (await readFile('public/index.html', 'utf8'))
  .replace(
    '<head>',
    `<head><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer"><meta name="description" content="用浏览器学习 PostgreSQL。57 课、126 道中文 SQL 实操练习，内置数据库、即时结果和 AI 学习助手。">`,
  )
  .replace(
    './app.css',
    app.find((x) => x.endsWith('.css')),
  )
  .replace(
    '<script src="./app.js"',
    '<script type="module" src="' + app.find((x) => x.endsWith('.js')) + '"',
  )
  .replace(
    '<div id="root"></div>',
    '<div id="root"><p style="font:16px system-ui;text-align:center;padding:20vh 0">Postgres Lab · 正在载入课程…</p></div>',
  )
await writeFile(dist + 'index.html', html)
await writeFile(dist + '.nojekyll', '')
for (const path of [
  'public/logo.svg',
  'public/cover.svg',
  'LICENSE-content.txt',
  'THIRD-PARTY.txt',
])
  await copyFile(path, dist + basename(path))
console.log('GitHub Pages site created in dist/')
