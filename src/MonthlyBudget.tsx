import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react'
import { localDate, money, monthLength, moveMonth, parseCents, summarize, type Ledger } from './ledger'
import { saveBudget } from './storage'

function usedPercent(spent: number, budget: number) {
  const tenths = Math.round(spent * 1000 / budget)
  if (spent > 0 && tenths === 0) return '<0.1%'
  if (tenths === 1000 && spent !== budget) return spent < budget ? '>99.9%' : '>100%'
  return tenths / 10 + '%'
}

export function MonthlyBudget({ ledger, initialMonth, reload }: {
  ledger: Ledger; initialMonth: string; reload: () => Promise<void>
}) {
  const [month, setMonth] = useState(initialMonth)
  const [draft, setDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const budget = ledger.budgets.find(item => item.month === month)?.cents
  const spent = useMemo(() => summarize(ledger.entries, month).expense, [ledger.entries, month])
  const remaining = (budget ?? 0) - spent
  const today = localDate()
  const current = today.slice(0, 7)
  const daysLeft = month < current ? 0 : monthLength(month) - (month === current ? Number(today.slice(8)) - 1 : 0)
  const amount = parseCents(draft?.normalize('NFKC').trim() ?? '')
  const label = month.slice(0, 4) + ' 年 ' + Number(month.slice(5)) + ' 月'

  function changeMonth(delta: number) {
    setMonth(moveMonth(month, delta))
    setDraft(null)
    setError('')
  }

  async function save(cents: number | null) {
    if (busy || cents === 0) return
    if (cents === null && !window.confirm('移除 ' + label + ' 的预算？账单记录会保留。')) return
    setBusy(true)
    setError('')
    try {
      await saveBudget(month, cents)
      await reload()
      setDraft(null)
    } catch {
      setError('预算保存失败，请检查设备存储空间后重试。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="budget">
      <div className="flex justify-between items-center mb-6">
        <button className="icon-btn -ml-3" aria-label="上个月" disabled={busy || month === '1000-01'}
          onClick={() => changeMonth(-1)}><ChevronLeft size={20}/></button>
        <span className="text-sm font-medium" aria-live="polite">{label}</span>
        <button className="icon-btn -mr-3" aria-label="下个月" disabled={busy || month === '9999-12'}
          onClick={() => changeMonth(1)}><ChevronRight size={20}/></button>
      </div>
      {budget !== undefined && draft === null ? <>
        <div className="stats-total">
          <div className="flex justify-between muted text-sm mb-1">
            <span>{remaining < 0 ? '超出预算' : '剩余预算'}</span>
            <span className={remaining < 0 ? 'danger' : 'positive'}>已用 {usedPercent(spent, budget)}</span>
          </div>
          <strong className={remaining < 0 ? 'danger' : ''}>¥ {money(Math.abs(remaining))}</strong>
          <progress aria-label="预算使用进度" value={Math.min(spent, budget)} max={budget}/>
          <div className="figures">
            <div><span>已支出</span><b>¥ {money(spent)}</b></div>
            <div><span>预算</span><b>¥ {money(budget)}</b></div>
          </div>
          {daysLeft > 0 && <div className="mt-5 text-sm flex flex-wrap justify-between gap-1">
            <span className="muted">{month === current ? '含今天剩余' : '全月'} {daysLeft} 天</span>
            <span>每日可用　¥ {money(Math.floor(Math.max(remaining, 0) / daysLeft))}</span>
          </div>}
        </div>
        <button className="choice w-full mt-5" onClick={() => setDraft((budget / 100).toFixed(2))}>修改预算</button>
      </> : <form onSubmit={event => { event.preventDefault(); void save(amount) }}>
        <p className="muted text-sm mb-5">当月已支出 ¥ {money(spent)}</p>
        <label>预算金额（元）
          <input className="text-input" type="text" inputMode="decimal" placeholder="输入当月预算"
            autoFocus={budget !== undefined} onFocus={event => event.target.select()}
            value={draft ?? ''} onChange={event => setDraft(event.target.value)} disabled={busy}/>
        </label>
        {draft && !amount && <p className="error">请输入大于 0 的金额，最多 9 位整数、2 位小数。</p>}
        <div className="flex items-center gap-3 mt-6">
          {budget !== undefined && <button type="button" className="icon-btn danger" aria-label="移除预算"
            disabled={busy} onClick={() => save(null)}><Trash2 size={20}/></button>}
          <button className="primary" disabled={busy || !amount}>保存预算</button>
        </div>
        {budget !== undefined && <button type="button" className="w-full mt-3 py-2 muted" disabled={busy}
          onClick={() => { setDraft(null); setError('') }}>取消</button>}
      </form>}
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  )
}
