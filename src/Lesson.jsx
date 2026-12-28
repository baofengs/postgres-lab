import { tr } from './language.mjs'
import React from 'react'
import {
  BookOpen,
  CodeXml,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Bookmark,
  Lightbulb,
  Clock3,
  Check,
  CircleCheck,
  CheckCheck,
  GraduationCap,
  FlaskConical,
  Copy,
  ExternalLink,
  FileCode2,
  ArrowDownToLine,
  PenLine,
  ChevronDown,
  CheckCircle2,
  BookMarked,
} from 'lucide-react'
import { inline } from './Tutor'
export const num = (n) => String(n).padStart(2, '0')
export const repo = 'https://github.com/boringcollege/postgres-by-example'
export function Lesson({
  lesson: l,
  index,
  go,
  book,
  toggleBook,
  tasksDone,
  done,
  toggleDone,
  toggleTask,
  fill,
  empty,
  report,
  ask,
  own,
  setOwn,
  openInfo,
}) {
  const t = l.tasks[index],
    minutes = Math.max(3, Math.min(12, Math.ceil(l.example.length / 250) + l.tasks.length - 1))
  return (
    <article className="lesson panel">
      <div className="overflow lessonScroll" key={l.id + '-' + index}>
        <div className={'hero' + (l.title.length > 10 ? ' wide' : '')}>
          <img src="./cover.svg" alt="" />
          <div className="lessonNumber">
            {tr('Lesson', '第')} {num(l.id)} {tr('', '课')}
          </div>
          <h1>{l.title}</h1>
          <div className="meta">
            <Clock3 />
            {minutes} {tr('min', '分钟')}
            <i />
            <FlaskConical />
            {l.tasks.length} {tr(l.tasks.length === 1 ? 'exercise' : 'exercises', '个练习')}
          </div>
        </div>
        <div className="tabs lessonTabs">
          <button className={!t ? 'active' : ''} onClick={() => go(l.id, -1)}>
            <BookOpen />
            {tr('Lesson', '课程讲解')}
          </button>
          <button
            className={t ? 'active' : ''}
            onClick={() =>
              go(
                l.id,
                t
                  ? index
                  : Math.max(
                      0,
                      l.tasks.findIndex((_, i) => !tasksDone[i]),
                    ),
              )
            }
          >
            <CodeXml />
            {tr('Practice', '动手练习')}
          </button>
          <button
            title={book ? tr('Remove bookmark', '取消收藏') : tr('Bookmark lesson', '收藏本课')}
            className={'star' + (book ? ' marked' : '')}
            onClick={toggleBook}
          >
            <Bookmark fill={book ? 'currentColor' : 'none'} />
          </button>
        </div>
        {!t ? (
          <div className="articleText">
            <p className="intro" data-anchor="intro">
              {inline(l.intro)}
            </p>
            <h3>{tr('Key ideas', '本节要点')}</h3>
            <ol>
              {l.points.map((p, i) => (
                <li key={i}>
                  <span>{i + 1}</span>
                  <div data-anchor={'point-' + i}>{inline(p)}</div>
                </li>
              ))}
            </ol>
            <aside className="tip">
              <div>
                <Lightbulb size={17} />
                <b>{tr('Tip', '小提示')}</b>
              </div>
              <p data-anchor="tip">{inline(l.tip)}</p>
            </aside>
            <div className="readingLinks">
              <a href={repo + '/blob/main/chapters/' + l.file} target="_blank" rel="noreferrer">
                {tr('Read original', '阅读原文')} <ExternalLink size={13} />
              </a>
              <button onClick={openInfo}>{tr('Practice database', '练习环境与数据')}</button>
            </div>
          </div>
        ) : (
          <div className="articleText practice">
            <div className="taskTabs">
              {l.tasks.map((x, i) => (
                <button key={i} className={i === index ? 'active' : ''} onClick={() => go(l.id, i)}>
                  {tasksDone[i] ? <Check size={14} /> : null}
                  {tr('Task', '练习')} {i + 1}
                </button>
              ))}
            </div>
            <h2>{t.title}</h2>
            <p data-anchor="prompt">{inline(t.prompt)}</p>
            <div className="taskTools">
              <button
                className="secondary"
                onClick={() => {
                  setOwn(!own)
                }}
              >
                {own ? <FileCode2 /> : <PenLine />}
                {own ? tr('Guided mode', '切到跟练') : tr('Write my own SQL', '自己写 SQL')}
              </button>
              <button className="link" onClick={openInfo}>
                {tr('View setup', '查看初始数据')}
              </button>
            </div>
            <div className="guide">
              {own
                ? tr(
                    'Your own draft is saved separately. Open a hint or load the sample solution if you need help.',
                    '独立练习会单独保存草稿。需要帮助时可查看提示或载入参考 SQL。',
                  )
                : tr(
                    'The sample solution is ready to run. Edit it to see how the result changes.',
                    '跟练模式已载入参考 SQL，可以直接运行，也可以修改后观察结果。',
                  )}
            </div>
            <details>
              <summary>
                <Lightbulb />
                {tr('Hint', '解题提示')}
                <ChevronDown />
              </summary>
              <p data-anchor="hint">{inline(t.hint)}</p>
            </details>
            <details>
              <summary>
                <CodeXml />
                {tr('Sample solution', '参考 SQL')}
                <ChevronDown />
              </summary>
              <pre data-anchor="solution">{t.solution}</pre>
              <button className="textbutton" onClick={fill}>
                <ArrowDownToLine size={15} />
                {tr('Load in editor', '载入编辑器')}
              </button>
            </details>
            <details open={report?.ran || undefined}>
              <summary>
                <GraduationCap />
                {tr('Expected result', '结果解读')}
                <ChevronDown />
              </summary>
              <p data-anchor="expected">{inline(t.expected)}</p>
            </details>
            {report?.ran && (
              <div
                className={
                  report.comparison?.includes(tr('differ', '差异')) ||
                  report.comparison?.includes(tr('did not occur', '未触发'))
                    ? 'feedback mismatch'
                    : 'feedback'
                }
              >
                {report.ok ? (
                  <>
                    <CheckCircle2 size={16} />
                    {report.ref
                      ? tr('Sample solution verified', '参考脚本已验证')
                      : report.comparison ||
                        tr(
                          'Done. Compare your output with the expected result.',
                          '执行完成，请对照上面的预期现象',
                        )}
                  </>
                ) : (
                  <button onClick={ask}>
                    {tr(
                      'Something went wrong. Ask the tutor →',
                      '这次运行出了问题，问问学习助手 →',
                    )}
                  </button>
                )}
              </div>
            )}
            <button
              className={'checkTask' + (tasksDone[index] ? ' checked' : '')}
              onClick={toggleTask}
            >
              <CircleCheck size={17} />
              {tasksDone[index]
                ? tr('Mastered', '已掌握这道题')
                : tr('Mark as mastered', '标记本题已掌握')}
            </button>
          </div>
        )}
      </div>
      <footer className="lessonFoot">
        <button
          className="prev"
          disabled={l.id === 1 && index === -1}
          onClick={() => (t ? go(l.id, index - 1) : go(l.id - 1, -1))}
        >
          <ChevronLeft />
          {t
            ? index === 0
              ? tr('Lesson', '讲解')
              : tr('Previous', '上一题')
            : tr('Previous', '上一课')}
        </button>
        {!t ? (
          <>
            <button className="skip" onClick={() => go(l.id < 57 ? l.id + 1 : 1, -1)}>
              {l.id < 57 ? tr('Next', '下一课') : tr('Start over', '回到开头')}
              <ChevronRight />
            </button>
            <button
              className="primary"
              onClick={() =>
                go(
                  l.id,
                  Math.max(
                    0,
                    l.tasks.findIndex((_, i) => !tasksDone[i]),
                  ),
                )
              }
            >
              {done ? tr('Review', '复习练习') : tr('Practice', '开始练习')}
              <ArrowRight />
            </button>
          </>
        ) : index < l.tasks.length - 1 ? (
          <button className="primary" onClick={() => go(l.id, index + 1)}>
            {tr('Next task', '下一题')}
            <ArrowRight />
          </button>
        ) : (
          <button className="primary" onClick={() => toggleDone(true)}>
            <CheckCheck />
            {l.id < 57
              ? tr('Finish & continue', '完成并进入下一课')
              : tr('Finish lesson', '完成本课')}
          </button>
        )}
      </footer>
    </article>
  )
}
