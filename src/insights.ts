import { localDate, monthLength, reportEntries, two, type Entry, type Goal, type Ledger, type Recurring } from './ledger.ts'

function pendingBills(ledger: Ledger, month: string, today: string) {
  const pending: { date: string; rule: Recurring }[] = []
  if (month < today.slice(0, 7) || !ledger.recurring.length) return pending
  const last = monthLength(month)
  const firstWeekday = new Date(month + '-01T12:00:00').getDay()
  const recorded = new Set(ledger.entries.map(item => item.id))
  for (const rule of ledger.recurring) {
    if (rule.kind !== 'expense' || rule.next.slice(0, 7) > month) continue
    if (rule.frequency === 'year' && rule.next.slice(5, 7) !== month.slice(5)) continue
    const add = (day: number) => {
      const date = month + '-' + two(day)
      if (date > today && date >= rule.next && !recorded.has(rule.id + '@' + date)) pending.push({ date, rule })
    }
    if (rule.frequency === 'week') {
      // 按星期直接定位当月的首次扣款，避免按周遍历到遥远的月份。
      const weekday = new Date(rule.next + 'T12:00:00').getDay()
      for (let day = (weekday - firstWeekday + 7) % 7 + 1; day <= last; day += 7) add(day)
    } else {
      add(rule.next.startsWith(month) ? Number(rule.next.slice(8)) : Math.min(rule.day, last))
    }
  }
  return pending.sort((a, b) => a.date.localeCompare(b.date))
}

export function monthlyPlan(ledger: Ledger, month: string, today: string) {
  const pending = pendingBills(ledger, month, today)
  const expenses = reportEntries(ledger.entries).filter(item => item.kind === 'expense' && item.date.startsWith(month))
  const current = today.slice(0, 7)
  const daysLeft = month < current ? 0 : monthLength(month) - (month === current ? Number(today.slice(8)) - 1 : 0)
  const budgets = ledger.budgets.filter(item => item.month === month)
  function amounts(limit: number, category?: string) {
    const spent = expenses.reduce((n, item) => !category || category === item.category ? n + item.cents : n, 0)
    const reserved = pending.reduce((n, { rule }) => !category || category === rule.category ? n + rule.cents : n, 0)
    const remaining = limit - spent
    const available = remaining - reserved
    const daily = daysLeft ? Math.floor(Math.max(available, 0) / daysLeft) : 0
    return { spent, reserved, remaining, available, daily }
  }
  const limit = budgets.find(item => !item.category)?.cents
  const categories = budgets.flatMap(item => item.category
    ? [{ name: item.category, limit: item.cents, ...amounts(item.cents, item.category) }] : [])
  return { limit, ...amounts(limit ?? 0), daysLeft, pending, categories }
}

export function goalProgress(goal: Goal, today: string) {
  const remaining = Math.max(0, goal.target - goal.saved)
  const [year, month] = today.split('-').map(Number)
  const [dueYear, dueMonth] = goal.deadline.split('-').map(Number)
  const months = goal.deadline < today ? 0 : (dueYear - year) * 12 + dueMonth - month + 1
  const monthly = months ? Math.ceil(remaining / months) : 0
  return { remaining, months, monthly }
}

export function spendingHighlights(entries: Entry[], start: string, end: string, today: string) {
  const until = end < today ? end : today
  const daily = new Map<string, number>()
  const months = new Map<string, number>()
  const projects = new Map<string, { name: string; count: number; cents: number }>()
  let first = ''
  for (const item of entries) {
    if (item.date > until) continue
    if (!first || item.date < first) first = item.date
    if (item.date < start) continue
    const month = item.date.slice(0, 7)
    const expense = item.kind === 'expense' ? item.cents : 0
    months.set(month, (months.get(month) ?? 0) + expense)
    if (!expense) continue
    daily.set(item.date, (daily.get(item.date) ?? 0) + expense)
    const name = item.note.trim() || item.category
    const project = projects.get(name) ?? { name, count: 0, cents: 0 }
    project.count++
    project.cents += expense
    projects.set(name, project)
  }
  if (!first || start > until) return null
  const from = start > first ? start : first
  const weekday = { days: 0, cents: 0 }
  const weekend = { days: 0, cents: 0 }
  let zeroDays = 0
  let streak = 0
  let longest = 0
  let peak: { date: string; cents: number } | undefined
  const last = new Date(until + 'T12:00:00')
  for (const day = new Date(from + 'T12:00:00'); day <= last; day.setDate(day.getDate() + 1)) {
    const date = localDate(day)
    const cents = daily.get(date) ?? 0
    const group = day.getDay() === 0 || day.getDay() === 6 ? weekend : weekday
    group.days++
    group.cents += cents
    if (!cents) {
      zeroDays++
      longest = Math.max(longest, ++streak)
    } else {
      streak = 0
      if (!peak || cents > peak.cents) peak = { date, cents }
    }
  }
  const cheapest = [...months].filter(([month]) => month < today.slice(0, 7) && month + '-' + two(monthLength(month)) <= until)
    .sort((a, b) => a[1] - b[1])[0]
  const frequent = [...projects.values()].sort((a, b) => b.count - a.count || b.cents - a.cents)[0]
  return { from, until, zeroDays, longest, peak, cheapest, frequent, weekday, weekend }
}

export function progressLabel(value: number, total: number) {
  const tenths = Math.round(value * 1000 / total)
  if (value > 0 && tenths === 0) return '<0.1%'
  if (tenths === 1000 && value !== total) return value < total ? '>99.9%' : '>100%'
  return tenths / 10 + '%'
}
