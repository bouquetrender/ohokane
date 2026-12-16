import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Editor } from './Editor'
import { byDate, localDate, money, moveMonth, reportEntries, searchEntries, type Entry, type Ledger } from './ledger'
import { HoldButton } from './HoldButton'
import { recoveryLabels } from './settlement'
import type { useUndo } from './useUndo'

const periods = { all: '全部时间', month: '本月', recent: '近三个月' }

export function EntrySearch({ ledger, reload, undo }: {
  ledger: Ledger; reload: () => Promise<void>; undo: ReturnType<typeof useUndo>
}) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(60)
  const [period, setPeriod] = useState<keyof typeof periods>('all')
  const [tag, setTag] = useState('')
  const [account, setAccount] = useState('')
  const [editing, setEditing] = useState<{ item: Entry; copy?: boolean }>()
  const tags = useMemo(() => [...new Set(ledger.entries.flatMap(entry => entry.tags ?? []))], [ledger.entries])
  const amounts = useMemo(() => new Map(reportEntries(ledger.entries).map(item => [item.id, item.cents])), [ledger.entries])
  const today = localDate()
  const month = today.slice(0, 7)
  const start = period === 'month' ? month : moveMonth(month, -2)
  const active = !!query.trim() || !!tag || !!account || period !== 'all'
  const results = active ? (query.trim() ? searchEntries(ledger.entries, query) : [...ledger.entries].sort(byDate)).filter(entry =>
    (period === 'all' || (entry.date >= start && entry.date <= today)) &&
    (!tag || entry.tags?.includes(tag)) && (!account || account === entry.accountId)) : []
  const totals = { income: 0, expense: 0 }
  let adjusted = false
  for (const item of results) {
    const cents = amounts.get(item.id) ?? 0
    totals[item.kind] += cents
    if (cents !== item.cents) adjusted = true
  }

  return (
    <>
      <label className="search-field">
        <Search className="muted" size={18}/>
        <input type="search" aria-label="分类、备注、标签或金额" placeholder="分类、备注、标签或金额"
          autoFocus autoComplete="off" enterKeyHint="search" value={query}
          onChange={event => { setQuery(event.target.value); setLimit(60) }}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur()
          }}/>
      </label>
      <div className="segments mt-3" aria-label="搜索时间" role="group">
        {(Object.keys(periods) as (keyof typeof periods)[]).map(key =>
          <button key={key} aria-pressed={key === period} onClick={() => { setPeriod(key); setLimit(60) }}>{periods[key]}</button>)}
      </div>
      <div className="flex gap-4">
        {(tags.length > 0 || tag) && <select className="text-input flex-1" aria-label="筛选标签" value={tag} onChange={event => { setTag(event.target.value); setLimit(60) }}>
          <option value="">全部标签</option>
          {[...new Set([...tags, tag])].filter(Boolean).map(name => <option key={name} value={name}>#{name}</option>)}
        </select>}
        {!!ledger.accounts.length && <select className="text-input flex-1" aria-label="筛选账户" value={account} onChange={event => { setAccount(event.target.value); setLimit(60) }}>
          <option value="">全部账户</option>
          {ledger.accounts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>}
      </div>
      <p className="muted text-sm mt-4 mb-1 flex flex-wrap justify-between gap-x-2" role="status">{!active ? '输入关键词或选择筛选条件' :
        results.length ? '找到 ' + results.length + ' 笔记录' : '没有找到匹配的记录'}
        {period !== 'all' && <span className="inline-block">{start}-01 至 {today}</span>}
      </p>
      {!!results.length && <div className="figures search-total">
        <div><span>支出</span><b>¥ {money(totals.expense)}</b></div>
        <div><span>收入</span><b>¥ {money(totals.income)}</b></div>
      </div>}
      {adjusted && <p className="muted text-xs py-2">退款和收款抵扣原单支出，明细显示原始金额。</p>}
      {undo.notice}
      <div className="stats-list" key={JSON.stringify([period, tag, account, query])}>
        {results.slice(0, limit).map(entry => (
          <HoldButton key={entry.id} className="hold expense-detail w-full text-left"
            onClick={() => setEditing({ item: entry })} onHold={() => setEditing({ item: entry, copy: true })}>
            <span className="wrap-anywhere">
              {entry.recovery ? recoveryLabels[entry.recovery] : entry.category}
              <time className="muted text-sm ml-3 whitespace-nowrap" dateTime={entry.date}>
                {entry.date.replaceAll('-', '.')}
              </time>
              {entry.note && <span className="block muted text-sm mt-1 whitespace-pre-wrap">{entry.note}</span>}
              {entry.tags && <span className="block positive text-sm mt-1">#{entry.tags.join(' #')}</span>}
            </span>
            <span className={entry.kind === 'income' ? 'positive' : ''}>
              {entry.kind === 'income' ? '+' : '−'}{money(entry.cents)}
            </span>
          </HoldButton>
        ))}
        {results.length > limit && <button className="choice w-full" onClick={() => setLimit(limit + 60)}>查看更多</button>}
      </div>
      {editing && <Editor {...editing} ledger={ledger} reload={reload} close={() => setEditing(undefined)}
        updated={async (_, deleted) => {
          await reload()
          setEditing(undefined)
          if (deleted) undo.setDeleted(deleted)
        }}/>}
    </>
  )
}
