import { useEffect, useRef, useState } from 'react'
import { CalendarDays, Check, Delete, Plus, Trash2 } from 'lucide-react'
import { localDate, parseCents, presets, validDate, type Category, type Entry, type Kind } from './ledger'
import { removeEntry, saveEntry } from './storage'
import { Sheet } from './Sheet'

interface Props {
  entry?: Entry
  categories: Category[]
  month: string
  updated: (date?: string) => Promise<void>
  close: () => void
}

const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'Backspace']

export function Editor({ entry, categories, month, updated, close }: Props) {
  const today = localDate()
  const [date, setDate] = useState(entry?.date ?? (today.startsWith(month) ? today : month + '-01'))
  const [kind, setKind] = useState<Kind>(entry?.kind ?? 'expense')
  const [amount, setAmount] = useState(entry ? (entry.cents / 100).toFixed(2) : '')
  const [category, setCategory] = useState(entry?.category ?? presets.expense[0])
  const [adding, setAdding] = useState(false)
  const [custom, setCustom] = useState('')
  const [note, setNote] = useState(entry?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const replaceOnType = useRef(!!entry)
  const names = [...presets[kind], ...categories.filter(c => c.kind === kind).map(c => c.name)]
  const cents = parseCents(amount)
  const chosen = adding ? custom.trim() : category

  function type(key: string) {
    const replace = replaceOnType.current
    replaceOnType.current = false
    setAmount(previous => {
      if (key === 'Backspace') return previous.slice(0, -1)
      const value = replace ? '' : previous
      const next = ((key === '.' && !value ? '0' : value) + key).replace(/^0(?=\d)/, '')
      return /^\d{1,9}(\.\d{0,2})?$/.test(next) ? next : previous
    })
  }

  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey || event.altKey) return
      if (keys.includes(event.key)) {
        event.preventDefault()
        type(event.key)
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [])

  function switchKind(next: Kind) {
    if (next === kind) return
    setKind(next)
    setCategory(entry?.kind === next ? entry.category : presets[next][0])
    setAdding(false)
    setCustom('')
  }

  async function commit(deleting: boolean) {
    if (busy) return
    if (deleting && !window.confirm('确定删除这笔记录吗？')) return
    setBusy(true)
    setError('')
    try {
      if (deleting && entry) {
        await removeEntry(entry.id)
        await updated()
      } else {
        await saveEntry({
          id: entry?.id ?? crypto.randomUUID(), createdAt: entry?.createdAt ?? Date.now(),
          date, kind, cents, category: chosen, note: note.trim(),
        })
        await updated(date)
      }
    } catch {
      setBusy(false)
      setError('写入失败，请检查设备存储空间后重试。')
    }
  }

  return (
    <Sheet title={entry ? '编辑记录' : '记一笔'} close={() => { if (!busy) close() }}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-5">
          <button className="tab" aria-pressed={kind === 'expense'} onClick={() => switchKind('expense')}>支出</button>
          <button className="tab" aria-pressed={kind === 'income'} onClick={() => switchKind('income')}>收入</button>
        </div>
        <label className="date">
          <CalendarDays size={16}/>
          {date === today ? '今天' : date || '选日期'}
          <input type="date" aria-label="日期" value={date} min="1000-01-01" max="9999-12-31"
            onChange={event => setDate(event.target.value)}/>
        </label>
      </div>
      <div className="amount">
        <span>¥</span>
        <output aria-label="金额" className={!amount ? 'muted' : ''}>{amount || '0.00'}</output>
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
      <input className="text-input" aria-label="备注" placeholder="添加备注" value={note}
        onChange={event => setNote(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}/>
      <div className="pad">
        {keys.map(key => key === 'Backspace'
          ? <button key={key} aria-label="退格" onClick={() => type(key)}><Delete size={23}/></button>
          : <button key={key} onClick={() => type(key)}>{key}</button>)}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="flex gap-3 mt-3">
        {entry && <button className="icon-btn danger" aria-label="删除记录" disabled={busy}
          onClick={() => commit(true)}><Trash2 size={20}/></button>}
        <button className="primary" disabled={busy || !cents || !validDate(date) || !chosen}
          onClick={() => commit(false)}><Check size={19}/>保存</button>
      </div>
    </Sheet>
  )
}
