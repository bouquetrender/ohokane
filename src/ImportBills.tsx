import { useMemo, useRef, useState } from 'react'
import { FileSpreadsheet } from 'lucide-react'
import { money, orderedCategories, type Ledger } from './ledger'
import { readBillFile, type ImportRow } from './importBills.ts'
import { AccountChoice } from './AccountChoice'
import { importEntries } from './storage'

export function ImportBills({ ledger, reload }: { ledger: Ledger; reload: () => Promise<void> }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof readBillFile>>>()
  const [accountId, setAccount] = useState('')
  const [reviewOnly, setReviewOnly] = useState(false)
  const [limit, setLimit] = useState(40)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const categories = useMemo(() => ({
    income: orderedCategories(ledger, 'income'), expense: orderedCategories(ledger, 'expense'),
  }), [ledger])

  const rows = preview?.items ?? []
  const selected = rows.filter(row => row.selected)
  const review = rows.filter(row => row.review)
  const visible = reviewOnly ? review : rows
  const totals = { income: 0, expense: 0 }
  for (const { entry } of selected) totals[entry.kind] += entry.cents

  async function inspect(file: File) {
    setBusy(true)
    setPreview(undefined)
    setError('')
    setMessage('')
    setReviewOnly(false)
    setLimit(40)
    setAccount('')
    try {
      setPreview(await readBillFile(file, ledger.entries))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '读取账单失败，请检查文件。')
    } finally {
      setBusy(false)
    }
  }

  function change(item: ImportRow, update: Partial<ImportRow>) {
    if (preview) setPreview({ ...preview, items: rows.map(row => row === item ? { ...row, ...update } : row) })
  }

  async function save() {
    if (busy || !selected.length) return
    setBusy(true)
    setError('')
    try {
      await importEntries(selected.map(({ entry }) => ({ ...entry, accountId: accountId || undefined })))
      setPreview(undefined)
      setMessage('已导入 ' + selected.length + ' 笔账单。')
      await reload()
    } catch (reason) {
      setError(reason instanceof DOMException && reason.name === 'ConstraintError'
        ? '已有相同账单，请重新选择文件核对。'
        : reason instanceof Error ? reason.message : '导入失败，请重新选择文件。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <input ref={fileInput} type="file" hidden accept=".csv,.xlsx" onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) void inspect(file)
      }}/>
      {!preview && <>
        <p className="text-sm muted leading-6 mb-4">
          选择微信支付或支付宝导出的 CSV、XLSX 交易明细。请先解压，单个文件不超过 10 MB。文件在本机解析，确认后才会写入账本。
        </p>
        {message && <p className="positive text-sm mb-4" role="status">{message}</p>}
        <button className="primary" disabled={busy} onClick={() => fileInput.current?.click()}>
          <FileSpreadsheet size={18}/>{busy ? '读取中…' : '选择账单文件'}
        </button>
      </>}
      {preview && <fieldset disabled={busy} className="min-w-0">
        <div className="flex items-center justify-between">
          <h3 className="font-medium">{preview.platform} · {rows.length} 笔可选</h3>
          <button className="text-sm positive min-h-11" onClick={() => fileInput.current?.click()}>重新选择</button>
        </div>
        <p className="muted text-sm leading-6">
          排除 {preview.duplicates} 笔重复，跳过 {preview.skipped} 行非收支、无效或未完成交易。
        </p>
        {!!rows.length && <>
          <AccountChoice ledger={ledger} accountId={accountId} select={setAccount}/>
          <div className="flex items-center justify-between flex-wrap gap-x-3 text-sm">
            {review.length > 0 && <button className="positive min-h-11" aria-pressed={reviewOnly}
              onClick={() => { setReviewOnly(!reviewOnly); setLimit(40) }}>
              {reviewOnly ? '查看全部' : '待核对 ' + review.length + ' 笔'}
            </button>}
            {(selected.length > 0 || review.length < rows.length) && <button className="positive min-h-11 ml-auto" onClick={() => setPreview({
              ...preview, items: rows.map(row => ({ ...row, selected: !selected.length && !row.review })),
            })}>{selected.length ? '取消全选' : '选中无需核对项'}</button>}
          </div>
          {reviewOnly && <p className="muted text-sm mb-3">勾选后将与其他已选账单一起导入。退款按独立收入导入，如需抵扣原单，请在原单登记退款。</p>}
          <div key={String(reviewOnly)} className="max-h-[38dvh] overflow-y-auto">
            {visible.slice(0, limit).map(item => {
              const { entry, selected, review } = item
              const description = entry.note || entry.category
              return <div className="bill-row py-2" key={entry.id}>
                <label className="flex items-center gap-3 flex-1 min-w-0 min-h-12">
                  <input type="checkbox" checked={selected} className="size-5 shrink-0 accent-[var(--accent)]"
                    onChange={event => change(item, { selected: event.target.checked })}/>
                  <span className="min-w-0 wrap-anywhere text-sm">
                    <span className="muted block text-xs">{entry.date} {new Date(entry.createdAt).toTimeString().slice(0, 8)}</span>
                    {description}
                    {review && <span className="danger block text-xs">{review}</span>}
                  </span>
                </label>
                <span className="flex flex-col items-end max-w-[45%] text-sm">
                  <span className={'wrap-anywhere ' + (entry.kind === 'income' ? 'positive' : '')}>
                    {entry.kind === 'income' ? '+' : '−'}{money(entry.cents)}
                  </span>
                  <select aria-label={description + '的分类'} value={entry.category}
                    className="positive min-h-10 max-w-full text-base text-right"
                    onChange={event => change(item, { entry: { ...entry, category: event.target.value } })}>
                    {categories[entry.kind].map(name => <option key={name}>{name}</option>)}
                  </select>
                </span>
              </div>
            })}
            {visible.length > limit && <button className="choice w-full" onClick={() => setLimit(limit + 40)}>查看更多</button>}
          </div>
          <p role="status" className="text-sm flex flex-wrap gap-x-4 py-4">
            <span>支出 ¥ {money(totals.expense)}</span><span>收入 ¥ {money(totals.income)}</span>
          </p>
          <button className="primary" disabled={!selected.length || busy} onClick={save}>
            {busy ? '正在导入…' : '确认导入 ' + selected.length + ' 笔'}
          </button>
        </>}
      </fieldset>}
      {error && <p className="error" role="alert">{error}</p>}
    </>
  )
}
