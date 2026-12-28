import { tr } from './language.mjs'
import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Plus,
  Trash2,
  X,
  Search,
  Eye,
  EyeOff,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  SlidersHorizontal,
  ListFilter,
  Plug,
  LockKeyhole,
  Cloud,
  HardDrive,
  Clock3,
  Copy,
  Server,
} from 'lucide-react'
import { agentRequest, pages } from './chat.mjs'
import './model-settings.css'

const protocols = {
  openai: {
    get label() {
      return tr('OpenAI compatible', 'OpenAI 兼容')
    },
    url: 'https://api.openai.com/v1',
    hint: 'Chat Completions',
  },
  responses: { label: 'OpenAI Responses', url: 'https://api.openai.com/v1', hint: 'Responses' },
  anthropic: { label: 'Anthropic', url: 'https://api.anthropic.com/v1', hint: 'Messages' },
}
const blank = (p) => ({
  id: p?.id,
  name: p?.name ?? '',
  protocol: p?.protocol ?? 'openai',
  baseUrl: p?.baseUrl ?? '',
  model: p?.model ?? '',
  contextSize: String(p?.contextSize ?? 32768),
  key: '',
  clearKey: false,
  persist: Boolean(p?.persist),
})

const storageLabel = (p) => (p.persist ? tr('Saved', '已保存') : tr('This tab', '仅本次'))
function storageHint(saved, persist) {
  if (persist)
    return tr(
      'This browser will remember the gateway, model and API key. Scripts on this origin can use the key. Enable only on a trusted device.',
      '网关、模型和 API Key 将在刷新后自动恢复。同源网页脚本可使用密钥，请仅在可信设备上开启。',
    )
  if (saved)
    return tr(
      'Saving will remove the stored copy. You can still use this profile until you leave this page.',
      '保存后会移除此配置和密钥的浏览器副本，当前页面仍可使用。',
    )
  return tr(
    'Use only on this page by default. Check to remember the gateway, model and API key.',
    '默认仅在当前页面使用。勾选后可记住网关、模型和 API Key。',
  )
}

