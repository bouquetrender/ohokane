import { useMemo, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { localDate, money, moveMonth, orderedCategories, parseCents, type Budget, type Ledger } from './ledger'
import { monthlyPlan, progressLabel } from './insights'
import { saveBudget } from './storage'
import { Sheet } from './Sheet'
import './insights.css'

export function BudgetSummary({ ledger, month, onClick }: {
  ledger: Ledger; month: string; onClick: () => void
}) {
  const today = localDate()
  const plan = useMemo(() => ledger.budgets.some(item => item.month === month && !item.category)
    ? monthlyPlan(ledger, month, today) : null, [ledger, month, today])
  if (!plan) return null
  const { available, daysLeft, daily, reserved } = plan
  const showDaily = daysLeft > 0 && available > 0
  return (
    <button className="budget-link muted" onClick={onClick}>
      <span className={available < 0 ? 'danger' : ''}>
        {available < 0 ? reserved ? '预计超支' : '已超支' : reserved ? '预留后可用' : '预算剩余'} ¥ {money(Math.abs(available))}
        {!showDaily && <ChevronRight size={15}/>}
      </span>
      {showDaily && <span>每日可用 ¥ {money(daily)}<ChevronRight size={15}/></span>}
    </button>
  )
}

function BudgetEditor({ budget, choices, reload, close }: {
  budget: Budget; choices: string[]; reload: () => Promise<void>; close: () => void
}) {
  const { month, cents, category } = budget
  const [selected, setSelected] = useState(category)
  const [draft, setDraft] = useState(cents ? (cents / 100).toFixed(2) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const amount = parseCents(draft.normalize('NFKC').trim())
  const name = category === undefined ? '总预算' : category ? category + '预算' : '分类预算'

  async function save(value: number | null) {
    if (busy || value === 0 || selected === '') return
    if (value === null && !window.confirm('移除 ' + month + ' 的' + name + '？账单记录会保留。')) return
    setBusy(true)
    setError('')
    try {
      await saveBudget(month, value, selected)
      await reload()
      close()
    } catch {
      setBusy(false)
      setError('预算保存失败，请检查设备存储空间后重试。')
    }
  }
  return (
    <Sheet title={(cents ? '修改' : '设置') + name} close={() => { if (!busy) close() }}>
      <p className="muted text-sm mb-4">{month.slice(0, 4)} 年 {Number(month.slice(5))} 月</p>
      {category === '' && <div className="categories mb-4" aria-label="支出分类" role="group">
        {choices.map(item => <button key={item} className="choice" aria-pressed={item === selected}
          onClick={() => setSelected(item)}>{item}</button>)}
      </div>}
      <form onSubmit={event => { event.preventDefault(); void save(amount) }}>
        <label>预算金额（元）
          <input className="text-input" type="text" inputMode="decimal" placeholder="输入当月预算"
            autoFocus={category !== ''} onFocus={event => event.currentTarget.select()}
            value={draft} onChange={event => setDraft(event.target.value)} disabled={busy}/>
        </label>
        {draft && !amount && <p className="error">请输入大于 0 的金额，最多 9 位整数、2 位小数。</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="flex items-center gap-3 mt-6">
          {cents > 0 && <button type="button" className="icon-btn danger" aria-label="移除预算"
            disabled={busy} onClick={() => save(null)}><Trash2 size={20}/></button>}
          <button className="primary" disabled={busy || !amount || selected === ''}>保存预算</button>
        </div>
      </form>
    </Sheet>
  )
}

function Upcoming({ plan }: { plan: ReturnType<typeof monthlyPlan> }) {
  const { pending, reserved } = plan
  if (!plan.daysLeft) return null
  if (!pending.length) return <p className="muted text-sm py-4">当月没有待支出的周期账单</p>
  return (
    <details className="upcoming" open={pending.length <= 3}>
      <summary className="flex items-center gap-2 min-h-14">
        <span>固定开销 <small className="muted">{pending.length} 笔</small></span>
        <span className="ml-auto text-sm">待支出 ¥ {money(reserved)}</span>
        <ChevronDown size={16} className="muted"/>
      </summary>
      <ul className="pb-2">
        {pending.map(({ rule, date }) => <li key={rule.id + date} className="flex items-baseline gap-3 py-2 text-sm">
          <time className="muted" dateTime={date}>{date.slice(5).replace('-', '.')}</time>
          <span className="min-w-0 wrap-anywhere">{rule.note || rule.category}</span>
          <span className="ml-auto shrink-0">¥ {money(rule.cents)}</span>
        </li>)}
      </ul>
    </details>
  )
}

export function MonthlyBudget({ ledger, initialMonth, reload }: {
  ledger: Ledger; initialMonth: string; reload: () => Promise<void>
}) {
  const [month, setMonth] = useState(initialMonth)
  const [editing, setEditing] = useState<Budget>()
  const today = localDate()
  const plan = useMemo(() => monthlyPlan(ledger, month, today), [ledger, month, today])
  const { limit, spent, remaining, daysLeft, reserved, available, daily, categories } = plan
  const choices = orderedCategories(ledger, 'expense').filter(name => !categories.some(item => name === item.name))
  const label = month.slice(0, 4) + ' 年 ' + Number(month.slice(5)) + ' 月'

  return (
    <section className="budget">
      <div className="flex justify-between items-center mb-3">
        <button className="icon-btn -ml-3" aria-label="上个月" disabled={month === '1000-01'}
          onClick={() => setMonth(moveMonth(month, -1))}><ChevronLeft size={20}/></button>
        <span className="text-sm font-medium" aria-live="polite">{label}</span>
        <button className="icon-btn -mr-3" aria-label="下个月" disabled={month === '9999-12'}
          onClick={() => setMonth(moveMonth(month, 1))}><ChevronRight size={20}/></button>
      </div>
      <div className="stats-total">
        {limit !== undefined ? <>
          <div className="flex justify-between muted text-sm mb-1">
            <span>{remaining < 0 ? '超出预算' : '剩余预算'}</span>
            <span className={remaining < 0 ? 'danger' : 'positive'}>已用 {progressLabel(spent, limit)}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <strong className={remaining < 0 ? 'danger' : ''}>¥ {money(Math.abs(remaining))}</strong>
            <button className="positive text-sm min-h-11 shrink-0" onClick={() => setEditing({ month, cents: limit })}>修改预算</button>
          </div>
          <progress aria-label="总预算使用进度" value={Math.min(spent, limit)} max={limit}/>
          <div className="figures">
            <div><span>已支出</span><b>¥ {money(spent)}</b></div>
            <div><span>总预算</span><b>¥ {money(limit)}</b></div>
          </div>
          {daysLeft > 0 && <div className="insight mt-4">
            <div className="flex flex-wrap justify-between gap-1">
              <span className="muted">{today.startsWith(month) ? '含今天剩余' : '全月'} {daysLeft} 天</span>
              <b className="font-medium">每日可用 ¥ {money(daily)}</b>
            </div>
            {reserved > 0 && <p className={available < 0 ? 'danger' : 'muted'}>
              预留固定开销后{available < 0 ? '预计超支' : '可用'} ¥ {money(Math.abs(available))}
            </p>}
          </div>}
        </> : <>
          <p className="muted text-sm mb-3">当月已支出 ¥ {money(spent)}</p>
          <button className="choice w-full" onClick={() => setEditing({ month, cents: 0 })}>设置总预算</button>
        </>}
      </div>
      <Upcoming key={month} plan={plan}/>
      <div className="flex justify-between items-center budget-heading">
        <h3>分类预算</h3>
        {choices.length > 0 && <button className="positive text-sm flex items-center gap-1 min-h-11"
          onClick={() => setEditing({ month, cents: 0, category: '' })}><Plus size={15}/>添加分类预算</button>}
      </div>
      {categories.length === 0 && <p className="muted text-sm pb-2">可单独设置餐饮、购物等分类的月支出上限。</p>}
      {categories.map(item => (
        <button className="category-stat text-sm" key={item.name}
          onClick={() => setEditing({ month, category: item.name, cents: item.limit })}>
          <span className="flex items-center gap-2">
            <span className="wrap-anywhere">{item.name}</span>
            <span className={'ml-auto shrink-0 ' + (item.remaining < 0 ? 'danger' : 'positive')}>
              {item.remaining < 0 ? '超支' : '剩余'} ¥ {money(Math.abs(item.remaining))}
            </span>
            <ChevronRight size={15} className="muted"/>
          </span>
          <progress aria-label={item.name + '预算使用进度'} value={Math.min(item.spent, item.limit)} max={item.limit}/>
          <span className="block muted mt-2">已用 ¥ {money(item.spent)} / ¥ {money(item.limit)}</span>
          {item.reserved > 0 && <span className={item.available < 0 ? 'danger' : 'muted'}>
            待支出 ¥ {money(item.reserved)}{item.available < 0 && '，预计超支 ¥ ' + money(-item.available)}
          </span>}
        </button>
      ))}
      {editing && <BudgetEditor budget={editing} choices={choices} reload={reload} close={() => setEditing(undefined)}/>}
    </section>
  )
}
