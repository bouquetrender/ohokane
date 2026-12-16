import { useState } from 'react'
import { localDate, money, parseCents, validDate, type Entry, type Ledger } from './ledger'
import { claimLabels, recoveryLabels, type Settlement } from './settlement'
import { saveBill } from './storage'
import { Sheet } from './Sheet'
import { AccountChoice } from './AccountChoice'

export function RecoverySheet({ ledger, settlement, close, updated, edit }: {
  ledger: Ledger; settlement: Settlement; close: () => void; updated: () => Promise<void>
  edit?: (entry: Entry) => void
}) {
  const { source, pending, refundable, refunded, received, receipts } = settlement
  const today = localDate()
  const [refund, setRefund] = useState(!pending)
  const [amount, setAmount] = useState(((pending || refundable) / 100).toFixed(2))
  const [date, setDate] = useState(today)
  const [accountId, setAccount] = useState(source.accountId ?? '')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const recovery = !refund && source.claim ? source.claim.type : 'refund'
  const max = refund ? refundable : pending
  const cents = parseCents(amount.normalize('NFKC').trim())
  const dateOK = validDate(date) && date >= source.date && date <= today
  const label = refund ? '退款' : '收款'

  function change(next: boolean) {
    if (next === refund) return
    setRefund(next)
    setAmount(((next ? refundable : pending) / 100).toFixed(2))
    setError('')
    setNote('')
  }

  async function save() {
    if (busy || !cents || cents > max || !dateOK) return
    setBusy(true)
    setError('')
    try {
      await saveBill({
        id: crypto.randomUUID(), cents, kind: 'income', category: refund ? '退款' : '其他',
        note: note.trim() || source.note || source.category,
        accountId: accountId || undefined, tags: source.tags, date, createdAt: Date.now(),
        linkedId: source.id, recovery,
      })
      await updated()
    } catch (reason) {
      setBusy(false)
      setError(reason instanceof Error ? reason.message : '保存失败，请重试。')
    }
  }

  return (
    <Sheet title="退款与收款" close={() => { if (!busy) close() }}>
      <div className="stats-total">
        <div className="muted text-sm wrap-anywhere">{source.date} · {source.category}　{source.note}</div>
        <strong>¥ {money(source.cents)}</strong>
        {source.claim && <div className="mt-2 text-sm">
          {claimLabels[source.claim.type]} · 已收 ¥ {money(received)}，待收 ¥ {money(pending)}
          <progress aria-label="收款进度" value={received} max={source.claim.cents}/>
        </div>}
        {refunded > 0 && <p className="mt-2 text-sm">已退款 ¥ {money(refunded)}</p>}
        {(refunded > 0 || received > 0) && <p className="positive mt-2 text-sm">实际支出 ¥ {money(source.cents - received - refunded)}</p>}
      </div>
      {source.date > today && <p className="muted mt-4 text-sm">原单日期还未到，请在支出发生并实际到账后登记。</p>}
      {source.date <= today && pending > 0 && refundable > 0 && <div className="segments two-tabs mt-4">
        <button aria-pressed={!refund} onClick={() => change(false)}>记收款</button>
        <button aria-pressed={refund} onClick={() => change(true)}>记退款</button>
      </div>}
      {source.date <= today && max > 0 && <>
        <div className="mt-4 text-sm muted">本次最多可{refund ? '退' : '收'} ¥ {money(max)}，支持分次记录。</div>
        <label className="entry-field">{label}金额（元）
          <input type="text" inputMode="decimal" value={amount} onFocus={event => event.target.select()}
            onChange={event => setAmount(event.target.value)}/>
        </label>
        {amount && (!cents || cents > max) && <p className="error">请输入大于 0 且不超过 ¥ {money(max)} 的金额，最多 2 位小数。</p>}
        <label className="entry-field">到账日期
          <input type="date" min={source.date} max={today} value={date} onChange={event => setDate(event.target.value)}/>
        </label>
        {!dateOK && <p className="error">到账日期须在原单日期至今天之间。</p>}
        <AccountChoice ledger={ledger} accountId={accountId} select={setAccount}/>
        <input className="text-input" placeholder="添加备注（可选）" aria-label="收款备注" value={note} onChange={event => setNote(event.target.value)}/>
        <p className="muted text-sm leading-6 my-4">
          到账后抵扣原单支出，不计入收入。{source.claim && '应收金额已预留，如需退回这部分，请先调整原单应收额。'}
        </p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy || !cents || cents > max || !dateOK} onClick={save}>确认{label}</button>
      </>}
      {receipts.length > 0 && <>
        <h3 className="mt-5 mb-1 text-sm muted">到账记录</h3>
        {receipts.map(item => (
          <button key={item.id} className="expense-detail receipt-line w-full text-left" disabled={!edit || busy}
            onClick={() => edit?.(item)}>
            <span className="wrap-anywhere">{recoveryLabels[item.recovery!]} · {item.date}
              <span className="muted block text-sm mt-1">{item.note}</span>
            </span>
            <span className="positive">+{money(item.cents)}</span>
          </button>
        ))}
      </>}
    </Sheet>
  )
}
