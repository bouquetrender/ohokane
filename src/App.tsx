import { useEffect, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Ellipsis, Plus } from 'lucide-react'
import { localDate, money, moveMonth, summarize, two, type Entry, type Ledger } from './ledger'
import { readLedger } from './storage'
import { Editor } from './Editor'
import { DataMenu } from './DataMenu'
import { Sheet } from './Sheet'
import { EmptyBook } from './EmptyBook'
import { ExpenseStats } from './ExpenseStats'
import { useTheme } from './theme'

type Panel = 'month' | 'data' | 'new' | 'stats' | Entry | null

function MonthPicker({ month, select, close }: {
  month: string; select: (value: string) => void; close: () => void
}) {
  const [year, setYear] = useState(Number(month.slice(0, 4)))
  return (
    <Sheet title="选择月份" close={close}>
      <div className="flex items-center justify-between">
        <button className="icon-btn" aria-label="上一年" disabled={year === 1000} onClick={() => setYear(year - 1)}><ChevronLeft /></button>
        <strong>{year} 年</strong>
        <button className="icon-btn" aria-label="下一年" disabled={year === 9999} onClick={() => setYear(year + 1)}><ChevronRight /></button>
      </div>
      <div className="grid grid-cols-4 gap-2 my-6">
        {Array.from({ length: 12 }, (_, index) => {
          const value = year + '-' + two(index + 1)
          return <button key={value} className="choice" aria-pressed={month === value}
            onClick={() => select(value)}>{index + 1} 月</button>
        })}
      </div>
      <button className="primary" onClick={() => select(localDate().slice(0, 7))}>回到本月</button>
    </Sheet>
  )
}

function dayTitle(value: string, today: string) {
  const date = new Date(value + 'T12:00:00')
  const label = today === value ? '今天' : '周' + '日一二三四五六'[date.getDay()]
  return date.getMonth() + 1 + ' 月 ' + date.getDate() + ' 日 · ' + label
}

export default function App() {
  const [theme, setTheme] = useTheme()
  const [today, setToday] = useState(localDate())
  const [month, setMonth] = useState(today.slice(0, 7))
  const [ledger, setLedger] = useState<Ledger>()
  const [panel, setPanel] = useState<Panel>(null)
  const [error, setError] = useState('')
  const [offlineFailed, setOfflineFailed] = useState(false)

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
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      setToday(localDate())
      void load()
    }
    refresh()
    window.addEventListener('offline-unavailable', unavailable)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('offline-unavailable', unavailable)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  const close = () => setPanel(null)
  function select(value: string) {
    setMonth(value)
    close()
    window.scrollTo(0, 0)
  }
  async function updated(date?: string) {
    await load()
    if (date) select(date.slice(0, 7))
    else close()
  }

  const { expense, income, balance, days } = summarize(ledger?.entries ?? [], month)
  const ready = !!ledger && !error
  return (
    <main className="book">
      <header className="book-header flex items-center justify-between -mx-3 px-3">
        <h1>
          <button className="wordmark" aria-label="ohokane，返回顶部"
            onClick={() => window.scrollTo({ top: 0, behavior: 'instant' })}>
            <span aria-hidden="true"/>ohokane
          </button>
        </h1>
        <button className="icon-btn relative -mr-2" aria-label="搜索账单、月度预算、主题与账本数据" disabled={!ready} onClick={() => setPanel('data')}>
          <Ellipsis size={25} strokeWidth={2.6}/>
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
          <button className="block mt-6 max-w-full text-left" aria-haspopup="dialog"
            title="查看支出分类统计" onClick={() => setPanel('stats')}>
            <span className="muted flex items-center gap-1 mb-1 text-sm">
              {month === today.slice(0, 7) ? '本月支出' : '当月支出'}<ChevronRight size={14}/>
            </span>
            <span className={'block total ' + (expense >= 1e10 ? 'long' : expense >= 1e8 ? 'medium' : '')}>
              <span>¥</span>{money(expense)}
            </span>
          </button>
          <div className="figures">
            <div><span>收入</span><b>¥ {money(income)}</b></div>
            <div><span>结余</span><b>{balance < 0 ? '−' : ''}¥ {money(Math.abs(balance))}</b></div>
          </div>
        </section>
        {days.size === 0 ? <div className="empty">
          <EmptyBook/>
          <p>这个月还没有记录</p>
        </div> :
        <div className="entries">
          {[...days].map(([date, items]) => <section key={date}>
            <h2 className="text-sm muted mb-2">{dayTitle(date, today)}</h2>
            {items.map(entry => <button key={entry.id} className="entry" onClick={() => setPanel(entry)}>
              <span className="truncate">{entry.category}</span>
              <span className="muted truncate text-sm">{entry.note}</span>
              <span className={entry.kind === 'income' ? 'positive' : ''}>
                {entry.kind === 'income' ? '+' : '−'}{money(entry.cents)}
              </span>
            </button>)}
          </section>)}
        </div>}
        <footer>
          <button aria-label="记一笔" className="add" onClick={() => setPanel('new')}><Plus size={30}/></button>
        </footer>
      </>}
      {panel === 'month' && <MonthPicker month={month} select={select} close={close}/>}
      {ledger && panel === 'stats' && <ExpenseStats entries={ledger.entries} month={month} close={close}/>}
      {ledger && panel === 'data' && <DataMenu ledger={ledger} month={month} close={close} updated={updated} reload={load}
        theme={theme} setTheme={setTheme}/>}
      {ledger && (panel === 'new' || (panel && typeof panel === 'object')) &&
        <Editor entry={panel === 'new' ? undefined : panel} categories={ledger.customCategories}
          month={month} close={close} updated={updated}/>}
    </main>
  )
}
