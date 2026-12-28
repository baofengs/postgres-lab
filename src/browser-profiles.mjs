import { tr } from './language.mjs'
import { GatewayError, prepare } from './agent-config.mjs'

// Separate installations on the same host. The browser's security boundary is
// still the origin, so a script running there could use the stored CryptoKey.
const folder = typeof location === 'undefined' ? '/' : new URL('.', location.href).pathname
const database = 'postgres-lab:ai:' + folder
const storeName = 'profiles'
const encoder = new TextEncoder()

// One atomic operation per record. Wait for the transaction to commit before
// updating the in-memory profile or acknowledging an edit/removal to the UI.
function transact(mode, perform) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(database, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(storeName, { keyPath: 'id' })
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      try {
        const tx = db.transaction(storeName, mode)
        tx.onabort = () => reject(tx.error)
        const action = perform(tx.objectStore(storeName))
        tx.oncomplete = () => resolve(action.result)
      } catch (e) {
        reject(e)
      } finally {
        db.close()
      }
    }
  })
}

function parameters(id, iv) {
  return { name: 'AES-GCM', iv, additionalData: encoder.encode(id) }
}

export async function saveBrowserProfile(profile) {
  try {
    // Rotate the non-exportable wrapping key on each save. Keep the entire
    // profile encrypted so the gateway and API key cannot be edited separately.
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ])
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const { id } = profile
    const data = await crypto.subtle.encrypt(
      parameters(id, iv),
      key,
      encoder.encode(JSON.stringify(profile)),
    )
    await transact('readwrite', (store) => store.put({ id, key, iv, data }))
  } catch {
    throw new GatewayError(
      tr(
        'Could not save this profile. Enable site storage or uncheck the box for temporary use.',
        '浏览器未能保存配置。请允许网站存储，或取消勾选后仅在本次使用。',
      ),
      'storage',
    )
  }
}

export async function removeBrowserProfile(id) {
  try {
    await transact('readwrite', (store) => store.delete(id))
  } catch {
    throw new GatewayError(
      tr(
        'Could not remove the saved copy. Check site storage permissions.',
        '未能移除浏览器中的配置。请检查网站存储权限后重试。',
      ),
      'storage',
    )
  }
}

async function decode({ id, key, iv, data }) {
  const bytes = await crypto.subtle.decrypt(parameters(id, iv), key, data)
  const value = JSON.parse(new TextDecoder().decode(bytes))
  if (typeof id !== 'string' || !id || id !== value.id || value.persist !== true)
    throw Error('Invalid stored profile')
  const p = prepare(value, { id }, 'save')
  if (new URL(p.baseUrl).protocol !== 'https:') throw Error('Invalid gateway')
  return p
}

export async function readBrowserProfiles() {
  let records
  try {
    records = await transact('readonly', (store) => store.getAll(undefined, 64))
  } catch {
    throw new GatewayError(
      tr(
        'Cannot read browser profiles. Check site permissions or use temporary profiles.',
        '无法读取浏览器配置。请检查网站存储权限，仍可使用临时配置。',
      ),
      'storage',
    )
  }
  const loaded = await Promise.allSettled(records.map(decode))
  const profiles = loaded.filter((r) => r.status === 'fulfilled').map((r) => r.value)
  const warning =
    profiles.length < records.length
      ? tr(
          'Some saved profiles could not be restored. Add them again.',
          '部分浏览器配置无法恢复，请重新添加。',
        )
      : ''
  return { profiles, warning }
}
