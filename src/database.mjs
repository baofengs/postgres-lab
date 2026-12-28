import { language, tr } from './language.mjs'
let worker,
  queue = Promise.resolve()
function runBrowser(lesson, task, sql) {
  return new Promise((resolve, reject) => {
    if (!globalThis.WebAssembly || !globalThis.DecompressionStream)
      throw Error(
        tr(
          'Use a current version of Chrome, Safari or Firefox with WebAssembly and stream decompression.',
          '浏览器不支持 WebAssembly 或流式解压，请用新版 Chrome、Safari 或 Firefox。',
        ),
      )
    worker ??= new Worker(__DB_WORKER__, { type: 'module' })
    function stop(reason) {
      clearTimeout(timer)
      worker.terminate()
      worker = null
      reject(Error(reason))
    }
    let timer = setTimeout(
      () =>
        stop(
          tr(
            'Database download timed out. Check your connection and try again.',
            '数据库下载超时，请检查网络后重试。',
          ),
        ),
      90000,
    )
    worker.onerror = () =>
      stop(
        tr(
          'Could not start PostgreSQL. Refresh and try again.',
          '无法启动浏览器数据库，请刷新页面重试。',
        ),
      )
    worker.onmessage = ({ data }) => {
      clearTimeout(timer)
      if (data.ready) {
        timer = setTimeout(
          () =>
            stop(
              tr(
                'The database was reset after 15 seconds. Try a smaller query.',
                '执行超过 15 秒，已重置练习库。请缩小数据规模。',
              ),
            ),
          15000,
        )
        return
      }
      if (data.error) return stop(data.error)
      resolve(data.result)
    }
    worker.postMessage({ lesson, task, sql, language })
  })
}
export async function query(lesson, task, sql) {
  if (__PAGES__) {
    const job = queue.then(() => runBrowser(lesson, task, sql))
    queue = job.catch(() => {})
    return job
  }
  const res = await fetch('/api/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Postgres-Lab': '1' },
    body: JSON.stringify({ id: lesson.id, task, sql, language }),
  })
  const data = await res.json()
  if (!res.ok) throw Error(data.error)
  return data
}
