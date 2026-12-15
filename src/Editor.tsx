import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Check, CircleX, Copy, Delete, Plus, Star, Trash2 } from 'lucide-react'
import { frequencies, localDate, money, newEntry, noteSuggestions, orderedCategories, validDate,
  type Bill, type Entry, type Frequency, type Kind, type Ledger, type Recurring } from './ledger'
import { removeBill, saveBill } from './storage'
import { appendKey, calculate, keys } from './calculator'
import { Sheet } from './Sheet'

interface Props {
  item?: Entry | Bill | Recurring
  mode?: 'entries' | 'favorites' | 'recurring'
  copy?: boolean
  date?: string
  ledger: Ledger
  reload: () => Promise<void>
  updated: (date?: string, deleted?: Entry) => Promise<void>
  close: () => void
}

const operators: Record<string, string> = { '-': '−', '*': '×', '/': '÷' }

export function Editor({ item: initialItem, mode = 'entries', copy, date: initialDate, ledger, reload, updated, close }: Props) {
  const today = localDate()
  const [item, setItem] = useState(initialItem)
  const rule = item && 'next' in item ? item : undefined
  const [copying, setCopying] = useState(!!copy)
  const entry = item && 'date' in item && !copying ? item : undefined
  const ordinary = mode === 'entries'
  const [date, setDate] = useState(entry?.date ?? rule?.next ?? initialDate ?? today)
  const [frequency, setFrequency] = useState<Frequency>(rule?.frequency ?? 'month')
  const [kind, setKind] = useState<Kind>(item?.kind ?? 'expense')
  const [amount, setAmount] = useState(item ? (item.cents / 100).toFixed(2) : '')
  const names = useMemo(() => orderedCategories(ledger, kind), [ledger, kind])
  const [category, setCategory] = useState(item?.category ?? names[0])
  const [adding, setAdding] = useState(false)
  const [custom, setCustom] = useState('')
  const [note, setNote] = useState(item?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const replaceOnType = useRef(!!item)
  const cents = calculate(amount)
  const chosen = adding ? custom.trim() : category
  const suggestions = note || adding ? [] : noteSuggestions(kind, category)
  const dateOK = mode === 'favorites' || (validDate(date) && (ordinary || date >= today))
  const canSave = !busy && !!cents && !!chosen && dateOK
  const expression = /[+−×÷]/.test(amount)
  const shortcuts = ordinary && !item && !amount && !note && !adding
    ? ledger.favorites.filter(bill => bill.kind === kind) : []
  const title = ordinary ? entry ? '编辑记录' : copying ? '复制记录' : '记一笔'
    : mode === 'recurring' ? '周期账单' : '常用账单'

  function type(key: string) {
    const replace = replaceOnType.current && /^[\d.]$/.test(key)
    replaceOnType.current = false
    setMessage('')
    setAmount(previous => appendKey(replace ? '' : previous, key))
  }

  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey || event.altKey) return
      const key = operators[event.key] ?? event.key
      if (keys.includes(key)) {
        event.preventDefault()
        type(key)
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [])

  function switchKind(next: Kind) {
    if (next === kind) return
    setKind(next)
    setCategory(item?.kind === next ? item.category : orderedCategories(ledger, next)[0])
    setAdding(false)
    setCustom('')
  }

  async function commit(action: 'save' | 'continue' | 'delete' | 'favorite', quick?: Bill) {
    if (busy) return
    if (action === 'delete' && !window.confirm(ordinary ? '确定删除这笔记录吗？' :
      mode === 'recurring' ? '停止此周期账单？已记入的记录会保留。' : '移除这笔常用账单？')) return
    setBusy(true)
    setMessage('')
    setError('')
    try {
      if (action === 'delete' && item) {
        await removeBill(mode, item.id)
        await updated(undefined, entry)
        return
      }
      const bill = { id: !copying && item ? item.id : crypto.randomUUID(), kind, cents, category: chosen, note: note.trim() }
      if (action === 'favorite') {
        await saveBill({ ...bill, id: crypto.randomUUID() })
        await reload()
        setMessage('已加入常用账单')
      } else if (mode === 'recurring') {
        const day = rule && rule.next === date && frequency === rule.frequency ? rule.day : Number(date.slice(8))
        await saveBill({ ...bill, frequency, day, next: date })
        await updated()
      } else if (mode === 'favorites') {
        await saveBill(bill)
        await updated()
      } else {
        const record = entry ? { ...bill, date, createdAt: entry.createdAt } : newEntry(quick ?? bill, date, bill.id)
        await saveBill(record)
        if (action === 'continue') {
          await reload()
          setAmount('')
          setNote('')
          setCategory(chosen)
          setAdding(false)
          setCustom('')
          setItem(undefined)
          setCopying(false)
          setMessage('已保存，可继续记账')
        } else await updated(date)
      }
    } catch {
      setError('写入失败，请检查设备存储空间后重试。')
    } finally {
      setBusy(false)
    }
  }

  const pinned = ledger.favorites.some(b => b.kind === kind && b.cents === cents && b.category === chosen && b.note === note.trim())
  return (
    <Sheet title={title} close={() => { if (!busy) close() }}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-5">
          <button className="tab" aria-pressed={kind === 'expense'} onClick={() => switchKind('expense')}>支出</button>
          <button className="tab" aria-pressed={kind === 'income'} onClick={() => switchKind('income')}>收入</button>
        </div>
        {mode !== 'favorites' && <label className="date">
          <CalendarDays size={16}/>
          {date === today ? '今天' : date || '选日期'}
          <input type="date" aria-label="日期" value={date} min={ordinary ? '1000-01-01' : today} max="9999-12-31"
            onChange={event => setDate(event.target.value)}/>
        </label>}
      </div>
      {mode === 'recurring' && <>
        <div className="segments mt-2">
          {(Object.keys(frequencies) as Frequency[]).map(key =>
            <button key={key} aria-pressed={frequency === key} onClick={() => setFrequency(key)}>{frequencies[key]}</button>)}
        </div>
        <p className="muted text-xs mt-2">{date === today ? '保存后立即记入一笔，之后定期自动记账。' : '从所选日期开始自动记账。'}</p>
      </>}
      {shortcuts.length > 0 &&
        <div className="quick-bills" aria-label="常用账单">
          {shortcuts.map(bill => <button key={bill.id} disabled={busy || !dateOK}
            onClick={() => commit('save', bill)}>
            <Star size={13}/><span className="truncate max-w-24">{bill.note || bill.category}</span>
            {bill.kind === 'income' ? '+' : '−'}{money(bill.cents)}
          </button>)}
        </div>}
      <div className="amount">
        <span>¥</span>
        <div className="min-w-0">
          <output aria-label="金额" className={expression ? 'expression' : amount.length > 9 ? 'long' : !amount ? 'muted' : ''}>
            {amount || '0.00'}
          </output>
          {expression && <button className="calculation positive" disabled={!cents}
            onClick={() => { setAmount((cents / 100).toFixed(2)); replaceOnType.current = true }}>
            {cents ? '= ¥ ' + money(cents) : /[+−×÷]$/.test(amount) ? '继续输入金额' : '请检查算式，结果需大于 0'}
          </button>}
        </div>
        {ordinary && <button className="icon-btn ml-auto shrink-0 -mr-2 positive" aria-label={pinned ? '已加入常用账单' : '加入常用账单'}
          disabled={!canSave || pinned} onClick={() => commit('favorite')}><Star size={19} fill={pinned ? 'currentColor' : 'none'}/></button>}
      </div>
      <div className="categories">
        {names.map(name => <button key={name} className="choice" aria-pressed={!adding && name === category}
          onClick={() => { setAdding(false); setCategory(name) }}>{name}</button>)}
        <button className="choice" aria-label="添加分类" aria-pressed={adding} onClick={() => setAdding(!adding)}>
          <Plus size={18}/>
        </button>
      </div>
      {adding && <input className="text-input" placeholder="新分类名称" aria-label="新分类名称" autoFocus
        maxLength={12} value={custom} onChange={event => setCustom(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}/>}
      <div className="note-field">
        <input className="text-input" aria-label="备注" placeholder="添加备注" value={note}
          onChange={event => setNote(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}/>
        {suggestions.length > 0 && <div className="note-suggestions" role="group" aria-label={category + '快捷备注'}>
          {suggestions.map(text => <button key={text} onClick={() => setNote(text)}><span>{text}</span></button>)}
        </div>}
        {note && <button className="icon-btn muted -mr-3" aria-label="清空备注" onClick={() => setNote('')}>
          <CircleX size={17}/>
        </button>}
      </div>
      <div className="pad">
        {keys.map(key => key === 'Backspace'
          ? <button key={key} aria-label="退格" disabled={busy} onClick={() => type(key)}><Delete size={23}/></button>
          : <button key={key} disabled={busy} onClick={() => type(key)}>{key}</button>)}
      </div>
      {message && <p className="positive text-sm mt-2" role="status">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="flex items-center gap-3 mt-3">
        {item && !copying && <button className="icon-btn danger" aria-label={ordinary ? '删除记录' : '移除'}
          disabled={busy} onClick={() => commit('delete')}><Trash2 size={20}/></button>}
        {entry && <button className="icon-btn" aria-label="复制到今天" disabled={busy}
          onClick={() => { setDate(today); setCopying(true); replaceOnType.current = true }}><Copy size={19}/></button>}
        {ordinary && !entry && <button className="choice flex-1" disabled={!canSave} onClick={() => commit('continue')}>保存并继续</button>}
        <button className="primary" disabled={!canSave} onClick={() => commit('save')}><Check size={19}/>保存</button>
      </div>
    </Sheet>
  )
}
