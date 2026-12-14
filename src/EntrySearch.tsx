import { useState } from 'react'
import { Search } from 'lucide-react'
import { Editor } from './Editor'
import { money, searchEntries, type Entry, type Ledger } from './ledger'
import { HoldButton } from './HoldButton'
import type { useUndo } from './useUndo'

export function EntrySearch({ ledger, reload, undo }: {
  ledger: Ledger; reload: () => Promise<void>; undo: ReturnType<typeof useUndo>
}) {
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<{ item: Entry; copy?: boolean }>()
  const results = searchEntries(ledger.entries, query)
  const hint = !query.trim() ? '搜索全部月份的收入和支出' :
    results.length ? '找到 ' + results.length + ' 笔记录' : '没有找到匹配的记录'

  return (
    <>
      <label className="search-field">
        <Search className="muted" size={18}/>
        <input type="search" aria-label="分类、备注或金额" placeholder="分类、备注或金额"
          autoFocus autoComplete="off" enterKeyHint="search" value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur()
          }}/>
      </label>
      <p className="muted text-sm mt-4 mb-1" role="status">{hint}</p>
      {undo.notice}
      <div className="stats-list" key={query}>
        {results.map(entry => (
          <HoldButton key={entry.id} className="hold expense-detail w-full text-left"
            onClick={() => setEditing({ item: entry })} onHold={() => setEditing({ item: entry, copy: true })}>
            <span className="wrap-anywhere">
              {entry.category}
              <time className="muted text-sm ml-3 whitespace-nowrap" dateTime={entry.date}>
                {entry.date.replaceAll('-', '.')}
              </time>
              {entry.note && <span className="block muted text-sm mt-1 whitespace-pre-wrap">{entry.note}</span>}
            </span>
            <span className={entry.kind === 'income' ? 'positive' : ''}>
              {entry.kind === 'income' ? '+' : '−'}{money(entry.cents)}
            </span>
          </HoldButton>
        ))}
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
