import { byDate, type Entry } from './ledger.ts'

export { claimLabels, recoveryLabels } from './ledger.ts'

export function splitClaim(cents: number, people: number) {
  if (!Number.isInteger(people) || people < 2 || people > cents) return 0
  // 余数不能整除时，付款人承担多出的一分。
  return cents - Math.ceil(cents / people)
}

export function settlementFor(source: Entry, receipts: Entry[]) {
  let refunded = 0
  let received = 0
  for (const item of receipts) {
    if (item.recovery === 'refund') refunded += item.cents
    else received += item.cents
  }
  const claim = source.claim?.cents ?? 0
  return { source, receipts: [...receipts].sort(byDate), refunded, received, pending: claim - received, refundable: source.cents - refunded - claim }
}

export type Settlement = ReturnType<typeof settlementFor>

export function listSettlements(entries: Entry[]) {
  const receipts = new Map<string, Entry[]>()
  for (const item of entries) {
    if (!item.linkedId) continue
    if (!receipts.has(item.linkedId)) receipts.set(item.linkedId, [])
    receipts.get(item.linkedId)!.push(item)
  }
  return entries.filter(item => item.kind === 'expense').sort(byDate)
    .map(item => settlementFor(item, receipts.get(item.id) ?? []))
}
