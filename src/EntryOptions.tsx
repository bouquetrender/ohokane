import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { money, parseCents, type Bill, type ClaimType, type Entry, type Ledger } from './ledger'
import { parseTags } from './quickEntry'
import { AccountChoice } from './AccountChoice'
import { claimLabels, splitClaim, type Settlement } from './settlement'

export function entryOptions(item?: Bill, claim?: Entry['claim']) {
  return {
    accountId: item?.accountId ?? '',
    tagText: item?.tags?.join(' ') ?? '',
    type: claim?.type ?? '' as const,
    amount: claim ? (claim.cents / 100).toFixed(2) : '',
    people: claim?.type === 'share' ? '' : '2',
  }
}

type Options = ReturnType<typeof entryOptions>

export function readOptions(options: Options, expense: boolean, cents: number, settlement?: Settlement) {
  const { tagText, type, amount, people } = options
  const tags = parseTags(tagText)
  const available = cents - (settlement?.refunded ?? 0)
  const count = people.normalize('NFKC').trim()
  const claimCents = amount ? parseCents(amount.normalize('NFKC').trim())
    : type === 'share' ? splitClaim(available, /^\d+$/.test(count) ? Number(count) : 0) : available
  const claim = expense && type ? { type, cents: claimCents } : undefined
  let error = ''
  if (tags.length > 8 || tags.some(tag => tag.length > 20)) error = '最多 8 个标签，每个不超过 20 个字。'
  else if (expense && available < 0) error = '支出金额不能低于已退款金额。'
  else if (claim && !amount && type === 'share' && !claimCents) error = '请输入至少 2 人，每人不少于 0.01 元。'
  else if (claim && (!claimCents || claimCents > available)) error = '应收额需大于 0，且不能超过未退款的支出。'
  else if (settlement?.received && (!claim || claim.cents < settlement.received || claim.type !== settlement.source.claim?.type))
    error = '已有收款记录，应收额不能低于已收款金额，且需保留原待收类型。'
  return { tags, claim, available, error }
}

export function EntryOptions({ ledger, options, update, expense, settlement, openRecovery, result }: {
  ledger: Ledger; options: Options; update: (value: Options) => void; expense: boolean
  settlement?: Settlement; openRecovery: () => void; result: ReturnType<typeof readOptions>
}) {
  const [open, setOpen] = useState(false)
  const { tags, claim, available, error } = result
  const { type, accountId, tagText, amount, people } = options
  const account = ledger.accounts.find(item => item.id === accountId)
  const summary = [account?.name, ...tags.map(tag => '#' + tag), claim && claimLabels[claim.type]].filter(Boolean).join(' · ')
  const recentTags = useMemo(() => {
    if (!open) return []
    const used = new Map<string, number>()
    for (const item of ledger.entries) {
      for (const tag of item.tags ?? []) used.set(tag, Math.max(used.get(tag) ?? 0, item.createdAt))
    }
    return [...used].sort(([, a], [, b]) => b - a).map(([tag]) => tag)
  }, [ledger.entries, open])
  const suggestions = recentTags.filter(tag => !tags.includes(tag)).slice(0, 6)
  function change(patch: Partial<Options>) { update({ ...options, ...patch }) }

  return <>
    <div className="flex items-center justify-between gap-2">
      <button className="flex items-center gap-1 min-w-0 text-sm muted py-3" aria-expanded={open}
        onClick={() => setOpen(!open)}>
        <span className="truncate">{summary || (ledger.accounts.length ? '账户、' : '') + '标签' + (expense ? '、AA 与报销' : '')}</span>
        <ChevronDown size={15} className={open ? 'rotate-180' : ''}/>
      </button>
      {settlement && <button className="flex items-center shrink-0 positive text-sm py-3" onClick={openRecovery}>
        退款与收款<ChevronRight size={15}/>
      </button>}
    </div>
    {open && <div className="entry-options">
      <AccountChoice ledger={ledger} accountId={accountId} select={id => change({ accountId: id })}/>
      <label className="entry-field">标签
        <input type="text" placeholder="多个标签用空格分开" value={tagText} onChange={event => change({ tagText: event.target.value })}/>
      </label>
      {suggestions.length > 0 && tags.length < 8 && <div className="quick-bills" aria-label="最近标签">
        {suggestions.map(tag => <button key={tag} onClick={() => change({ tagText: [...tags, tag].join(' ') })}>#{tag}</button>)}
      </div>}
      {expense && <>
        <label className="entry-field">待收类型
          <select aria-label="待收类型" value={type} disabled={!!settlement?.received}
            onChange={event => change({ type: event.target.value as Options['type'], amount: '', people: '2' })}>
            <option value="">无</option>
            {(Object.keys(claimLabels) as ClaimType[]).map(key => <option key={key} value={key}>{claimLabels[key]}</option>)}
          </select>
        </label>
        {type === 'share' && <label className="entry-field">平分人数（含自己）
          <input type="text" inputMode="numeric" value={people} placeholder="按人数平分"
            onChange={event => change({ people: event.target.value, amount: '' })}/>
        </label>}
        {claim && <>
          <label className="entry-field">应收总额（元）
            <input type="text" inputMode="decimal" value={amount} placeholder={claim.cents > 0 ? (claim.cents / 100).toFixed(2) : '输入应收金额'}
              onFocus={event => event.target.select()} onChange={event => change({ amount: event.target.value })}/>
          </label>
          {!error && <p className="muted text-sm leading-6 mt-2">
            {type === 'share' ? '自己承担 ¥ ' + money(available - claim.cents) + '，' : ''}
            {claim.cents === settlement?.received ? '已收齐。' :
              '待收 ¥ ' + money(claim.cents - (settlement?.received ?? 0)) + '。到账后请在原单登记收款。'}
          </p>}
        </>}
      </>}
    </div>}
    {error && <p role="alert" className="error">{error}</p>}
  </>
}
