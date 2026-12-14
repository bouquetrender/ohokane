import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { annualReport, expenseRange, expenseStats, monthComparison, periods, shiftPeriod, type Period } from './expenses'
import { localDate, money, two, type Entry } from './ledger'
import { Sheet } from './Sheet'

const percentage = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 })

function share(cents: number, total: number) {
  const ratio = cents / total
  if (ratio < .001) return '<0.1%'
  if (ratio > .999 && cents < total) return '>99.9%'
  return percentage.format(ratio)
}

function AnnualOverview({ entries, year, total, select }: {
  entries: Entry[]; year: string; total: number; select: (month: string) => void
}) {
  const { monthly, largest, income } = annualReport(entries, year)
  const peak = Math.max(1, ...monthly)
  return (
    <section className="annual">
      <div className="figures">
        <div><span>收入</span><b>¥ {money(income)}</b></div>
        <div><span>结余</span><b>¥ {money(income - total)}</b></div>
      </div>
      <h3>每月支出</h3>
      <div className="trend">
        {monthly.map((cents, i) => {
          const height = cents ? Math.max(2, cents / peak * 64) : 0
          const label = i + 1 + ' 月支出 ¥ ' + money(cents)
          return <button key={i} title={label} aria-label={label} onClick={() => select(year + '-' + two(i + 1))}>
            <svg viewBox="0 0 20 68" aria-hidden="true">
              <rect x="4" y={66 - height} width="12" height={height} rx="2"/>
            </svg>
            {i + 1}
          </button>
        })}
      </div>
      {largest && <>
        <div className="flex justify-between gap-3 text-sm">
          <span className="muted wrap-anywhere">最高单笔 · {largest.date.slice(5).replace('-', '.')} {largest.category}</span>
          <span className="shrink-0">¥ {money(largest.cents)}</span>
        </div>
        <h3>支出分类排行</h3>
      </>}
    </section>
  )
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
  const comparison = period === 'month' ? monthComparison(entries, anchor.slice(0, 7), localDate(), selected) : null
  const annual = period === 'year' && !selected

  return (
    <Sheet title={selected ?? (annual ? '年度账单' : '分类统计')} close={close} backLabel="返回分类统计" back={selected ? () => setSelected(undefined) : undefined}>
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
        {comparison && <p className="muted text-sm mt-2">
          {comparison.partial ? '截至今天，较上月同期' : '较上月'}
          {comparison.difference === 0 ? '持平' :
            (comparison.difference > 0 ? '多支出' : '少支出') + ' ¥ ' + money(Math.abs(comparison.difference))}
          {comparison.before > 0 && comparison.difference !== 0 &&
            '（' + percentage.format(Math.abs(comparison.difference) / comparison.before) + '）'}
        </p>}
      </div>
      <div className="stats-list" key={period + anchor + (selected ?? '')}>
        {annual && <AnnualOverview entries={entries} year={start.slice(0, 4)} total={total} select={month => {
          const today = localDate()
          setAnchor(today.startsWith(month) ? today : month + '-01')
          setPeriod('month')
        }}/>}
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
