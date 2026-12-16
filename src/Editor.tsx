import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Check, CircleX, Copy, Delete, Plus, Star, Trash2 } from 'lucide-react'
import { frequencies, localDate, money, newEntry, orderedCategories, validDate,
  type Bill, type Entry, type Frequency, type Kind, type Ledger, type Recurring } from './ledger'
import { removeBill, saveBill } from './storage'
import { appendKey, calculate, keys } from './calculator'
import { Sheet } from './Sheet'
import { EntryOptions, entryOptions, readOptions } from './EntryOptions'
import { parseQuickEntry, personalSuggestions } from './quickEntry'
import { recoveryLabels, settlementFor } from './settlement'
import { RecoverySheet } from './RecoverySheet'
import './editor.css'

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
  const [sentence, setSentence] = useState<string | null>(null)
  const [options, setOptions] = useState(() => entryOptions(item, entry?.claim))
  const [recovering, setRecovering] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const replaceOnType = useRef(!!item)
  const cents = calculate(amount)
  const chosen = adding ? custom.trim() : category
  const suggestions = useMemo(() => note || adding || entry?.linkedId ? [] : personalSuggestions(ledger.entries, kind, category),
    [note, adding, entry, ledger.entries, kind, category])
  const settlement = useMemo(() => entry?.kind === 'expense' && kind === 'expense'
    ? settlementFor(entry, ledger.entries.filter(row => row.linkedId === entry.id)) : undefined, [entry, kind, ledger.entries])
  const original = entry?.linkedId ? ledger.entries.find(row => row.id === entry.linkedId) : undefined
  const expense = ordinary && kind === 'expense'
  const result = readOptions(options, expense, cents, settlement)
  const { tags, claim } = result
  const minDate = mode === 'recurring' ? today : original?.date ?? '1000-01-01'
  const maxDate = entry?.linkedId ? today : '9999-12-31'
  const dateOK = mode === 'favorites' || (validDate(date) && date >= minDate && date <= maxDate)
  const canSave = !busy && !!cents && !!chosen && dateOK && !result.error && sentence === null
  const expression = /[+−×÷]/.test(amount)
  const shortcuts = ordinary && !item && !amount && !note && !adding && !options.accountId && !tags.length && !claim && sentence === null
    ? ledger.favorites.filter(bill => bill.kind === kind) : []
  const title = ordinary ? entry ? '编辑记录' : copying ? '复制记录' : '记一笔'
    : mode === 'recurring' ? '周期账单' : '常用账单'

  function prefill() {
    if (!sentence) return
    const parsed = parseQuickEntry(sentence, date, today, ledger.customCategories)
    if (!parsed) {
      setError('请检查日期并输入一笔金额，例如「昨天打车 35」。')
      return
    }
    setDate(parsed.date)
    setKind(parsed.kind)
    setCategory(parsed.category)
    setAdding(false)
    setCustom('')
    setNote(parsed.note)
    setAmount((parsed.cents / 100).toFixed(2))
    replaceOnType.current = true
    setSentence(null)
    setError('')
    setMessage('已填入' + (parsed.kind === 'income' ? '收入' : '支出') + ' · ' + parsed.category + '，请核对后保存')
  }

  function openRecovery() {
    if (!entry) return
    if (cents !== entry.cents || claim?.cents !== entry.claim?.cents || claim?.type !== entry.claim?.type ||
      chosen !== entry.category || date !== entry.date || note !== entry.note || options.accountId !== (entry.accountId ?? '') ||
      tags.join(' ') !== (entry.tags ?? []).join(' ')) {
      setError('请先保存原单的修改，再登记退款与收款。')
      return
    }
    setError('')
    setRecovering(true)
  }

  function type(key: string) {
    const replace = replaceOnType.current && /^[\d.]$/.test(key)
    replaceOnType.current = false
    setMessage('')
    setAmount(previous => appendKey(replace ? '' : previous, key))
  }

  useEffect(() => {
    if (recovering) return
    function handle(event: KeyboardEvent) {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement ||
        event.metaKey || event.ctrlKey || event.altKey) return
      const key = operators[event.key] ?? event.key
      if (keys.includes(key)) {
        event.preventDefault()
        type(key)
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [recovering])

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
      const bill = { id: !copying && item ? item.id : crypto.randomUUID(), kind, cents, category: chosen, note: note.trim(),
        tags: tags.length ? tags : undefined, accountId: options.accountId || undefined }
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
        const record = entry ? { ...entry, ...bill, date } : newEntry(quick ?? bill, date, bill.id)
        await saveBill({ ...record, claim })
        if (action === 'continue') {
          await reload()
          setAmount('')
          setNote('')
          setCategory(chosen)
          setAdding(false)
          setCustom('')
          setItem(undefined)
          setCopying(false)
          setOptions({ ...entryOptions(), accountId: options.accountId })
          setMessage('已保存，可继续记账')
        } else await updated(date)
      }
    } catch (reason) {
      setError(reason instanceof Error && !(reason instanceof DOMException) ? reason.message : '写入失败，请检查设备存储空间后重试。')
    } finally {
      setBusy(false)
    }
  }

  const pinned = ledger.favorites.some(b => b.kind === kind && b.cents === cents && b.category === chosen && b.note === note.trim()
    && (b.accountId ?? '') === options.accountId && (b.tags ?? []).join(' ') === tags.join(' '))
  return (
    <Sheet title={title} close={() => { if (!busy) close() }}>
      <div className="flex items-center justify-between gap-3">
        {entry?.recovery ? <span className="positive">{recoveryLabels[entry.recovery]}到账</span> : <div className="flex gap-5">
          <button className="tab" aria-pressed={kind === 'expense'} onClick={() => switchKind('expense')}>支出</button>
          <button className="tab" disabled={!!settlement?.receipts.length} aria-pressed={kind === 'income'} onClick={() => switchKind('income')}>收入</button>
        </div>}
        {ordinary && !item && <button className="positive text-sm py-2 shrink-0" aria-expanded={sentence !== null}
          title={sentence === null ? '一句话记账' : '取消一句话记账'}
          onClick={() => { setSentence(sentence === null ? '' : null); setError(''); setMessage('') }}>
          {sentence === null ? <>一句话<span className="max-[355px]:hidden">记账</span></> : '取消'}
        </button>}
        {mode !== 'favorites' && <label className="date">
          <CalendarDays size={16}/>
          {date === today ? '今天' : date || '选日期'}
          <input type="date" aria-label="日期" value={date} min={minDate} max={maxDate}
            onChange={event => setDate(event.target.value)}/>
        </label>}
      </div>
      {sentence !== null && <>
        <div className="search-field mt-3">
          <input aria-label="一句话记账" autoFocus placeholder="昨天打车 35" value={sentence} enterKeyHint="go"
            onChange={event => { setSentence(event.target.value); setError('') }}
            onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) prefill() }}/>
          <button className="text-sm shrink-0 positive py-3" disabled={!sentence.trim()} onClick={prefill}>填入</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </>}
      {original && <p className="muted text-sm leading-6 wrap-anywhere mt-2">
        抵扣 {original.date} 的{original.category}支出 ¥ {money(original.cents)}，不计入收入。{original.note}
      </p>}
      {entry?.linkedId && !dateOK && <p className="error">到账日期须在原单日期至今天之间。</p>}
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
        {ordinary && !entry?.linkedId && <button className="icon-btn ml-auto shrink-0 -mr-2 positive" aria-label={pinned ? '已加入常用账单' : '加入常用账单'}
          disabled={!canSave || pinned} onClick={() => commit('favorite')}><Star size={19} fill={pinned ? 'currentColor' : 'none'}/></button>}
      </div>
      {!entry?.linkedId && <div className="categories">
        {names.map(name => <button key={name} className="choice" aria-pressed={!adding && name === category}
          onClick={() => { setAdding(false); setCategory(name) }}>{name}</button>)}
        <button className="choice" aria-label="添加分类" aria-pressed={adding} onClick={() => setAdding(!adding)}>
          <Plus size={18}/>
        </button>
      </div>}
      {ordinary && !entry?.linkedId && kind === 'income' && chosen === '退款' &&
        <p className="text-sm muted mt-2">这笔退款会计入收入。要抵扣支出，请打开原支出的「退款与收款」。</p>}
      {adding && <input className="text-input" placeholder="新分类名称" aria-label="新分类名称" autoFocus
        maxLength={12} value={custom} onChange={event => setCustom(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}/>}
      <div className="note-field">
        <input className="text-input" aria-label="备注" placeholder="添加备注" value={note}
          onChange={event => setNote(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}/>
        {suggestions.length > 0 && <div className="note-suggestions" role="group" aria-label={category + '快捷备注'}>
          {suggestions.map(text => <button key={text} onClick={() => setNote(text)}><span className="truncate">{text}</span></button>)}
        </div>}
        {note && <button className="icon-btn muted -mr-3" aria-label="清空备注" onClick={() => setNote('')}>
          <CircleX size={17}/>
        </button>}
      </div>
      <EntryOptions ledger={ledger} options={options} update={setOptions} expense={expense} result={result}
        settlement={settlement} openRecovery={openRecovery}/>
      <div className="pad">
        {keys.map(key => key === 'Backspace'
          ? <button key={key} aria-label="退格" disabled={busy} onClick={() => type(key)}><Delete size={23}/></button>
          : <button key={key} disabled={busy} onClick={() => type(key)}>{key}</button>)}
      </div>
      {message && <p className="positive text-sm mt-2" role="status">{message}</p>}
      {error && sentence === null && <p className="error" role="alert">{error}</p>}
      <div className="flex items-center gap-3 mt-3">
        {item && !copying && <button className="icon-btn danger" aria-label={ordinary ? '删除记录' : '移除'}
          disabled={busy} onClick={() => commit('delete')}><Trash2 size={20}/></button>}
        {entry && <button className="icon-btn" aria-label="复制到今天" disabled={busy}
          onClick={() => {
            setDate(today)
            setCopying(true)
            setOptions({ ...entryOptions(), accountId: options.accountId, tagText: options.tagText })
            setError('')
            replaceOnType.current = true
          }}><Copy size={19}/></button>}
        {ordinary && !entry && <button className="choice flex-1" disabled={!canSave} onClick={() => commit('continue')}>保存并继续</button>}
        <button className="primary" disabled={!canSave} onClick={() => commit('save')}><Check size={19}/>保存</button>
      </div>
      {recovering && settlement && <RecoverySheet ledger={ledger} settlement={settlement}
        close={() => setRecovering(false)} updated={() => updated()}/>}
    </Sheet>
  )
}
