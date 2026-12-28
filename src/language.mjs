const storageKey = 'pglab:language'
function initialLanguage() {
  // The browser defaults to English. Existing Node integrations use Chinese.
  if (typeof document === 'undefined') return 'zh'
  try {
    return localStorage.getItem(storageKey) === 'zh' ? 'zh' : 'en'
  } catch {
    return 'en'
  }
}
export let language = initialLanguage()
export const tr = (english, chinese) => (language === 'en' ? english : chinese)
export function setLanguage(next) {
  language = next === 'zh' ? 'zh' : 'en'
  if (typeof document === 'undefined') return
  document.documentElement.lang = tr('en', 'zh-CN')
  try {
    localStorage.setItem(storageKey, language)
  } catch {}
}
if (typeof document !== 'undefined') document.documentElement.lang = tr('en', 'zh-CN')
