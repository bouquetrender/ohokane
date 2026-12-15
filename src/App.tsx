import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Ellipsis, Plus } from 'lucide-react'
import { localDate, money, moveMonth, summarize, type Entry, type Ledger } from './ledger'
import { readLedger } from './storage'
import { Editor } from './Editor'
import { DataMenu } from './DataMenu'
import { EmptyBook } from './EmptyBook'
import { ExpenseStats } from './ExpenseStats'
import { useTheme } from './theme'
import { Calendar } from './Calendar'
import { HoldButton } from './HoldButton'
import { useUndo } from './useUndo'
import { useBackupReminder } from './useBackupReminder'

type Panel = 'month' | 'data' | 'stats' | { item?: Entry; copy?: boolean; date?: string } | null

function dayTitle(value: string, today: string) {
  const date = new Date(value + 'T12:00:00')
  const label = today === value ? '今天' : '周' + '日一二三四五六'[date.getDay()]
  return date.getMonth() + 1 + ' 月 ' + date.getDate() + ' 日 · ' + label
}

export default function App() {
  const [theme, setTheme] = useTheme()
  const [today, setToday] = useState(localDate())
  const [selectedMonth, setMonth] = useState('')
  const month = selectedMonth || today.slice(0, 7)
  const [ledger, setLedger] = useState<Ledger>()
  const [panel, setPanel] = useState<Panel>(null)
  const book = useRef<HTMLElement>(null)
  const panelOpen = panel !== null
  const [error, setError] = useState('')
  const [offlineFailed, setOfflineFailed] = useState(false)

  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem('ohokane.private') === 'true' } catch { return false }
  })
  const undo = useUndo(load)
  const reminder = useBackupReminder(ledger, today)

  function togglePrivacy() {
    setHidden(!hidden)
    try { localStorage.setItem('ohokane.private', String(!hidden)) } catch { /* 仅本次生效 */ }
  }

  async function load() {
    try {
      setLedger(await readLedger())
      setError('')
    } catch {
      setError('无法读取本地账本，请检查设备存储空间并重新打开。')
    }
  }

  useEffect(() => {
    const unavailable = () => setOfflineFailed(true)
    let midnight: number
    const refresh = () => {
      window.clearTimeout(midnight)
      if (document.visibilityState !== 'visible') return
      const now = new Date()
      const current = localDate(now)
      setToday(current)
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      midnight = window.setTimeout(refresh, tomorrow.getTime() - now.getTime() + 100)
      void load()
    }
    refresh()
    window.addEventListener('offline-unavailable', unavailable)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(midnight)
      window.removeEventListener('offline-unavailable', unavailable)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  useLayoutEffect(() => {
    if (!panelOpen) return
    // iOS 上仅隐藏滚动条仍可能滚动背景。弹窗期间把原位置保留在固定的首页内。
    const page = book.current!
    const offset = window.scrollY
    page.classList.add('locked')
    page.scrollTop = offset
    return () => {
      const restore = page.scrollTop
      page.classList.remove('locked')
      window.scrollTo(0, restore)
    }
  }, [panelOpen])

  const close = () => setPanel(null)
  function select(value: string) {
    setMonth(today.startsWith(value) ? '' : value)
    const page = panelOpen ? book.current! : window
    page.scrollTo(0, 0)
    close()
  }
  async function updated(date?: string, deleted?: Entry) {
    if (deleted) undo.setDeleted(deleted)
    await load()
    if (date) select(date.slice(0, 7))
    else close()
  }

  const { expense, income, balance, days } = summarize(ledger?.entries ?? [], month)
  const ready = !!ledger && !error
  return (
    <main ref={book} className="book">
      <header className="book-header flex items-center justify-between -mx-3 px-3">
        <h1>
          <button className="wordmark" aria-label="ohokane，返回顶部"
            onClick={() => window.scrollTo({ top: 0, behavior: 'instant' })}>
            <span aria-hidden="true"/>ohokane
          </button>
        </h1>
        <button className="icon-btn relative -mr-2" aria-label={reminder.due ? '设置，有备份提醒' : '设置与账本数据'} disabled={!ready} onClick={() => setPanel('data')}>
          <Ellipsis size={25} strokeWidth={2.6}/>
          {reminder.due && <span className="reminder-dot"/>}
        </button>
      </header>
      {offlineFailed && <p role="alert" className="muted mt-4">离线资源未能下载，请联网后重新打开。</p>}
      {error && <p role="alert" className="error mt-8">{error}</p>}
      {ready && <>
        <section className="summary" aria-label="月度汇总">
          <div className="flex items-center justify-between">
            <button className="month" onClick={() => setPanel('month')}>
              {month.slice(0, 4)} 年 {Number(month.slice(5))} 月 <ChevronDown size={16}/>
            </button>
            <div className="flex -mr-3">
              <button aria-label="上个月" className="icon-btn" disabled={month === '1000-01'}
                onClick={() => select(moveMonth(month, -1))}><ChevronLeft size={21}/></button>
              <button aria-label="下个月" className="icon-btn" disabled={month === '9999-12'}
                onClick={() => select(moveMonth(month, 1))}><ChevronRight size={21}/></button>
            </div>
          </div>
          <HoldButton className="hold block mt-6 max-w-full text-left" aria-haspopup="dialog"
            title="点击查看统计，长按隐藏或显示金额" onHold={togglePrivacy} onClick={() => setPanel('stats')}>
            <span className="muted flex items-center gap-1 mb-1 text-sm">
              {month === today.slice(0, 7) ? '本月支出' : '当月支出'}<ChevronRight size={14}/>
            </span>
            <span className={'block total ' + (hidden ? '' : expense >= 1e10 ? 'long' : expense >= 1e8 ? 'medium' : '')}>
              <span>¥</span>{hidden ? '****' : money(expense)}
            </span>
          </HoldButton>
          <div className="figures">
            <div><span>收入</span><b>¥ {hidden ? '****' : money(income)}</b></div>
            <div><span>结余</span><b>{!hidden && balance < 0 ? '−' : ''}¥ {hidden ? '****' : money(Math.abs(balance))}</b></div>
          </div>
        </section>
        {days.size === 0 ? <div className="empty">
          <EmptyBook/>
          <p>这个月还没有记录</p>
        </div> :
        <div className="entries">
          {[...days].map(([date, items]) => <section key={date}>
            <h2 className="text-sm muted mb-2">{dayTitle(date, today)}</h2>
            {items.map(entry => <HoldButton key={entry.id} className="entry hold" title="点击编辑，长按复制到今天"
              onClick={() => setPanel({ item: entry })} onHold={() => setPanel({ item: entry, copy: true })}>
              <span className="truncate">{entry.category}</span>
              <span className="muted truncate text-sm">{entry.note}</span>
              <span className={!hidden && entry.kind === 'income' ? 'positive' : ''}>
                {hidden ? '****' : (entry.kind === 'income' ? '+' : '−') + money(entry.cents)}
              </span>
            </HoldButton>)}
          </section>)}
        </div>}
        <footer>
          <button aria-label="记一笔" className="add" onClick={() => setPanel({ date: today.startsWith(month) ? today : month + '-01' })}><Plus size={30}/></button>
        </footer>
      </>}
      {!panel && undo.notice}
      {ledger && panel === 'month' && <Calendar initialMonth={month} entries={ledger.entries}
        select={select} add={date => setPanel({ date })} close={close}/>}
      {ledger && panel === 'stats' && <ExpenseStats entries={ledger.entries} month={month} close={close}/>}
      {ledger && panel === 'data' && <DataMenu ledger={ledger} month={month} close={close} updated={updated} reload={load}
        theme={theme} setTheme={setTheme} reminder={reminder} undo={undo} hidden={hidden} togglePrivacy={togglePrivacy}/>}
      {ledger && panel && typeof panel === 'object' &&
        <Editor {...panel} ledger={ledger} reload={load} close={close} updated={updated}/>}
    </main>
  )
}
