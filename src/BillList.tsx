import { useState } from 'react'
import { ChevronRight, Plus } from 'lucide-react'
import { frequencies, localDate, money, newEntry, type Bill, type Ledger, type Recurring } from './ledger'
import { saveBill } from './storage'
import { Editor } from './Editor'

export function BillList({ mode, ledger, reload, updated }: {
  mode: 'favorites' | 'recurring'
  ledger: Ledger
  reload: () => Promise<void>
  updated: (date: string) => Promise<void>
}) {
  const [editing, setEditing] = useState<Bill | Recurring | 'new'>()
  const [posting, setPosting] = useState(false)
  const [error, setError] = useState('')
  const auto = mode === 'recurring'
  const rows: (Bill | Recurring)[] = auto ? [...ledger.recurring].sort((a, b) => a.next.localeCompare(b.next)) : ledger.favorites

  async function repeat(bill: Bill) {
    if (posting) return
    setPosting(true)
    try {
      const date = localDate()
      await saveBill(newEntry(bill, date))
      await updated(date)
    } catch {
      setPosting(false)
      setError('记账失败，请重试。')
    }
  }

  return (
    <>
      <p className="muted text-sm leading-6 mb-4">
        {auto ? '打开应用时自动补记到期账单。遇到没有对应日期的月份，按月末记账。'
          : '点「记一笔」直接记入今天。也可以在记账时点星标，把常用的收支保存在这里。'}
      </p>
      <div className="max-h-[45dvh] overflow-y-auto">
        {rows.map(item => (
          <div key={item.id} className="bill-row">
            <button className="text-left flex-1 min-w-0 py-3" onClick={() => setEditing(item)}>
              <span className="flex items-baseline justify-between gap-3">
                <span className="truncate">{item.note || item.category}</span>
                <span className={item.kind === 'income' ? 'positive shrink-0' : 'shrink-0'}>
                  {item.kind === 'income' ? '+' : '−'}{money(item.cents)}
                </span>
              </span>
              {(item.note || 'next' in item) && <span className="block text-sm muted mt-1 wrap-anywhere">
                {item.note && item.category}
                {'next' in item && <>{item.note && ' · '}{frequencies[item.frequency]} · 下次 {item.next}</>}
              </span>}
            </button>
            {auto ? <button className="icon-btn" aria-label="编辑周期账单" onClick={() => setEditing(item)}>
              <ChevronRight size={18}/></button> :
              <button className="positive text-sm py-3" disabled={posting} onClick={() => repeat(item)}>记一笔</button>}
          </div>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary mt-5" onClick={() => setEditing('new')}>
        <Plus size={18}/>{auto ? '新建周期账单' : '新建常用账单'}
      </button>
      {editing && <Editor mode={mode} item={editing === 'new' ? undefined : editing}
        ledger={ledger} reload={reload} close={() => setEditing(undefined)}
        updated={async () => { await reload(); setEditing(undefined) }}/>}
    </>
  )
}
