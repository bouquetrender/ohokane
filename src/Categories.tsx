import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronRight } from 'lucide-react'
import { customNames, presets, type Kind, type Ledger } from './ledger'
import { renameCategory, reorderCategories } from './categoryActions'
import { replaceLedger, saveCategoryOrder } from './storage'
import { Sheet } from './Sheet'

export function Categories({ ledger, reload }: { ledger: Ledger; reload: () => Promise<void> }) {
  const [kind, setKind] = useState<Kind>('expense')
  const [editing, setEditing] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const names = customNames(ledger, kind)
  const choices = [...presets[kind], ...names.filter(item => item !== editing)]
  const next = name.trim()
  const merge = choices.includes(next)

  async function apply(write: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await write()
      await reload()
      setEditing('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '修改失败，请重试。')
    } finally {
      setBusy(false)
    }
  }

  function move(index: number, delta: number) {
    const order = [...names]
    const target = index + delta
    order[index] = names[target]
    order[target] = names[index]
    const { customCategories } = reorderCategories(ledger, kind, order)
    void apply(() => saveCategoryOrder(customCategories, ledger.customCategories))
  }

  function save() {
    if (merge && !window.confirm('将「' + editing + '」合并到「' + next + '」？此操作无法撤销。')) return
    void apply(() => replaceLedger(renameCategory(ledger, kind, editing, next), ledger))
  }

  return <>
    <div className="segments two-tabs">
      <button aria-pressed={kind === 'expense'} disabled={busy} onClick={() => setKind('expense')}>支出</button>
      <button aria-pressed={kind === 'income'} disabled={busy} onClick={() => setKind('income')}>收入</button>
    </div>
    <p className="muted text-sm leading-6 my-4">{names.length
      ? '点击分类可改名或合并。手动排序后，自定义分类会排在内置分类前。'
      : '还没有自定义分类。记账时点分类旁的「＋」即可添加。'}</p>
    {names.map((item, index) => <div key={item} className="bill-row gap-1">
      <button className="flex flex-1 items-center justify-between text-left py-4" disabled={busy}
        onClick={() => { setName(item); setEditing(item); setError('') }}>
        <span className="wrap-anywhere">{item}</span><ChevronRight className="muted" size={16}/>
      </button>
      <button className="icon-btn" aria-label={'上移' + item} disabled={busy || !index}
        onClick={() => move(index, -1)}><ArrowUp size={17}/></button>
      <button className="icon-btn" aria-label={'下移' + item} disabled={busy || index === names.length - 1}
        onClick={() => move(index, 1)}><ArrowDown size={17}/></button>
    </div>)}
    {!editing && error && <p role="alert" className="error">{error}</p>}
    {editing && <Sheet title={'编辑「' + editing + '」'} close={() => { if (!busy) setEditing('') }}>
      <label>分类名称
        <input className="text-input" maxLength={12} value={name} onChange={event => setName(event.target.value)}/>
      </label>
      <label className="block mt-5">或合并到已有分类
        <select className="text-input" value={merge ? next : ''} onChange={event => setName(event.target.value || editing)}>
          <option value="">选择分类</option>
          {choices.map(item => <option key={item}>{item}</option>)}
        </select>
      </label>
      <p className="muted text-sm my-5 leading-6">历史记录、常用和周期账单会一起更新。{kind === 'expense' && '合并时同月分类预算相加。'}</p>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="primary" disabled={busy || !next || next === editing} onClick={save}>{merge ? '合并分类' : '保存名称'}</button>
    </Sheet>}
  </>
}
