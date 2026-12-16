import { useState } from 'react'
import { ChevronRight, Plus, Trash2 } from 'lucide-react'
import { localDate, money, parseCents, validDate, type Goal, type Ledger } from './ledger'
import { goalProgress, progressLabel } from './insights'
import { saveGoal } from './storage'
import { Sheet } from './Sheet'
import './insights.css'

type Editing = { goal?: Goal; deposit?: boolean }

function GoalEditor({ goal, deposit, reload, close }: Editing & {
  reload: () => Promise<void>; close: () => void
}) {
  const today = localDate()
  const [name, setName] = useState(goal?.name ?? '')
  const [amount, setAmount] = useState(goal ? (goal.target / 100).toFixed(2) : '')
  const [value, setValue] = useState(!deposit && goal?.saved ? (goal.saved / 100).toFixed(2) : '')
  const [deadline, setDeadline] = useState(goal?.deadline ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const target = parseCents(amount.normalize('NFKC').trim())
  const input = value.normalize('NFKC').trim()
  const cents = parseCents(input)
  const saved = deposit && goal ? goal.saved + cents : cents
  const invalidAmount = !cents && !!input && (deposit || !/^0{1,9}(\.0{0,2})?$/.test(input))
  const dateOK = validDate(deadline) && (deadline >= today || deadline === goal?.deadline)
  const canSave = !!name.trim() && target > 0 && saved <= target && !invalidAmount && (!deposit || cents > 0) && dateOK

  async function commit(remove = false) {
    if (busy || (!remove && !canSave)) return
    if (remove && !window.confirm('删除这个存钱目标和已存进度？账单记录会保留。')) return
    setBusy(true)
    setError('')
    try {
      await saveGoal(remove ? null : { id: goal?.id ?? crypto.randomUUID(), name: name.trim(), target, saved, deadline }, goal)
      await reload()
      close()
    } catch (reason) {
      setBusy(false)
      setError(reason instanceof Error ? reason.message : '存钱目标保存失败，请检查设备存储空间后重试。')
    }
  }
  return (
    <Sheet title={deposit ? '记录存入' : goal ? '编辑存钱目标' : '新建存钱目标'} close={() => { if (!busy) close() }}>
      <form className="goal-form" onSubmit={event => { event.preventDefault(); void commit() }}>
        {deposit && goal ? <p className="muted text-sm wrap-anywhere">{goal.name} · 还差 ¥ {money(goal.target - goal.saved)}</p> : <>
          <label>目标名称
            <input className="text-input" placeholder="例如，旅行基金" value={name} maxLength={24}
              onChange={event => setName(event.target.value)}/>
          </label>
          <label>目标金额（元）
            <input className="text-input" placeholder="计划存多少钱" inputMode="decimal" value={amount}
              onChange={event => setAmount(event.target.value)}/>
          </label>
          {!!amount && !target && <p className="danger text-sm">请输入正数，最多 9 位整数、2 位小数。</p>}
        </>}
        <label>{deposit ? '本次存入' : '已存金额'}（元）
          <input className="text-input" placeholder="0.00" inputMode="decimal" value={value}
            onChange={event => setValue(event.target.value)}/>
        </label>
        {invalidAmount && <p className="danger text-sm">金额无效，请检查后重试。</p>}
        {target > 0 && saved > target && <p className="danger text-sm">累计已存金额不能超过目标。</p>}
        {!deposit && <label>截止日期
          <input className="text-input min-w-0" type="date" value={deadline}
            min={goal && goal.deadline < today ? goal.deadline : today} max="9999-12-31"
            onChange={event => setDeadline(event.target.value)}/>
        </label>}
        {deadline && !dateOK && <p className="danger text-sm">请选择今天或以后的日期。</p>}
        {error && <p className="danger text-sm" role="alert">{error}</p>}
        <div className="flex items-center gap-3">
          {goal && !deposit && <button className="icon-btn danger" aria-label="删除目标" type="button"
            disabled={busy} onClick={() => commit(true)}><Trash2 size={20}/></button>}
          <button className="primary" disabled={busy || !canSave}>{deposit ? '确认存入' : '保存目标'}</button>
        </div>
      </form>
    </Sheet>
  )
}

export function Goals({ ledger, reload }: { ledger: Ledger; reload: () => Promise<void> }) {
  const [editing, setEditing] = useState<Editing>()
  const today = localDate()
  const goals = [...ledger.goals].sort((a, b) => a.deadline.localeCompare(b.deadline))
  return (
    <>
      <p className="muted text-sm leading-6 mb-4">手动记录存钱进度，不影响收支和账户余额。每月需存金额按含本月的剩余月份均摊。</p>
      {goals.map(goal => {
        const { remaining, months, monthly } = goalProgress(goal, today)
        return <section key={goal.id} className="goal-row">
          <button className="w-full text-left pt-4 pb-1" onClick={() => setEditing({ goal })}>
            <span className="flex items-center gap-2">
              <span className="font-medium wrap-anywhere">{goal.name}</span>
              <span className="ml-auto positive text-sm">{progressLabel(goal.saved, goal.target)}</span>
              <ChevronRight className="muted" size={16}/>
            </span>
            <progress aria-label={goal.name + '完成进度'} value={goal.saved} max={goal.target}/>
            <span className="block mt-3 text-sm">已存 ¥ {money(goal.saved)} / ¥ {money(goal.target)}</span>
            <span className="block mt-1 muted text-sm">截止 {goal.deadline}{remaining > 0 && ' · 还差 ¥ ' + money(remaining)}</span>
          </button>
          <div className="flex items-center justify-between gap-2 text-sm min-h-11">
            {remaining === 0 ? <span className="positive">已达成目标</span> : <>
              {months > 0 ? <span>每月还需存 ¥ {money(monthly)}</span> : <span className="danger">已过截止日期</span>}
              <button className="choice px-4 positive shrink-0" aria-label={'为' + goal.name + '存入'}
                onClick={() => setEditing({ goal, deposit: true })}>存入</button>
            </>}
          </div>
        </section>
      })}
      <button className="primary mt-4" onClick={() => setEditing({})}><Plus size={18}/>新建存钱目标</button>
      {editing && <GoalEditor {...editing} reload={reload} close={() => setEditing(undefined)}/>}
    </>
  )
}
