import { tr } from './language.mjs'
import React, { useEffect, useRef, useState } from 'react'
import { EditorState } from '@codemirror/state'
import {
  EditorView,
  lineNumbers,
  keymap,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import {
  autocompletion,
  completionKeymap,
  closeBrackets,
  closeBracketsKeymap,
} from '@codemirror/autocomplete'
import { bracketMatching, syntaxHighlighting, HighlightStyle } from '@codemirror/language'
import { sql, PostgreSQL } from '@codemirror/lang-sql'
import { tags } from '@lezer/highlight'
import { format } from 'sql-formatter'
import {
  Maximize2,
  Minimize2,
  Copy,
  RotateCcw,
  Play,
  LoaderCircle,
  CodeXml,
  Database,
  TerminalSquare,
} from 'lucide-react'
const style = HighlightStyle.define([
  { tag: tags.keyword, color: '#c6a4ff', fontWeight: 550 },
  { tag: [tags.name, tags.variableName], color: '#c1dcfa' },
  { tag: [tags.typeName, tags.standard(tags.name)], color: '#85caff' },
  { tag: tags.number, color: '#ffba87' },
  { tag: tags.string, color: '#98e1bd' },
  { tag: tags.comment, color: '#8f9bb4' },
  { tag: tags.operator, color: '#92d6ff' },
  { tag: [tags.punctuation, tags.bracket], color: '#cbd1ed' },
])
const theme = EditorView.theme(
  {
    '&': { height: '100%', color: '#e3e8ff', backgroundColor: 'transparent', fontSize: '14px' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': {
      fontFamily: '"SFMono-Regular",Menlo,Consolas,monospace',
      lineHeight: '1.76',
      fontVariantLigatures: 'none',
      overflow: 'auto',
    },
    '.cm-content': { caretColor: 'white', padding: '15px 0 40px' },
    '.cm-gutters': {
      backgroundColor: '#191d2e',
      border: '0',
      color: '#67738f',
      padding: '0 8px 0 11px',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      padding: '0 8px 0 5px',
      minWidth: '25px',
      fontSize: '12px',
    },
    '.cm-line': { padding: '0 15px 0 6px' },
    '.cm-activeLine,.cm-activeLineGutter': { background: 'transparent' },
    '&.cm-focused .cm-activeLine': { background: '#ffffff08' },
    '&.cm-focused .cm-activeLineGutter': { color: '#ccd1ed' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
      backgroundColor: '#404a78 !important',
    },
    '.cm-cursor': { borderLeftColor: '#ddd7ff' },
    '.cm-tooltip': {
      background: '#252c42',
      color: 'white',
      border: '1px solid #404766',
      borderRadius: '6px',
    },
  },
  { dark: true },
)
export function Editor({
  value,
  onChange,
  run,
  reset,
  busy,
  expanded,
  expand,
  copy,
  toast,
  mode,
  openInfo,
}) {
  const parent = useRef(),
    view = useRef(),
    latest = useRef(),
    [selection, setSelection] = useState(false)
  latest.current = { onChange, run }
  useEffect(() => {
    const v = (view.current = new EditorView({
      parent: parent.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          history(),
          highlightSpecialChars(),
          drawSelection(),
          bracketMatching(),
          closeBrackets(),
          sql({ dialect: PostgreSQL, upperCaseKeywords: true }),
          autocompletion(),
          syntaxHighlighting(style),
          theme,
          highlightActiveLine(),
          highlightActiveLineGutter(),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({
            'aria-label': tr('SQL editor', 'SQL 编辑器'),
            spellcheck: 'false',
            autocorrect: 'off',
            autocapitalize: 'none',
          }),
          keymap.of([
            {
              key: 'Mod-Enter',
              run: () => {
                execute()
                return true
              },
            },
            ...defaultKeymap,
            ...historyKeymap,
            ...completionKeymap,
            ...closeBracketsKeymap,
            indentWithTab,
          ]),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) latest.current.onChange(u.state.doc.toString())
            if (u.selectionSet) setSelection(!u.state.selection.main.empty)
          }),
        ],
      }),
    }))
    return () => v.destroy()
  }, [])
  useEffect(() => {
    const v = view.current
    if (value !== v.state.doc.toString())
      v.dispatch({
        changes: { from: 0, to: v.state.doc.length, insert: value },
        selection: { anchor: 0 },
        scrollIntoView: true,
      })
  }, [value])
  function execute() {
    const { state: s } = view.current,
      r = s.selection.main
    latest.current.run(r.empty ? s.doc.toString() : s.sliceDoc(r.from, r.to), !r.empty)
  }
  function beautify() {
    if (/^\s*\\/m.test(value) || value.includes('$$') || /^\s*--\s*@/m.test(value))
      return toast(
        tr(
          'Original formatting kept for special commands and function bodies.',
          '含特殊命令或函数体，保留原格式',
        ),
      )
    try {
      onChange(
        format(value, {
          language: 'postgresql',
          keywordCase: 'upper',
          tabWidth: 2,
          linesBetweenQueries: 1,
        }),
      )
      toast(tr('SQL formatted', 'SQL 已格式化'))
    } catch {
      toast(tr('Check the syntax before formatting', '请检查语法后再格式化'))
    }
  }
  return (
    <section className="editor">
      <div className="editorHead">
        <b>
          <TerminalSquare size={18} />
          {tr('SQL editor', 'SQL 编辑器')}
        </b>
        <div className="tools">
          <button onClick={beautify} title={tr('Format SQL', '格式化 SQL')}>
            <CodeXml /> <span>{tr('Format', '格式化')}</span>
          </button>
          <i />
          <button onClick={() => copy(value)} title={tr('Copy SQL', '复制 SQL')}>
            <Copy />
          </button>
          <button onClick={reset} title={tr('Reset SQL', '重置当前代码')}>
            <RotateCcw />
          </button>
          <button
            onClick={expand}
            title={expanded ? tr('Exit focus mode', '退出专注模式') : tr('Focus mode', '专注模式')}
          >
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </button>
        </div>
      </div>
      <div className="editArea" ref={parent} />
      <div className="editorFoot">
        <button
          onClick={openInfo}
          className="dbHint"
          title={tr('View database and setup', '查看练习环境和初始化数据')}
        >
          <Database size={14} />
          <span>{mode ? tr('Data ready', '已准备练习数据') : tr('Sandbox', '独立练习库')}</span>
          <i>·</i>
          {tr('Resets each run', '每次运行重置')}
        </button>
        <button className="run" disabled={busy} onClick={execute}>
          {busy ? (
            <LoaderCircle className="spin" size={17} />
          ) : (
            <Play size={15} fill="currentColor" />
          )}
          {busy
            ? tr('Running', '运行中')
            : selection
              ? tr('Run selection', '运行选中')
              : tr('Run SQL', '运行 SQL')}
          <kbd>⌘ ↵</kbd>
        </button>
      </div>
    </section>
  )
}
