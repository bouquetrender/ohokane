import { useState } from 'react'
import { ArrowLeftRight, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { accountBalances, localDate, money, parseCents, validDate, type Account, type Ledger, type Transfer } from './ledger'
import { removeAccount, removeTransfer, saveAccount, saveTransfer } from './storage'
import { Sheet } from './Sheet'

type Editing = { kind: 'account'; item?: Account } | { kind: 'transfer'; item?: Transfer }

function AccountEditor({ ledger, editing, close, reload }: {
  ledger: Ledger; editing: Editing; close: () => void; reload: () => Promise<void>
}) {
  const moving = editing.kind === 'transfer'
  const account = moving ? undefined : editing.item
  const transfer = moving ? editing.item : undefined
  const initialAmount = account?.initial ?? transfer?.cents
  const [name, setName] = useState(account?.name ?? '')
  const [amount, setAmount] = useState(initialAmount === undefined ? '' : (initialAmount / 100).toFixed(2))
  const [from, setFrom] = useState(transfer?.from ?? ledger.accounts[0]?.id)
  const [to, setTo] = useState(transfer?.to ?? ledger.accounts[1]?.id)
  const [date, setDate] = useState(transfer?.date ?? localDate())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const input = amount.trim().normalize('NFKC')
  const cents = moving ? parseCents(input) : parseCents(input.replace(/^-/, '')) * (input.startsWith('-') ? -1 : 1)
  const validAmount = cents !== 0 || (!moving && (!input || /^-?0{1,9}(\.0{0,2})?$/.test(input)))
  const valid = validAmount && (moving ? from && to && from !== to && validDate(date) : name.trim())
  const title = moving ? transfer ? '编辑转账' : '账户转账' : account ? '编辑账户' : '新建账户'
  const options = ledger.accounts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)

  async function commit(remove = false) {
    if (busy || (!valid && !remove)) return
    if (remove && !window.confirm(moving ? '删除这笔转账？两边账户余额会一并更新。' : '删除这个账户及其初始余额？')) return
    setBusy(true)
    setError('')
    try {
      const id = editing.item?.id ?? crypto.randomUUID()
      if (remove) await (moving ? removeTransfer(id) : removeAccount(id))
      else if (moving) await saveTransfer({ id, from, to, date, cents })
      else await saveAccount({ id, name: name.trim(), initial: cents })
      await reload()
      close()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '保存失败，请重试。')
      setBusy(false)
    }
  }

  return <Sheet title={title} close={() => { if (!busy) close() }}>
    <form className="space-y-4" onSubmit={event => { event.preventDefault(); void commit() }}>
      {moving ? <>
        <label className="block">转出账户
          <select className="text-input" value={from} onChange={event => setFrom(event.target.value)}>{options}</select>
        </label>
        <label className="block">转入账户
          <select className="text-input" value={to} onChange={event => setTo(event.target.value)}>{options}</select>
        </label>
        {from === to && <p className="text-sm danger">转入与转出账户不能相同。</p>}
        <label className="block">转账日期
          <input className="text-input" type="date" value={date} min="1000-01-01" max="9999-12-31"
            onChange={event => setDate(event.target.value)}/>
        </label>
      </> : <label className="block">账户名称
        <input className="text-input" maxLength={20} value={name} placeholder="例如，现金、银行卡" onChange={event => setName(event.target.value)}/>
      </label>}
      <label className="block">{moving ? '转账金额（元）' : '初始余额（元）'}
        <input className="text-input" inputMode={moving ? 'decimal' : 'text'} placeholder="0.00" value={amount}
          onChange={event => setAmount(event.target.value)}/>
      </label>
      {!validAmount && input && <p className="text-sm danger">金额无效，最多 9 位整数、2 位小数。</p>}
      <p className="muted text-sm">{moving ? '转账仅改变账户余额，不计入收支。' : '初始余额可填负数，记账时选择此账户即可更新余额。'}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="flex items-center gap-3">
        {editing.item && <button type="button" className="icon-btn danger" aria-label={moving ? '删除转账' : '删除账户'}
          disabled={busy} onClick={() => commit(true)}><Trash2 size={20}/></button>}
        <button className="primary" disabled={busy || !valid}>{moving ? '保存转账' : '保存账户'}</button>
      </div>
    </form>
  </Sheet>
}

export function Accounts({ ledger, reload }: { ledger: Ledger; reload: () => Promise<void> }) {
  const [editing, setEditing] = useState<Editing>()
  const balances = accountBalances(ledger)
  const names = new Map(ledger.accounts.map(item => [item.id, item.name]))
  return <>
    <div className="stats-total">
      <p className="muted text-sm mb-1">截至今天的账户总余额</p>
      <strong>¥ {money([...balances.values()].reduce((sum, cents) => sum + cents, 0))}</strong>
      <p className="muted text-sm mt-2">未指定账户的账单不计入余额。</p>
    </div>
    {ledger.accounts.map(item => <button key={item.id} className="flex w-full gap-3 items-center text-left py-4"
      onClick={() => setEditing({ kind: 'account', item })}>
      <span className="flex-1 wrap-anywhere">{item.name}</span>
      <span>¥ {money(balances.get(item.id)!)}</span><ChevronRight className="muted" size={16}/>
    </button>)}
    <div className="flex mt-4 gap-3">
      <button className="choice gap-2 flex-1" onClick={() => setEditing({ kind: 'account' })}><Plus size={17}/>新建账户</button>
      {ledger.accounts.length >= 2 && <button className="primary" onClick={() => setEditing({ kind: 'transfer' })}>
        <ArrowLeftRight size={17}/>转账
      </button>}
    </div>
    {ledger.accounts.length < 2 && <p className="muted text-sm mt-4">添加两个账户后即可转账。</p>}
    {!!ledger.transfers.length && <h3 className="mt-6 text-sm muted">转账记录</h3>}
    {[...ledger.transfers].sort((a, b) => b.date.localeCompare(a.date)).map(item =>
      <button key={item.id} className="expense-detail w-full text-left" onClick={() => setEditing({ kind: 'transfer', item })}>
        <span className="wrap-anywhere">{names.get(item.from)} → {names.get(item.to)}
          <span className="block muted text-sm mt-1">{item.date}{item.date > localDate() && ' · 未入账'}</span>
        </span>
        <span>¥ {money(item.cents)}</span>
      </button>)}
    {editing && <AccountEditor editing={editing} ledger={ledger} close={() => setEditing(undefined)} reload={reload}/>}
  </>
}
