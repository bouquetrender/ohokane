import type { Ledger } from './ledger'

export function AccountChoice({ ledger, accountId, select }: {
  ledger: Ledger; accountId: string; select: (id: string) => void
}) {
  if (!ledger.accounts.length) return null
  return <label className="entry-field">账户
    <select aria-label="账户" value={accountId} onChange={event => select(event.target.value)}>
      <option value="">未指定</option>
      {ledger.accounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
    </select>
  </label>
}
