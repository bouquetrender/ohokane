import { useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { localDate, money, monthLength, moveMonth, summarize, two, type Entry } from './ledger'
import { Sheet } from './Sheet'

function compact(cents: number) {
  if (!cents) return ''
  if (cents >= 1e6) return Number((cents / 1e6).toFixed(1)) + '万'
  return String(cents / 100)
}

export function Calendar({ initialMonth, entries, select, add, close }: {
  initialMonth: string; entries: Entry[]
  select: (month: string) => void; add: (date: string) => void; close: () => void
}) {
  const [month, setMonth] = useState(initialMonth)
  const [picking, setPicking] = useState(false)
  const [year, setYear] = useState(Number(month.slice(0, 4)))
  const [selected, setSelected] = useState('')
  const today = localDate()
  const { days, expense } = summarize(entries, month)
  const offset = (new Date(month + '-01T12:00:00').getDay() + 6) % 7
  const daily = (date: string) => (days.get(date) ?? []).reduce((sum, entry) =>
    sum + (entry.kind === 'expense' ? entry.cents : 0), 0)

  function show(value: string) {
    setMonth(value)
    setYear(Number(value.slice(0, 4)))
    setSelected('')
    setPicking(false)
  }

  return (
    <Sheet title={picking ? '选择月份' : '消费日历'} close={close}
      back={picking ? () => setPicking(false) : undefined} backLabel="返回日历">
      <div className="flex items-center justify-between">
        <button className="icon-btn -ml-3" aria-label={picking ? '上一年' : '上个月'}
          disabled={picking ? year === 1000 : month === '1000-01'}
          onClick={() => picking ? setYear(year - 1) : show(moveMonth(month, -1))}><ChevronLeft size={20}/></button>
        {picking ? <strong>{year} 年</strong> :
          <button className="month" onClick={() => setPicking(true)}>
            {month.slice(0, 4)} 年 {Number(month.slice(5))} 月 <ChevronDown size={16}/>
          </button>}
        <button className="icon-btn -mr-3" aria-label={picking ? '下一年' : '下个月'}
          disabled={picking ? year === 9999 : month === '9999-12'}
          onClick={() => picking ? setYear(year + 1) : show(moveMonth(month, 1))}><ChevronRight size={20}/></button>
      </div>
      {picking ? <div className="grid grid-cols-4 gap-2 my-6">
        {Array.from({ length: 12 }, (_, index) => {
          const value = year + '-' + two(index + 1)
          return <button key={value} className="choice" aria-pressed={month === value}
            onClick={() => select(value)}>{index + 1} 月</button>
        })}
      </div> : <>
        <div className="calendar-grid">
          {[...'一二三四五六日'].map(label => <span className="muted text-xs" key={label}>{label}</span>)}
          {Array.from({ length: offset }, (_, i) => <span key={i}/>)}
          {Array.from({ length: monthLength(month) }, (_, i) => {
            const date = month + '-' + two(i + 1)
            const spent = daily(date)
            return <button key={date} aria-pressed={date === selected} aria-current={today === date ? 'date' : undefined}
              aria-label={date + ' 支出 ' + money(spent)} onClick={() => setSelected(date === selected ? '' : date)}>
              {i + 1}<small>{compact(spent)}</small>
            </button>
          })}
        </div>
        <div className="flex items-center justify-between gap-2 min-h-12 text-sm">
          <span>{selected ? Number(selected.slice(8)) + ' 日' : '整月'}支出　¥ {money(selected ? daily(selected) : expense)}</span>
          {selected && <button className="positive flex items-center py-3 shrink-0" onClick={() => add(selected)}>
            <Plus size={16}/>记一笔
          </button>}
        </div>
        {selected && <div className="max-h-36 overflow-y-auto">
          {(days.get(selected) ?? []).map(item => <div className="entry text-sm" key={item.id}>
            <span className="truncate">{item.category}</span>
            <span className="muted truncate">{item.note}</span>
            <span className={item.kind === 'income' ? 'positive' : ''}>{item.kind === 'income' ? '+' : '−'}{money(item.cents)}</span>
          </div>)}
          {!days.has(selected) && <p className="muted text-sm">当天没有记录</p>}
        </div>}
      </>}
      <div className="flex items-center gap-3 mt-4">
        <button className="choice flex-1" onClick={() => select(today.slice(0, 7))}>回到本月</button>
        {!picking && <button className="primary" onClick={() => select(month)}>查看整月账单</button>}
      </div>
    </Sheet>
  )
}
