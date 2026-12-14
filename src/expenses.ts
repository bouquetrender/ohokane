import { byDate, localDate, type Entry } from './ledger'

export const periods = { week: '周', month: '月', year: '年' }
export type Period = keyof typeof periods

export function expenseRange(period: Period, anchor: string) {
  const date = new Date(anchor + 'T12:00:00')
  const year = date.getFullYear()
  const month = date.getMonth()

  if (period === 'year') {
    return { start: year + '-01-01', end: year + '-12-31', label: year + ' 年' }
  }
  if (period === 'month') {
    return {
      start: anchor.slice(0, 7) + '-01',
      end: localDate(new Date(year, month + 1, 0)),
      label: year + ' 年 ' + (month + 1) + ' 月',
    }
  }

  // 用本地日历计算周一至周日，跨月和跨年时也保留完整的一周。
  date.setDate(date.getDate() - (date.getDay() + 6) % 7)
  const start = date.getFullYear() < 1000 ? '1000-01-01' : localDate(date)
  date.setDate(date.getDate() + 6)
  const end = date.getFullYear() > 9999 ? '9999-12-31' : localDate(date)
  const last = start.slice(0, 4) === end.slice(0, 4) ? end.slice(5) : end
  return { start, end, label: (start + ' – ' + last).replaceAll('-', '.') }
}

export function shiftPeriod(period: Period, anchor: string, direction: number) {
  const date = new Date(anchor + 'T12:00:00')
  if (period === 'week') {
    date.setDate(date.getDate() + direction * 7)
  } else {
    const day = date.getDate()
    date.setMonth(date.getMonth() + direction * (period === 'year' ? 12 : 1), 1)
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
    date.setDate(Math.min(day, last))
  }
  if (date.getFullYear() < 1000) return '1000-01-01'
  if (date.getFullYear() > 9999) return '9999-12-31'
  return localDate(date)
}

export function expenseStats(entries: Entry[], start: string, end: string) {
  const groups = new Map<string, { name: string; cents: number; items: Entry[] }>()
  const expenses = entries.filter(item => item.kind === 'expense' && item.date >= start && item.date <= end)
  let total = 0
  for (const item of expenses.sort(byDate)) {
    const group = groups.get(item.category) ?? { name: item.category, cents: 0, items: [] }
    total += item.cents
    group.cents += item.cents
    group.items.push(item)
    groups.set(item.category, group)
  }
  const categories = [...groups.values()].sort((a, b) => b.cents - a.cents)
  return { total, count: expenses.length, categories }
}
