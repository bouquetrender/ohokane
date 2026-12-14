export type Kind = 'expense' | 'income'
export interface Category { kind: Kind; name: string }
export interface Entry {
  id: string
  kind: Kind
  cents: number
  category: string
  date: string
  note: string
  createdAt: number
}
export interface Budget { month: string; cents: number }
export interface Backup { entries: Entry[]; customCategories: Category[]; budgets?: Budget[] }
export interface Ledger extends Backup { budgets: Budget[] }

export const presets = {
  expense: ['餐饮', '交通', '购物', '住房', '日用', '娱乐', '医疗', '旅行', '其他'],
  income: ['工资', '奖金', '兼职', '理财', '红包', '退款', '其他'],
}

export const two = (n: number) => String(n).padStart(2, '0')

export function localDate(date = new Date()) {
  return [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join('-')
}

export function moveMonth(month: string, delta: number) {
  const [year, m] = month.split('-').map(Number)
  return localDate(new Date(year, m - 1 + delta, 1)).slice(0, 7)
}

export function validDate(value: string) {
  return /^[1-9]\d{3}-\d\d-\d\d$/.test(value) && localDate(new Date(value + 'T12:00:00')) === value
}

export function parseCents(input: string) {
  if (!/^\d{1,9}(\.\d{0,2})?$/.test(input)) return 0
  const [yuan, fraction = ''] = input.split('.')
  return Number(yuan) * 100 + Number(fraction.padEnd(2, '0'))
}

export const money = (cents: number) =>
  (cents / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function byDate(a: Entry, b: Entry) {
  return b.date.localeCompare(a.date) || b.createdAt - a.createdAt
}

export function searchEntries(entries: Entry[], query: string) {
  const keyword = query.normalize('NFKC').trim().toLowerCase()
  if (!keyword) return []

  const amount = keyword.match(/^([+−-]?)\s*¥?\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)\s*元?$/)
  const cents = amount ? parseCents(amount[2].replaceAll(',', '')) : 0
  const kind = amount?.[1] ? amount[1] === '+' ? 'income' : 'expense' : undefined
  return entries.filter(entry =>
    (entry.cents === cents && (!kind || entry.kind === kind)) ||
    entry.category.normalize('NFKC').toLowerCase().includes(keyword) ||
    entry.note.normalize('NFKC').toLowerCase().includes(keyword)
  ).sort(byDate)
}

export function summarize(entries: Entry[], month: string) {
  const days = new Map<string, Entry[]>()
  let expense = 0
  let income = 0
  for (const entry of entries.filter(item => item.date.startsWith(month + '-')).sort(byDate)) {
    if (entry.kind === 'income') income += entry.cents
    else expense += entry.cents
    if (!days.has(entry.date)) days.set(entry.date, [])
    days.get(entry.date)!.push(entry)
  }
  return { expense, income, balance: income - expense, days }
}

export function backupJSON(ledger: Ledger) {
  return JSON.stringify({ app: 'ohokane', version: 2, currency: 'CNY', ...ledger }, null, 2)
}

const validKind = (value: unknown): value is Kind => value === 'income' || value === 'expense'

export function parseBackup(source: string): Backup {
  let data
  try {
    data = JSON.parse(source)
  } catch {
    throw new Error('无法读取文件，请选择 ohokane 导出的 JSON 备份。')
  }
  if (data?.app !== 'ohokane' || ![1, 2].includes(data.version) || data.currency !== 'CNY'
      || (data.version === 2 && !Array.isArray(data.budgets))
      || !Array.isArray(data.entries) || !Array.isArray(data.customCategories)) {
    throw new Error('备份格式或版本不支持，原账本未改动。')
  }
  const names = { expense: new Set(presets.expense), income: new Set(presets.income) }
  const customCategories = data.customCategories.map((item: Category) => {
    if (!validKind(item?.kind) || typeof item.name !== 'string' || !item.name.trim()
        || item.name.trim() !== item.name || item.name.length > 12 || names[item.kind].has(item.name)) {
      throw new Error('备份中的分类无效或重复，原账本未改动。')
    }
    names[item.kind].add(item.name)
    return { kind: item.kind, name: item.name }
  })
  const ids = new Set<string>()
  const entries = data.entries.map((item: Entry) => {
    if (!validKind(item?.kind) || typeof item.id !== 'string' || !item.id || ids.has(item.id)
        || !Number.isSafeInteger(item.cents) || item.cents <= 0 || item.cents >= 1e11
        || !names[item.kind].has(item.category) || typeof item.note !== 'string'
        || typeof item.date !== 'string' || !validDate(item.date)
        || !Number.isSafeInteger(item.createdAt) || item.createdAt < 0) {
      throw new Error('备份中的记录无效或重复，原账本未改动。')
    }
    ids.add(item.id)
    const { id, kind, cents, category, date, note, createdAt } = item
    return { id, kind, cents, category, date, note, createdAt }
  })
  if (data.version === 1) return { entries, customCategories }
  const months = new Set<string>()
  const budgets = data.budgets.map((item: Budget) => {
    if (typeof item?.month !== 'string' || !validDate(item.month + '-01') || months.has(item.month)
        || !Number.isSafeInteger(item.cents) || item.cents <= 0 || item.cents >= 1e11) {
      throw new Error('备份中的月度预算无效或重复，原账本未改动。')
    }
    months.add(item.month)
    return { month: item.month, cents: item.cents }
  })
  return { entries, customCategories, budgets }
}

function csvText(value: string) {
  const text = /^\s*[=+@-]/.test(value) ? "'" + value : value
  return '"' + text.replaceAll('"', '""') + '"'
}

export function exportCSV(entries: Entry[]) {
  const rows = [...entries].sort(byDate).map(item => [
    item.date, item.kind === 'expense' ? '支出' : '收入', csvText(item.category),
    (item.cents / 100).toFixed(2), csvText(item.note),
  ].join(','))
  return '\uFEFF' + ['日期,类型,分类,金额（元）,备注', ...rows].join('\r\n')
}
