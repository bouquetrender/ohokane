import { useRef, useState } from 'react'
import {
  ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, ChartPie, ChevronRight, Eye, EyeOff, FileInput,
  FileSpreadsheet, LockKeyhole, Moon, PiggyBank, ReceiptText, RefreshCw, Repeat, Search, Star, Sun, Wallet,
} from 'lucide-react'
import { backupJSON, byDate, exportCSV, localDate, parseBackup, type Ledger } from './ledger'
import { decryptBackup, encryptBackup, isEncryptedBackup } from './backupCrypto'
import { replaceLedger } from './storage'
import { Sheet } from './Sheet'
import { EntrySearch } from './EntrySearch'
import { MonthlyBudget } from './MonthlyBudget'
import { BillList } from './BillList'
import { Accounts } from './Accounts'
import { Categories } from './Categories'
import { Goals } from './Goals'
import { Settlements } from './Settlements'
import { ImportBills } from './ImportBills.tsx'
import { DeviceSync } from './DeviceSync'
import { PwaUpdate } from './PwaUpdate'
import type { useUndo } from './useUndo'
import type { useBackupReminder } from './useBackupReminder'
import type { Theme } from './theme'

const pages = {
  search: { title: '搜索账单', icon: Search },
  budget: { title: '月度预算', icon: Wallet },
  accounts: { title: '账户与转账', icon: ArrowLeftRight },
  goals: { title: '存钱目标', icon: PiggyBank },
  favorites: { title: '常用账单', icon: Star },
  recurring: { title: '周期账单', icon: Repeat },
  settlements: { title: '退款与收款', icon: ReceiptText },
  categories: { title: '自定义分类', icon: ChartPie },
  import: { title: '导入微信和支付宝账单', icon: FileInput },
  sync: { title: '跨设备同步', icon: RefreshCw },
  encrypt: { title: '加密备份', icon: LockKeyhole },
  decrypt: { title: '解密备份', icon: LockKeyhole },
}

