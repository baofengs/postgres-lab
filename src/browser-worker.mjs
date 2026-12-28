import { sandbox, setEngineFiles } from './browser-engine.mjs'

// Serve compressed assets independent of the host's MIME and gzip settings.
async function unpack(file) {
  const res = await fetch(file)
  if (!res.ok) throw Error('数据库资源下载失败，请刷新页面。')
  const body = res.body.pipeThrough(new DecompressionStream('gzip'))
  return new Response(body)
}
async function loadEngine() {
  const [pgliteWasmModule, initdbWasmModule, fsBundle] = await Promise.all(
    __DATABASE_FILES__.map(async (file, index) => {
      const data = await unpack(file)
      return index === 2 ? data.blob() : WebAssembly.compile(await data.arrayBuffer())
    }),
  )
  setEngineFiles({ pgliteWasmModule, initdbWasmModule, fsBundle })
}
let ready
self.onmessage = async ({ data }) => {
  try {
    ready ??= loadEngine()
    await ready
    self.postMessage({ ready: true })
    const result = await sandbox(data.lesson, data.task, data.sql)
    self.postMessage({ result })
  } catch (error) {
    self.postMessage({ error: error.message || '浏览器未能启动数据库。请刷新页面后重试。' })
  }
}
