import { useRef, useState } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, ChevronRight, Eye, EyeOff, FileSpreadsheet, Moon, Repeat, Search, Star, Sun, Wallet } from 'lucide-react'
import { backupJSON, byDate, exportCSV, localDate, parseBackup, type Ledger } from './ledger'
import { replaceLedger } from './storage'
import { Sheet } from './Sheet'
import { EntrySearch } from './EntrySearch'
import { MonthlyBudget } from './MonthlyBudget'
import { BillList } from './BillList'
import { PwaUpdate } from './PwaUpdate'
import type { useUndo } from './useUndo'
import type { useBackupReminder } from './useBackupReminder'
import type { Theme } from './theme'

const pages = {
  search: { title: '搜索账单', icon: Search },
  budget: { title: '月度预算', icon: Wallet },
  favorites: { title: '常用账单', icon: Star },
  recurring: { title: '周期账单', icon: Repeat },
}

async function saveFile(ledger: Ledger, format: 'json' | 'csv') {
  const csv = format === 'csv'
  const file = new File([csv ? exportCSV(ledger.entries) : backupJSON(ledger)],
    'ohokane-' + localDate() + '.' + format, { type: csv ? 'text/csv' : 'application/json' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return false
    }
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
  return true
}

export function DataMenu({ ledger, month, close, updated, reload, theme, setTheme, undo, reminder, hidden, togglePrivacy }: {
  ledger: Ledger; month: string; close: () => void; updated: (date?: string) => Promise<void>; reload: () => Promise<void>
  theme: Theme; setTheme: (theme: Theme) => void
  undo: ReturnType<typeof useUndo>; reminder: ReturnType<typeof useBackupReminder>
  hidden: boolean; togglePrivacy: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [page, setPage] = useState<keyof typeof pages>()
  const [exported, setExported] = useState(false)
  const [backup, setBackup] = useState<Ledger>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function inspect(file: File) {
    setError('')
    setBusy(true)
    try {
      const data = parseBackup(await file.text())
      data.entries.sort(byDate)
      setBackup(data)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '读取文件失败。')
    } finally {
      setBusy(false)
    }
  }

  async function restore() {
    if (!backup || busy) return
    setBusy(true)
    try {
      await replaceLedger(backup)
      undo.setDeleted(undefined)
      await updated(backup.entries[0]?.date)
    } catch {
      setBusy(false)
      setError('恢复失败，原账本未改动。请检查设备存储空间。')
    }
  }

  if (page) return (
    <Sheet title={pages[page].title} close={close}
      backLabel="返回设置" back={() => setPage(undefined)}>
      {page === 'search' && <EntrySearch ledger={ledger} reload={reload} undo={undo}/>}
      {page === 'budget' && <MonthlyBudget ledger={ledger} initialMonth={month} reload={reload}/>}
      {(page === 'favorites' || page === 'recurring') &&
        <BillList mode={page} ledger={ledger} reload={reload} updated={updated}/>}
    </Sheet>
  )

  return (
    <Sheet title={backup ? '恢复备份' : '设置'} close={() => { if (!busy) close() }}>
      {backup ? <>
        <p className="mb-2">
          {backup.entries.length} 笔记录，{backup.customCategories.length} 个自定义分类，{backup.budgets.length} 个月的预算
        </p>
        {backup.entries.length > 0 && <p className="muted text-sm">
          {backup.entries.at(-1)?.date} 至 {backup.entries[0].date}
        </p>}
        <p className="my-6">
          另有 {backup.favorites.length} 笔常用账单和 {backup.recurring.length} 笔周期账单。
          恢复后会覆盖当前账本的全部数据，自动补记已到期的周期账单。
          建议先备份当前账本。
        </p>
        <button className="primary" disabled={busy} onClick={restore}>确认覆盖并恢复</button>
        <button className="w-full mt-3 py-3 muted" disabled={busy}
          onClick={() => { setBackup(undefined); setError('') }}>取消</button>
      </> : <>
        {(Object.keys(pages) as (keyof typeof pages)[]).map(key => {
          const { title, icon: Icon } = pages[key]
          return <button className="action" key={key} disabled={busy} onClick={() => { setError(''); setPage(key) }}>
            <Icon/>{title}<span><ChevronRight size={16}/></span>
          </button>
        })}
        <button className="action" aria-pressed={hidden} onClick={togglePrivacy}>
          {hidden ? <EyeOff/> : <Eye/>}隐藏首页金额<span>{hidden ? '已开启' : '已关闭'}</span>
        </button>
        <PwaUpdate disabled={busy}/>
        <h3 className="text-sm muted mb-2">主题</h3>
        <div className="segments mb-7" role="group" aria-label="主题">
          <button aria-pressed={theme === 'system'} onClick={() => setTheme('system')}>跟随系统</button>
          <button aria-pressed={theme === 'light'} onClick={() => setTheme('light')}><Sun size={16}/>浅色</button>
          <button aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}><Moon size={16}/>深色</button>
        </div>
        <h3 className="font-medium mb-2">账本数据</h3>
        <p className="text-sm muted leading-6 mb-5">
          共 {ledger.entries.length} 笔记录，仅保存在当前设备。
          {reminder.due ? '已满 30 天未确认备份，请将 JSON 存到「文件」或 iCloud 云盘。'
            : reminder.confirmed ? '上次确认备份于 ' + reminder.confirmed : '建议每 30 天备份一次。'}
        </p>
        <button className="action" onClick={async () => setExported(await saveFile(ledger, 'json'))}>
          <ArrowDownToLine/>备份全部数据<span>JSON</span>
        </button>
        {exported && <button className="choice w-full mb-3 positive" onClick={() => {
          reminder.confirmSaved()
          setExported(false)
        }}>确认已保存备份</button>}
        <button className="action" disabled={busy} onClick={() => input.current?.click()}>
          <ArrowUpFromLine/>从备份恢复<span>JSON</span>
        </button>
        <input ref={input} type="file" hidden accept=".json,application/json"
          onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void inspect(file)
          }}/>
        <button className="action" onClick={() => saveFile(ledger, 'csv')}>
          <FileSpreadsheet/>导出全部明细<span>CSV</span>
        </button>
      </>}
      {error && <p className="error" role="alert">{error}</p>}
    </Sheet>
  )
}