async function saveFile(content: string, format: 'json' | 'csv' | 'encrypted.json') {
  const file = new File([content], 'ohokane-' + localDate() + '.' + format,
    { type: format === 'csv' ? 'text/csv' : 'application/json' })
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
  const [restorePlan, setRestorePlan] = useState<{ backup: Ledger; expected: Ledger }>()
  const backup = restorePlan?.backup
  const [encrypted, setEncrypted] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function back() {
    if (busy) return
    setPage(undefined)
    setRestorePlan(undefined)
    setEncrypted('')
    setPassword('')
    setRepeat('')
    setError('')
  }

  function preview(content: string) {
    const data = parseBackup(content)
    data.entries.sort(byDate)
    setRestorePlan({ backup: data, expected: ledger })
    setPage(undefined)
    setPassword('')
    setEncrypted('')
  }

  async function run(action: () => Promise<void>) {
    if (busy) return
    setError('')
    setBusy(true)
    try {
      await action()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '操作失败，请重试。')
    } finally {
      setBusy(false)
    }
  }

  function inspect(file: File) {
    void run(async () => {
      const content = await file.text()
      if (isEncryptedBackup(content)) {
        setEncrypted(content)
        setPage('decrypt')
      } else preview(content)
    })
  }

  const confirmSaved = exported && <button className="choice w-full my-3 positive" onClick={() => {
    reminder.confirmSaved()
    setExported(false)
  }}>确认已保存备份</button>

  if (page || backup) return (
    <Sheet key={page ?? 'restore'} title={page ? pages[page].title : '恢复备份'} close={() => { if (!busy) close() }}
      backLabel="返回设置" back={back}>
      {page === 'search' && <EntrySearch ledger={ledger} reload={reload} undo={undo}/>}
      {page === 'goals' && <Goals ledger={ledger} reload={reload}/>}
      {page === 'accounts' && <Accounts ledger={ledger} reload={reload}/>}
      {page === 'settlements' && <Settlements ledger={ledger} reload={reload}/>}
      {page === 'categories' && <Categories ledger={ledger} reload={reload}/>}
      {page === 'import' && <ImportBills ledger={ledger} reload={reload}/>}
      {page === 'sync' && <DeviceSync busy={busy} setBusy={setBusy} reload={async () => {
        undo.setDeleted(undefined)
        await reload()
      }}/>}
      {page === 'budget' && <MonthlyBudget ledger={ledger} initialMonth={month} reload={reload}/>}
      {(page === 'favorites' || page === 'recurring') &&
        <BillList mode={page} ledger={ledger} reload={reload} updated={updated}/>}
      {page === 'encrypt' && encrypted ? <>
        <p className="muted text-sm mb-5">加密完成。请将文件保存到其他设备或云盘。</p>
        <button className="primary" disabled={busy} onClick={() => run(async () => {
          setExported(await saveFile(encrypted, 'encrypted.json'))
        })}>保存加密文件</button>
        {confirmSaved}
      </> : (page === 'encrypt' || page === 'decrypt') && <form onSubmit={event => {
        event.preventDefault()
        void run(async () => {
          if (page === 'decrypt') preview(await decryptBackup(encrypted, password))
          else {
            setEncrypted(await encryptBackup(backupJSON(ledger), password))
            setPassword('')
            setRepeat('')
            setExported(false)
          }
        })
      }}>
        <p className="text-sm leading-6 muted mb-4">{page === 'encrypt'
          ? '仅加密导出的 JSON 文件。密码至少 8 位，忘记后无法恢复，请单独保管。'
          : '此备份已加密，解密后可以先预览账本内容。'}</p>
        <label>备份密码
          <input className="text-input" type="password" required autoComplete="off" value={password} onChange={event => setPassword(event.target.value)}/>
        </label>
        {page === 'encrypt' && <label className="block mt-4">再次输入密码
          <input className="text-input" type="password" autoComplete="new-password" required value={repeat} onChange={event => setRepeat(event.target.value)}/>
          {repeat && password !== repeat && <span className="text-sm danger">两次密码不一致</span>}
        </label>}
        <button className="primary mt-6" disabled={busy || !password.trim() || (page === 'encrypt' && (password !== repeat || password.trim().length < 8))}>
          {busy ? '处理中…' : page === 'encrypt' ? '生成加密备份' : '解密并预览'}
        </button>
      </form>}
      {backup && <>
        <p className="mb-2">{backup.entries.length} 笔记录，{backup.customCategories.length} 个自定义分类，{backup.budgets.length} 条预算</p>
        {backup.entries.length > 0 && <p className="muted text-sm">{backup.entries.at(-1)?.date} 至 {backup.entries[0].date}</p>}
        <p className="my-5 leading-7">另有 {backup.favorites.length} 笔常用账单、{backup.recurring.length} 笔周期账单、
          {backup.accounts.length} 个账户、{backup.transfers.length} 笔转账和 {backup.goals.length} 个目标。</p>
        <p className="mb-5">恢复会覆盖当前账本，清除上次同步信息，并自动补记到期的周期账单。建议先备份当前账本。</p>
        <button className="primary" disabled={busy} onClick={() => run(async () => {
          await replaceLedger(backup, restorePlan.expected, null)
          undo.setDeleted(undefined)
          await updated(backup.entries[0]?.date)
        })}>确认覆盖并恢复</button>
        <button className="w-full mt-3 py-3 muted" disabled={busy} onClick={back}>取消</button>
      </>}
      {error && <p role="alert" className="error">{error}</p>}
    </Sheet>
  )

  function menu(key: keyof typeof pages) {
    const { title, icon: Icon } = pages[key]
    return <button className="action" key={key} disabled={busy} onClick={() => { setError(''); setPage(key) }}>
      <Icon/>{title}<span><ChevronRight size={16}/></span>
    </button>
  }

  return (
    <Sheet title="设置" close={() => { if (!busy) close() }}>
      <div className="menu-grid">
        {menu('search')}{menu('budget')}{menu('accounts')}{menu('goals')}
        {menu('favorites')}{menu('recurring')}{menu('settlements')}{menu('categories')}
      </div>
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
        共 {ledger.entries.length} 笔记录，默认保存在本机。
        {reminder.due ? '已满 30 天未确认备份，请保存 JSON 文件。'
          : reminder.confirmed ? '上次确认备份于 ' + reminder.confirmed : '建议每 30 天备份一次。'}
      </p>
      {menu('import')}{menu('sync')}{menu('encrypt')}
      <button className="action" disabled={busy} onClick={() => run(async () => {
        setExported(await saveFile(backupJSON(ledger), 'json'))
      })}><ArrowDownToLine/>备份全部数据<span>未加密 JSON</span></button>
      {confirmSaved}
      <button className="action" disabled={busy} onClick={() => input.current?.click()}>
        <ArrowUpFromLine/>从备份恢复<span>JSON</span>
      </button>
      <input ref={input} type="file" hidden accept=".json,application/json"
        onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) inspect(file)
        }}/>
      <button className="action" disabled={busy} onClick={() => run(async () => {
        await saveFile(exportCSV(ledger), 'csv')
      })}><FileSpreadsheet/>导出全部明细<span>CSV</span></button>
      {error && <p role="alert" className="error">{error}</p>}
    </Sheet>
  )
}
