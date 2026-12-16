import { customNames, presets, type Bill, type Kind, type Ledger } from './ledger.ts'

export function reorderCategories(ledger: Ledger, kind: Kind, names: string[]): Ledger {
  return { ...ledger, customCategories: [
    ...ledger.customCategories.filter(item => item.kind !== kind),
    ...names.map((name, position) => ({ kind, name, position })),
  ] }
}

export function renameCategory(ledger: Ledger, kind: Kind, name: string, next: string): Ledger {
  const names = customNames(ledger, kind)
  if (!names.includes(name) || !next || next === name || next.length > 12) throw new Error('请选择自定义分类并输入新名称。')
  const merge = names.includes(next) || presets[kind].includes(next)
  const update = <T extends Bill>(bill: T) =>
    bill.kind === kind && bill.category === name ? { ...bill, category: next } : bill
  const budgets = ledger.budgets.filter(item => kind !== 'expense' || item.category !== name)
  if (kind === 'expense') {
    for (const item of ledger.budgets.filter(item => item.category === name)) {
      const index = budgets.findIndex(other => other.category === next && other.month === item.month)
      if (index < 0) budgets.push({ ...item, category: next })
      else {
        const cents = budgets[index].cents + item.cents
        if (cents >= 1e11) throw new Error('合并后的分类预算过大，请先调整预算。')
        budgets[index] = { ...budgets[index], cents }
      }
    }
  }
  return {
    ...ledger, budgets,
    customCategories: ledger.customCategories.flatMap(item => item.kind !== kind || item.name !== name
      ? [item] : merge ? [] : [{ ...item, name: next }]),
    entries: ledger.entries.map(update), recurring: ledger.recurring.map(update), favorites: ledger.favorites.map(update),
  }
}
