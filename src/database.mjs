let worker,
  queue = Promise.resolve()
function runBrowser(lesson, task, sql) {
  return new Promise((resolve, reject) => {
    if (!globalThis.WebAssembly || !globalThis.DecompressionStream)
      throw Error('浏览器不支持 WebAssembly 或流式解压，请用新版 Chrome、Safari 或 Firefox。')
    worker ??= new Worker(__DB_WORKER__, { type: 'module' })
    function stop(reason) {
      clearTimeout(timer)
      worker.terminate()
      worker = null
      reject(Error(reason))
    }
    let timer = setTimeout(() => stop('数据库下载超时，请检查网络后重试。'), 90000)
    worker.onerror = () => stop('无法启动浏览器数据库，请刷新页面重试。')
    worker.onmessage = ({ data }) => {
      clearTimeout(timer)
      if (data.ready) {
        timer = setTimeout(() => stop('执行超过 15 秒，已重置练习库。请缩小数据规模。'), 15000)
        return
      }
      if (data.error) return stop(data.error)
      resolve(data.result)
    }
    worker.postMessage({ lesson, task, sql })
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
    body: JSON.stringify({ id: lesson.id, task, sql }),
  })
  const data = await res.json()
  if (!res.ok) throw Error(data.error)
  return data
}
