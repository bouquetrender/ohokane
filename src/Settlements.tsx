import { useMemo, useState } from 'react'
import { ChevronRight, Search } from 'lucide-react'
import { money, searchEntries, type Entry, type Ledger } from './ledger'
import { claimLabels, listSettlements } from './settlement'
import { Editor } from './Editor'
import { RecoverySheet } from './RecoverySheet'

const tabs = { pending: '待收款', done: '到账记录', all: '查找原单' }

export function Settlements({ ledger, reload }: { ledger: Ledger; reload: () => Promise<void> }) {
  const [tab, setTab] = useState<keyof typeof tabs>('pending')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const [editing, setEditing] = useState<Entry>()
  const rows = useMemo(() => listSettlements(ledger.entries), [ledger.entries])
  const current = rows.find(row => row.source.id === selected)
  const found = query.trim() ? new Set(searchEntries(ledger.entries, query).map(item => item.linkedId ?? item.id)) : null
  const filtered = rows.filter(({ source, pending, receipts }) =>
    (tab === 'all' || (tab === 'pending' ? pending > 0 : receipts.length > 0)) &&
    (!found || found.has(source.id) || source.date.includes(query.trim()) || receipts.some(row => row.date.includes(query.trim()))))
  const total = filtered.reduce((sum, row) => sum + row.pending, 0)

  async function updated() {
    await reload()
    setEditing(undefined)
    setSelected('')
  }

  return <>
    <div className="segments" role="group" aria-label="退款与收款">
      {(Object.keys(tabs) as (keyof typeof tabs)[]).map(key => (
        <button key={key} aria-pressed={tab === key} onClick={() => { setTab(key); setQuery('') }}>{tabs[key]}</button>
      ))}
    </div>
    {tab === 'pending' && <div className="stats-total mt-4">
      <div className="muted text-sm">{filtered.length} 笔待收款</div>
      <strong>¥ {money(total)}</strong>
    </div>}
    <p className="text-sm muted leading-6 my-3">{tab === 'all'
      ? '打开原单可登记退款。点「编辑」设置 AA 分摊、垫付或报销。'
      : tab === 'pending' ? '点击原单登记收款。需要退款或新增待收款，请先查找原单。' : '按原单汇总。打开后可查看和修改每笔到账记录。'}</p>
    {(tab !== 'pending' || rows.some(row => row.pending > 0)) && <label className="search-field mb-2">
      <Search className="muted" size={18}/>
      <input type="search" placeholder="日期、备注、标签或金额" aria-label="搜索原单" value={query}
        onChange={event => setQuery(event.target.value)}/>
    </label>}
    <div className="max-h-[45dvh] overflow-y-auto" key={query + tab}>
      {!filtered.length && <p className="text-sm text-center muted my-8">{query.trim() ? '没有匹配的原单' :
        tab === 'pending' ? '暂无待收款' : tab === 'done' ? '暂无到账记录' : '暂无支出记录'}</p>}
      {filtered.map(({ source, refunded, received, pending }) => (
        <div className="bill-row" key={source.id}>
          <button className="flex-1 min-w-0 text-left py-3" onClick={() => setSelected(source.id)}>
            <span className="flex justify-between gap-2">
              <span className="truncate">{source.note || source.category}</span>
              <span className="shrink-0 flex items-center gap-1">¥ {money(source.cents)}
                {tab !== 'all' && <ChevronRight className="muted" size={16}/>}
              </span>
            </span>
            <span className="muted block text-sm mt-1 wrap-anywhere">
              {source.date} · {source.category}{source.claim && ' · ' + claimLabels[source.claim.type]}
            </span>
            {source.claim && <span className="block positive text-sm mt-1">
              已收 ¥ {money(received)}　{pending ? '待收 ¥ ' + money(pending) : '已收齐'}
              <progress aria-label="收款进度" value={received} max={source.claim.cents}/>
            </span>}
            {refunded > 0 && <span className="block positive text-sm mt-1">已退 ¥ {money(refunded)}</span>}
          </button>
          {tab === 'all' && <button className="positive py-3 text-sm" onClick={() => setEditing(source)}>编辑</button>}
        </div>
      ))}
    </div>
    {current && !editing && <RecoverySheet ledger={ledger} settlement={current} edit={setEditing}
      updated={updated} close={() => setSelected('')}/>}
    {editing && <Editor ledger={ledger} item={editing} reload={reload} updated={updated} close={() => setEditing(undefined)}/>}
  </>
}
