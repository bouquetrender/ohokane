export type Kind = 'expense' | 'income'
export interface Category { kind: Kind; name: string }
export interface Bill {
  id: string
  kind: Kind
  cents: number
  category: string
  note: string
}
export interface Entry extends Bill {
  date: string
  createdAt: number
}
export const frequencies = { week: '每周', month: '每月', year: '每年' }
export type Frequency = keyof typeof frequencies
export interface Recurring extends Bill {
  frequency: Frequency
  day: number
  next: string
}
export interface Budget { month: string; cents: number }
export interface Ledger {
  entries: Entry[]
  customCategories: Category[]
  budgets: Budget[]
  favorites: Bill[]
  recurring: Recurring[]
}

const quickNotes: Record<Kind, Record<string, string[]>> = {
  expense: {
    餐饮: ['早餐', '午餐', '晚餐', '夜宵', '饮品'],
    交通: ['地铁', '公交', '打车', '加油', '停车'],
    购物: ['衣服', '鞋包', '数码', '美妆', '饰品'],
    住房: ['房租', '房贷', '水费', '电费', '物业'],
    日用: ['超市', '清洁', '洗护', '纸巾', '快递'],
    娱乐: ['电影', '游戏', '会员', '健身', '聚会'],
    医疗: ['挂号', '买药', '检查', '治疗', '体检'],
    旅行: ['机票', '车票', '住宿', '门票', '租车'],
    其他: ['话费', '网费', '学习', '宠物', '人情'],
  },
  income: {
    工资: ['月薪', '底薪', '绩效', '加班', '补贴'],
    奖金: ['年终', '季度', '全勤', '提成', '项目'],
    兼职: ['接单', '稿费', '家教', '代购', '劳务'],
    理财: ['利息', '分红', '基金', '股票', '债券'],
    红包: ['生日', '春节', '节日', '婚礼', '礼金'],
    退款: ['退货', '退票', '退订', '押金', '差价'],
    其他: ['报销', '收款', '返现', '闲置', '补助'],
  },
}

export const presets = {
  expense: Object.keys(quickNotes.expense),
  income: Object.keys(quickNotes.income),
}

export function noteSuggestions(kind: Kind, category: string) {
  return presets[kind].includes(category) ? quickNotes[kind][category] : []
}

export const two = (n: number) => String(n).padStart(2, '0')

export function localDate(date = new Date()) {
  return [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join('-')
}

export function moveMonth(month: string, delta: number) {
  const [year, m] = month.split('-').map(Number)
  return localDate(new Date(year, m - 1 + delta, 1)).slice(0, 7)
}

export function monthLength(month: string) {
  const [year, m] = month.split('-').map(Number)
  return new Date(year, m, 0).getDate()
}

export function nextOccurrence(rule: Recurring) {
  const date = new Date(rule.next + 'T12:00:00')
  if (rule.frequency === 'week') {
    date.setDate(date.getDate() + 7)
  } else {
    date.setMonth(date.getMonth() + (rule.frequency === 'month' ? 1 : 12), 1)
    date.setDate(Math.min(rule.day, monthLength(localDate(date).slice(0, 7))))
  }
  return localDate(date)
}

export function newEntry(bill: Bill, date: string, id: string = crypto.randomUUID()): Entry {
  const { kind, cents, category, note } = bill
  return { id, kind, cents, category, note, date, createdAt: Date.now() }
}

export function orderedCategories(ledger: Ledger, kind: Kind) {
  const recent = ledger.entries.filter(item => item.kind === kind).sort((a, b) => b.createdAt - a.createdAt)
  const names = [...new Set(recent.map(item => item.category))].slice(0, 3)
  const custom = ledger.customCategories.filter(item => item.kind === kind).map(item => item.name)
  return [...new Set([...names, ...presets[kind], ...custom])]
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
  return JSON.stringify({ app: 'ohokane', version: 3, currency: 'CNY', ...ledger }, null, 2)
}

const validKind = (value: unknown): value is Kind => value === 'income' || value === 'expense'

export function parseBackup(source: string): Ledger {
  let data
  try {
    data = JSON.parse(source)
  } catch {
    throw new Error('无法读取文件，请选择 ohokane 导出的 JSON 备份。')
  }
  if (data?.app !== 'ohokane' || data.version !== 3 || data.currency !== 'CNY'
      || !Array.isArray(data.favorites) || !Array.isArray(data.recurring)
      || !Array.isArray(data.entries) || !Array.isArray(data.customCategories) || !Array.isArray(data.budgets)) {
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
  function readBill(item: Bill, ids: Set<string>): Bill {
    if (!validKind(item?.kind) || typeof item.id !== 'string' || !item.id || ids.has(item.id)
        || !Number.isSafeInteger(item.cents) || item.cents <= 0 || item.cents >= 1e11
        || !names[item.kind].has(item.category) || typeof item.note !== 'string') {
      throw new Error('备份中的记录无效或重复，原账本未改动。')
    }
    ids.add(item.id)
    const { id, kind, cents, category, note } = item
    return { id, kind, cents, category, note }
  }
  const entryIds = new Set<string>()
  const entries = data.entries.map((item: Entry) => {
    const bill = readBill(item, entryIds)
    if (typeof item.date !== 'string' || !validDate(item.date)
        || !Number.isSafeInteger(item.createdAt) || item.createdAt < 0) {
      throw new Error('备份中的记录日期无效，原账本未改动。')
    }
    return { ...bill, date: item.date, createdAt: item.createdAt }
  })
  const favoriteIds = new Set<string>()
  const favorites = data.favorites.map((item: Bill) => readBill(item, favoriteIds))
  const ruleIds = new Set<string>()
  const recurring = data.recurring.map((item: Recurring) => {
    const bill = readBill(item, ruleIds)
    const { frequency, next, day } = item
    if (!Object.hasOwn(frequencies, frequency) || typeof frequency !== 'string'
        || typeof next !== 'string' || !validDate(next) || !Number.isInteger(day) || day < 1 || day > 31) {
      throw new Error('备份中的周期账单无效，原账本未改动。')
    }
    return { ...bill, frequency, next, day }
  })
  const months = new Set<string>()
  const budgets = data.budgets.map((item: Budget) => {
    if (typeof item?.month !== 'string' || !validDate(item.month + '-01') || months.has(item.month)
        || !Number.isSafeInteger(item.cents) || item.cents <= 0 || item.cents >= 1e11) {
      throw new Error('备份中的月度预算无效或重复，原账本未改动。')
    }
    months.add(item.month)
    return { month: item.month, cents: item.cents }
  })
  return { entries, customCategories, budgets, favorites, recurring }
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