export function ModelSettings({ profiles = [], currentId, onUpdate, onClose, toast }) {
  const [draft, setDraft] = useState(() =>
    blank(profiles.find((p) => p.id === currentId) ?? profiles[0]),
  )
  const [search, setSearch] = useState('')
  const [visible, setVisible] = useState(false)
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState('')
  const [models, setModels] = useState([])
  const [showList, setShowList] = useState(false)
  const [term, setTerm] = useState('')
  const [confirm, setConfirm] = useState(null)
  const dialog = useRef(null),
    request = useRef(null),
    picker = useRef(null),
    nameInput = useRef(null)
  const original = profiles.find((p) => p.id === draft.id)
  const locked = original?.readOnly
  const initial = blank(original)
  const dirty = Object.keys(initial).some((k) => initial[k] !== draft[k])
  const endpointChanged =
    original?.hasKey &&
    (draft.baseUrl.trim() !== initial.baseUrl || draft.protocol !== initial.protocol)
  const oldKey = original?.hasKey && !draft.clearKey
  const filtered = profiles.filter((p) =>
    [p.name, p.model, p.baseUrl].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  )
  const matched = models.filter((m) => m.toLowerCase().includes(term.trim().toLowerCase()))
  function edit(patch) {
    setDraft((prev) => ({ ...prev, ...patch }))
    setStatus(null)
    if ('baseUrl' in patch || 'protocol' in patch || 'key' in patch || 'clearKey' in patch) {
      setModels([])
      setShowList(false)
    }
  }
  function openProfile(profile) {
    setDraft(blank(profile))
    setSearch('')
    setTerm('')
    setModels([])
    setShowList(false)
    setVisible(false)
    setStatus(null)
    setConfirm(null)
    requestAnimationFrame(() => {
      dialog.current?.querySelector('.ms-fields')?.scrollTo(0, 0)
      if (!profile || !profile.id) nameInput.current?.focus()
    })
  }
  function navigate(profile) {
    if (profile !== null && profile?.id === draft.id) return
    if (dirty && !busy) return setConfirm({ action: 'discard', profile })
    if (profile === null) onClose()
    else openProfile(profile)
  }
  useEffect(() => {
    const previous = document.activeElement
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    if (nameInput.current && !nameInput.current.disabled) nameInput.current.focus()
    else dialog.current?.focus()
    return () => {
      request.current?.abort()
      document.body.style.overflow = overflow
      previous?.focus?.({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    const key = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        e.stopPropagation()
        dialog.current?.querySelector('.ms-search input')?.focus()
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (showList) setShowList(false)
        else if (confirm) setConfirm(null)
        else if (busy) request.current?.abort()
        else navigate(null)
      }
      if (e.key === 'Tab' && dialog.current) {
        const items = Array.from(
          dialog.current.querySelectorAll(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled)',
          ),
        ).filter((el) => el.offsetParent)
        if (!items.length) return
        const to = e.shiftKey ? items.at(-1) : items[0]
        if (
          document.activeElement === (e.shiftKey ? items[0] : items.at(-1)) ||
          !items.includes(document.activeElement)
        ) {
          e.preventDefault()
          to.focus()
        }
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  useEffect(() => {
    if (!showList) return
    const focus = picker.current?.querySelector('input')
    focus?.focus({ preventScroll: true })
    picker.current?.scrollIntoView({ block: 'nearest' })
  }, [showList])
  function invalid(text) {
    setStatus({ type: 'error', text })
  }
  async function run(action) {
    if (busy || (confirm && action !== 'delete')) return
    if (action === 'save' && (locked || (original && !dirty))) {
      onUpdate(profiles, original.id)
      onClose()
      toast(tr('Switched to ', '已切换到 ') + original.name)
      return
    }
    const body = {
      ...draft,
      name: draft.name.trim() || draft.model.trim().slice(0, 100),
      baseUrl: draft.baseUrl.trim(),
      model: draft.model.trim(),
      contextSize: Number(draft.contextSize),
    }
    if (!body.key.trim()) delete body.key
    else body.key = body.key.trim()
    if (action !== 'delete') {
      if (!body.baseUrl) return invalid(tr('Enter a gateway URL.', '请填写网关地址。'))
      try {
        const url = new URL(body.baseUrl)
        if (pages && url.protocol !== 'https:')
          return invalid(
            tr('The web edition requires an HTTPS gateway.', '在线版只支持 HTTPS 网关。'),
          )
        if (
          !['https:', 'http:'].includes(url.protocol) ||
          url.username ||
          url.password ||
          url.search ||
          url.hash
        )
          throw Error()
      } catch {
        return invalid(
          pages
            ? tr(
                'Use a full HTTPS URL. Enter the key separately.',
                '请使用完整的 HTTPS 地址，密钥请单独填写。',
              )
            : tr(
                'Use a full HTTP or HTTPS URL. Enter the key separately.',
                '请使用完整的 HTTP 或 HTTPS 地址，密钥请单独填写。',
              ),
        )
      }
      if (endpointChanged && !body.key && !body.clearKey)
        return invalid(
          tr(
            'The gateway or protocol changed. Enter the key again or clear the old one.',
            '网关或协议已变化。请重新输入密钥，或点「清除」改为无密钥连接。',
          ),
        )
      if (action !== 'models' && !body.model)
        return invalid(
          tr(
            'Enter a model ID or choose one from the list.',
            '请填写模型 ID，或从模型列表中选取。',
          ),
        )
      if (
        !Number.isInteger(body.contextSize) ||
        body.contextSize < 4096 ||
        body.contextSize > 2000000
      )
        return invalid(
          tr(
            'Enter a whole number between 4,096 and 2,000,000.',
            '上下文长度须为 4,096 至 2,000,000 之间的整数。',
          ),
        )
    }
    setStatus(null)
    setBusy(action)
    setShowList(false)
    setConfirm(null)
    const ctl = new AbortController()
    request.current = ctl
    try {
      const data = await agentRequest(
        action,
        action === 'delete' ? { id: draft.id } : body,
        ctl.signal,
      )
      if (action === 'models') {
        const names = [...new Set(data.models.filter((m) => typeof m === 'string' && m))]
        setTerm('')
        setModels(names)
        setShowList(!!names.length)
        if (!names.length)
          invalid(
            tr(
              'No models returned. You can still enter a model ID manually.',
              '接口没有返回可用模型。仍可手动输入模型 ID。',
            ),
          )
      } else if (action === 'test') {
        setStatus({
          type: 'ok',
          text: data.message || tr('Connection successful.', '连接成功，模型已响应。'),
        })
      } else if (action === 'delete') {
        const selected = data.profiles.find((p) => p.id === currentId) ?? data.profiles[0]
        onUpdate(data.profiles, selected?.id || '')
        openProfile(selected)
        setStatus({ type: 'ok', text: tr('Profile deleted.', '已删除配置。') })
      } else {
        onUpdate(data.profiles, data.profile.id)
        onClose()
        let mode = ''
        if (pages) {
          if (data.profile.persist) mode = tr(' · Saved in this browser', ' · 已保存在此浏览器')
          else if (original?.persist) mode = tr(' · Browser copy removed', ' · 已移除浏览器副本')
          else mode = tr(' · This tab only', ' · 仅本次使用')
        }
        toast(tr('Using ', '已启用 ') + data.profile.name + mode)
      }
    } catch (e) {
      if (!ctl.signal.aborted)
        invalid(
          e.code
            ? e.message
            : tr(
                'Could not connect. Check the gateway URL and network.',
                '连接失败，请检查网关地址和网络后重试。',
              ),
        )
    } finally {
      request.current = null
      setBusy('')
    }
  }
  const loadModels = () => {
    if (models.length) {
      setTerm('')
      setShowList(!showList)
    } else run('models')
  }
  return createPortal(
    <div
      className="ms-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) navigate(null)
      }}
    >
      <section
        role="dialog"
        ref={dialog}
        tabIndex={-1}
        aria-modal="true"
        aria-labelledby="ms-heading"
        className="ms-dialog"
      >
        <header>
          <span className="ms-logo">
            <SlidersHorizontal size={19} />
          </span>
          <h2 id="ms-heading">{tr('Model settings', '模型设置')}</h2>
          <button
            className="ms-icon ms-close"
            aria-label={tr('Close model settings', '关闭模型设置')}
            onClick={() => (busy ? request.current?.abort() : navigate(null))}
          >
            <X />
          </button>
        </header>
        <div className="ms-body">
          <aside className="ms-side">
            <div className="ms-aside-head">
              <span>
                {tr('Profiles ·', '我的配置 ·')} {profiles.length}
              </span>
              <button disabled={!!busy || !draft.id} onClick={() => navigate(undefined)}>
                <Plus />
                {tr('Add', '新增')}
              </button>
            </div>
            {profiles.length > 0 && (
              <label className="ms-search">
                <Search />
                <input
                  value={search}
                  placeholder={tr('Search profiles or models', '搜索配置或模型')}
                  aria-label={tr('Search profiles or models', '搜索配置或模型')}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
            )}
            <div className="ms-list overflow">
              {!draft.id && (
                <button className="ms-choice chosen" disabled>
                  <Server />
                  <span>
                    <b>{draft.name || tr('New profile', '新配置')}</b>
                    <small>{draft.model || tr('Unsaved', '待保存')}</small>
                  </span>
                </button>
              )}
              {filtered.map((p) => (
                <button
                  key={p.id}
                  className={'ms-choice' + (draft.id === p.id ? ' chosen' : '')}
                  disabled={!!busy}
                  title={p.name + ' · ' + p.model}
                  onClick={() => navigate(p)}
                >
                  {p.readOnly ? (
                    <LockKeyhole />
                  ) : !pages ? (
                    <Cloud />
                  ) : p.persist ? (
                    <HardDrive />
                  ) : (
                    <Clock3 />
                  )}
                  <span>
                    <b>{p.name}</b>
                    <small>
                      {pages && storageLabel(p) + ' · '}
                      {p.model}
                    </small>
                  </span>
                  {p.id === currentId && (
                    <i title={tr('Active', '正在使用')} aria-label={tr('Active', '正在使用')} />
                  )}
                </button>
              ))}
              {!!search && !filtered.length && (
                <div className="ms-none">{tr('No matching profiles', '没有匹配的配置')}</div>
              )}
            </div>
          </aside>
          <div className="ms-mobile">
            <select
              value={draft.id || ''}
              disabled={!!busy}
              aria-label={tr('Switch profile', '切换配置')}
              onChange={(e) => navigate(profiles.find((p) => p.id === e.target.value))}
            >
              {!draft.id && <option value="">{tr('New profile', '新配置')}</option>}
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {pages && ' · ' + storageLabel(p)}
                  {p.id === currentId ? tr(' · Active', ' · 正在使用') : ''}
                </option>
              ))}
            </select>
            <button
              className="secondary"
              disabled={!!busy || !draft.id}
              onClick={() => navigate(undefined)}
            >
              <Plus />
              {tr('Add', '新增')}
            </button>
          </div>
          <form
            autoComplete="off"
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              run('save')
            }}
          >
            <div className="ms-fields overflow">
              <div className="ms-grid">
                <label>
                  <span>{tr('Profile name', '配置名称')}</span>
                  <input
                    autoComplete="off"
                    ref={nameInput}
                    value={draft.name}
                    disabled={!!busy || locked}
                    placeholder={tr('Defaults to the model ID', '默认使用模型 ID')}
                    maxLength={100}
                    onChange={(e) => edit({ name: e.target.value })}
                  />
                </label>
                <label>
                  <span>{tr('Protocol', '接口协议')}</span>
                  <div className="ms-control">
                    <select
                      value={draft.protocol}
                      disabled={!!busy || locked}
                      onChange={(e) => edit({ protocol: e.target.value })}
                    >
                      {Object.entries(protocols).map(([id, p]) => (
                        <option key={id} value={id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown />
                  </div>
                </label>
              </div>
              <label>
                <span>
                  {tr('Gateway', '网关地址')} <small>Base URL</small>
                </span>
                <input
                  type="url"
                  spellCheck={false}
                  autoCapitalize="off"
                  placeholder={protocols[draft.protocol].url}
                  disabled={!!busy || locked}
                  value={draft.baseUrl}
                  onChange={(e) => edit({ baseUrl: e.target.value })}
                />
                <em>
                  {pages
                    ? tr(
                        'The browser connects directly. Use a trusted HTTPS gateway that supports CORS.',
                        '浏览器会直连网关。请使用可信且允许跨域（CORS）的 HTTPS 接口。',
                      )
                    : tr('Enter a version path or a full ', '可填版本路径或完整的 ') +
                      protocols[draft.protocol].hint +
                      tr(' endpoint.', ' 接口地址。')}
                </em>
              </label>
              <div>
                <div className="ms-field-heading">
                  <label htmlFor="ms-key">
                    API Key <small>{tr('Optional', '可选')}</small>
                  </label>
                  {!locked && (oldKey || draft.clearKey || draft.key) && (
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => {
                        edit({ key: '', clearKey: !!original?.hasKey && !draft.clearKey })
                        setVisible(false)
                      }}
                    >
                      {draft.clearKey ? tr('Keep existing key', '沿用原密钥') : tr('Clear', '清除')}
                    </button>
                  )}
                </div>
                <div className="ms-control">
                  <input
                    id="ms-key"
                    type={visible ? 'text' : 'password'}
                    spellCheck={false}
                    autoCapitalize="off"
                    autoComplete="new-password"
                    disabled={!!busy || locked}
                    value={draft.key}
                    placeholder={
                      oldKey
                        ? endpointChanged
                          ? tr('Gateway changed. Enter key again.', '网关已更改，请重新输入')
                          : tr('Key saved. Leave blank to reuse it.', '已设置，留空沿用原密钥')
                        : draft.clearKey
                          ? tr('The key will be removed when you save.', '保存后将移除原密钥')
                          : tr('Leave blank if no key is required', '网关无需认证时可留空')
                    }
                    onChange={(e) => edit({ key: e.target.value, clearKey: false })}
                  />
                  <button
                    type="button"
                    title={
                      visible ? tr('Hide new key', '隐藏新密钥') : tr('Show new key', '显示新密钥')
                    }
                    disabled={!draft.key}
                    onClick={() => setVisible(!visible)}
                  >
                    {visible ? <EyeOff /> : <Eye />}
                  </button>
                </div>
              </div>
              <div>
                <div className="ms-field-heading">
                  <label htmlFor="ms-model">{tr('Model ID', '模型 ID')}</label>
                  {!locked && (
                    <button
                      type="button"
                      aria-expanded={showList}
                      disabled={!!busy}
                      onClick={loadModels}
                    >
                      {busy === 'models' ? <LoaderCircle className="spin" /> : <ListFilter />}
                      {models.length
                        ? tr('Choose model (', '选择模型 (') + models.length + ')'
                        : tr('Fetch models', '获取模型列表')}
                    </button>
                  )}
                </div>
                <input
                  id="ms-model"
                  disabled={!!busy || locked}
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  placeholder={tr('Type an ID or select a model', '手动填写或从列表中选择')}
                  value={draft.model}
                  onChange={(e) => edit({ model: e.target.value })}
                />
                {showList && (
                  <div ref={picker} className="ms-picker">
                    <label className="ms-search">
                      <Search />
                      <input
                        value={term}
                        aria-label={tr('Search model IDs', '搜索模型 ID')}
                        placeholder={tr('Search model IDs', '搜索模型 ID')}
                        onChange={(e) => setTerm(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            if (matched.length) {
                              edit({ model: matched[0] })
                              setShowList(false)
                            }
                          }
                        }}
                      />
                      <button
                        type="button"
                        title={tr('Close list', '关闭列表')}
                        onClick={() => setShowList(false)}
                      >
                        <X />
                      </button>
                    </label>
                    <div className="overflow">
                      {matched.slice(0, 150).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            edit({ model: m })
                            setShowList(false)
                          }}
                        >
                          <span>{m}</span>
                          {m === draft.model && <Check />}
                        </button>
                      ))}
                      {!matched.length && (
                        <div className="ms-none">
                          {tr(
                            'No matches. Enter a model ID manually.',
                            '未匹配到模型，可以手动输入。',
                          )}
                        </div>
                      )}
                      {matched.length > 150 && (
                        <div className="ms-none">
                          {tr(
                            'Showing the first 150 models. Narrow your search.',
                            '仅显示前 150 项，请缩小搜索范围。',
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
              <label>
                <span>
                  {tr('Context window', '上下文长度')} <small>tokens</small>
                </span>
                <input
                  type="number"
                  min={4096}
                  max={2000000}
                  inputMode="numeric"
                  value={draft.contextSize}
                  disabled={!!busy || locked}
                  onChange={(e) => edit({ contextSize: e.target.value })}
                />
                <em>
                  {tr(
                    'Enter the model limit. Long chats and quotes are shortened automatically.',
                    '按模型可用上限填写。过长的历史和引用将自动精简。',
                  )}
                </em>
              </label>
              {locked ? (
                <div className="ms-note">
                  <LockKeyhole />
                  <span>
                    {tr(
                      'Read-only preset. Duplicate this profile to add your own key.',
                      '由开发者预设，只读。可复制配置后填写自己的密钥。',
                    )}
                  </span>
                </div>
              ) : (
                <div className={pages ? 'ms-saving ms-browser' : 'ms-saving'}>
                  <label>
                    <input
                      type="checkbox"
                      aria-describedby="ms-storage-hint"
                      checked={draft.persist}
                      disabled={!!busy}
                      onChange={(e) => edit({ persist: e.target.checked })}
                    />
                    {pages
                      ? tr('Save in this browser', '保存在此浏览器')
                      : tr('Keep after restart', '重启后保留此配置')}
                  </label>
                  <em id="ms-storage-hint" aria-live="polite">
                    {pages
                      ? storageHint(original?.persist, draft.persist)
                      : draft.persist
                        ? tr(
                            'Stores this profile and key in a plaintext file readable by your user account.',
                            '配置和密钥将明文保存在仅当前用户可读的本机文件中。',
                          )
                        : tr(
                            'Kept in memory until you stop the local server.',
                            '仅保存在本次服务内存中。关闭服务后需重新配置。',
                          )}
                  </em>
                </div>
              )}
            </div>
            {status && (
              <div className={'ms-message ms-' + status.type} role="status">
                {status.type === 'ok' ? <CircleCheck /> : <CircleAlert />}
                <span>{status.text}</span>
              </div>
            )}
            <footer>
              {confirm ? (
                <div className="ms-confirm">
                  <span>
                    {confirm.action === 'delete'
                      ? tr('Delete this profile?', '删除这份模型配置？')
                      : tr('Discard unsaved edits?', '放弃尚未保存的更改？')}
                  </span>
                  <button type="button" onClick={() => setConfirm(null)}>
                    {tr('Cancel', '取消')}
                  </button>
                  <button
                    type="button"
                    className="ms-delete"
                    onClick={() => {
                      if (confirm.action === 'delete') run('delete')
                      else if (confirm.profile === null) onClose()
                      else openProfile(confirm.profile)
                    }}
                  >
                    {confirm.action === 'delete'
                      ? tr('Delete', '确认删除')
                      : tr('Discard', '放弃更改')}
                  </button>
                </div>
              ) : (
                <>
                  {locked ? (
                    <button
                      type="button"
                      disabled={!!busy}
                      className="ms-clone"
                      onClick={() =>
                        openProfile({
                          ...original,
                          id: undefined,
                          name: draft.name + tr(' copy', ' 副本'),
                          persist: false,
                        })
                      }
                    >
                      <Copy />
                      {tr('Duplicate profile', '复制配置')}
                    </button>
                  ) : (
                    original && (
                      <button
                        type="button"
                        className="ms-delete"
                        disabled={!!busy}
                        onClick={() => setConfirm({ action: 'delete' })}
                      >
                        <Trash2 />
                        {tr('Delete', '删除')}
                      </button>
                    )
                  )}
                  <div className="ms-actions">
                    {busy ? (
                      <button
                        type="button"
                        onClick={() => request.current?.abort()}
                        className="secondary"
                      >
                        <LoaderCircle className="spin" />
                        {tr('Cancel request', '取消请求')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="secondary"
                        title={tr(
                          'Send a short test message to this gateway',
                          '向已填写的网关发送一条简短测试消息',
                        )}
                        onClick={() => run('test')}
                      >
                        <Plug />
                        {tr('Test connection', '测试连接')}
                      </button>
                    )}
                    <button type="submit" className="primary" disabled={!!busy}>
                      {locked || (original && !dirty)
                        ? tr('Use this model', '使用此模型')
                        : tr('Save and use', '保存并使用')}
                    </button>
                  </div>
                </>
              )}
            </footer>
          </form>
        </div>
      </section>
    </div>,
    document.body,
  )
}
