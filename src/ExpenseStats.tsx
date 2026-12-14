import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { expenseRange, expenseStats, periods, shiftPeriod, type Period } from './expenses'
import { localDate, money, type Entry } from './ledger'
import { Sheet } from './Sheet'

const percentage = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 })

function share(cents: number, total: number) {
  const ratio = cents / total
  if (ratio < .001) return '<0.1%'
  if (ratio > .999 && cents < total) return '>99.9%'
  return percentage.format(ratio)
}

export function ExpenseStats({ entries, month, close }: {
  entries: Entry[]; month: string; close: () => void
}) {
  const [period, setPeriod] = useState<Period>('month')
  const [anchor, setAnchor] = useState(() => {
    const today = localDate()
    return today.startsWith(month) ? today : month + '-01'
  })
  const [selected, setSelected] = useState<string>()
  const { start, end, label } = expenseRange(period, anchor)
  const { total, count, categories } = expenseStats(entries, start, end)
  const detail = categories.find(category => category.name === selected)
  const amount = selected ? detail?.cents ?? 0 : total
  const size = selected ? detail?.items.length ?? 0 : count

  return (
    <Sheet title={selected ?? '分类统计'} close={close} backLabel="返回分类统计" back={selected ? () => setSelected(undefined) : undefined}>
      <div className="segments" role="group" aria-label="统计周期">
        {(Object.keys(periods) as Period[]).map(key =>
          <button key={key} aria-pressed={period === key} onClick={() => setPeriod(key)}>{periods[key]}</button>
        )}
      </div>
      <div className="flex justify-between items-center my-3">
        <button className="icon-btn -ml-3" aria-label={'上一' + periods[period]} disabled={start === '1000-01-01'}
          onClick={() => setAnchor(shiftPeriod(period, anchor, -1))}><ChevronLeft size={20}/></button>
        <span className="text-sm font-medium" aria-live="polite">{label}</span>
        <button className="icon-btn -mr-3" aria-label={'下一' + periods[period]} disabled={end === '9999-12-31'}
          onClick={() => setAnchor(shiftPeriod(period, anchor, 1))}><ChevronRight size={20}/></button>
      </div>
      <div className="stats-total">
        <div className="text-sm muted mb-1">
          支出 · {size} 笔{detail && ' · 占全部支出 ' + share(detail.cents, total)}
        </div>
        <strong>¥ {money(amount)}</strong>
      </div>
      <div className="stats-list" key={period + anchor + (selected ?? '')}>
        {!size ? <p className="muted text-center text-sm py-12">{selected ? '该分类在这段时间没有支出' : '这段时间没有支出记录'}</p> :
          detail ? detail.items.map(item => (
            <div className="expense-detail" key={item.id}>
              <div>
                <time className="muted text-sm" dateTime={item.date}>{item.date.replaceAll('-', '.')}</time>
                {item.note && <p className="mt-1 wrap-anywhere whitespace-pre-wrap">{item.note}</p>}
              </div>
              <span className="font-medium">−{money(item.cents)}</span>
            </div>
          )) : categories.map(({ name, cents }) => (
            <button className="category-stat" key={name} onClick={() => setSelected(name)}>
              <span className="flex items-baseline gap-2">
                <span className="wrap-anywhere">{name}</span>
                <span className="muted text-sm whitespace-nowrap">{share(cents, total)}</span>
                <span className="ml-auto whitespace-nowrap font-medium">¥ {money(cents)}</span>
                <ChevronRight className="muted self-center" size={15}/>
              </span>
              <progress aria-hidden="true" value={cents} max={total}/>
            </button>
          ))}
      </div>
    </Sheet>
  )
}
