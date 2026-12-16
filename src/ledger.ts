export type Kind = 'expense' | 'income'
export interface Category { kind: Kind; name: string; position?: number }
export interface Account { id: string; name: string; initial: number }
export interface Transfer { id: string; from: string; to: string; date: string; cents: number }
export interface Goal { id: string; name: string; target: number; saved: number; deadline: string }
export const claimLabels = { share: 'AA 分摊', advance: '垫付', reimburse: '报销' }
export const recoveryLabels = { ...claimLabels, refund: '退款' }
export type ClaimType = keyof typeof claimLabels
export interface Bill {
  id: string
  kind: Kind
  cents: number
  category: string
  note: string
  accountId?: string
  tags?: string[]
}
export interface Entry extends Bill {
  date: string
  createdAt: number
  sourceId?: string
  linkedId?: string
  recovery?: 'refund' | ClaimType
  claim?: { type: ClaimType; cents: number }
}
export const frequencies = { week: '每周', month: '每月', year: '每年' }
export type Frequency = keyof typeof frequencies
export interface Recurring extends Bill {
  frequency: Frequency
  day: number
  next: string
}
export interface Budget { month: string; cents: number; category?: string }
export interface Ledger {
  entries: Entry[]
  customCategories: Category[]
  budgets: Budget[]
  favorites: Bill[]
  recurring: Recurring[]
  accounts: Account[]
  transfers: Transfer[]
  goals: Goal[]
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
  const { kind, cents, category, note, accountId, tags } = bill
  return { id, kind, cents, category, note, accountId, tags, date, createdAt: Date.now() }
}

export function customNames(ledger: Ledger, kind: Kind) {
  return ledger.customCategories.filter(item => item.kind === kind)
    .sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity)).map(item => item.name)
}

export function orderedCategories(ledger: Ledger, kind: Kind) {
  const recent = ledger.entries.filter(item => item.kind === kind).sort((a, b) => b.createdAt - a.createdAt)
  const names = [...new Set(recent.map(item => item.category))].slice(0, 3)
  const custom = customNames(ledger, kind)
  if (ledger.customCategories.some(item => item.kind === kind && item.position !== undefined)) {
    return [...custom, ...presets[kind]]
  }
  return [...new Set([...names, ...presets[kind], ...custom])]
}

export function validDate(value: string) {
  return typeof value === 'string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(value) && localDate(new Date(value + 'T12:00:00')) === value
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
    (entry.recovery && recoveryLabels[entry.recovery].toLowerCase().includes(keyword)) ||
    (entry.claim && claimLabels[entry.claim.type].toLowerCase().includes(keyword)) ||
    entry.category.normalize('NFKC').toLowerCase().includes(keyword) ||
    entry.note.normalize('NFKC').toLowerCase().includes(keyword) ||
    entry.tags?.some(tag => ('#' + tag).normalize('NFKC').toLowerCase().includes(keyword))
  ).sort(byDate)
}

// 账单保留原始流水，统计将收回的款项抵扣到原消费日。账户余额仍按到账日计算。
export function reportEntries(entries: Entry[]): Entry[] {
  const offsets = new Map<string, number>()
  for (const item of entries) {
    if (item.linkedId) offsets.set(item.linkedId, (offsets.get(item.linkedId) ?? 0) + item.cents)
  }
  if (!offsets.size) return entries
  const result: Entry[] = []
  for (const entry of entries) {
    if (entry.linkedId) continue
    const offset = offsets.get(entry.id)
    if (!offset) result.push(entry)
    else if (offset < entry.cents) result.push({ ...entry, cents: entry.cents - offset })
  }
  return result
}

export function accountBalances(ledger: Ledger, through = localDate()) {
  const balances = new Map(ledger.accounts.map(item => [item.id, item.initial]))
  function add(id: string, cents: number) {
    balances.set(id, (balances.get(id) ?? 0) + cents)
  }
  for (const item of ledger.entries) {
    if (item.date <= through && item.accountId) add(item.accountId, item.kind === 'income' ? item.cents : -item.cents)
  }
  for (const item of ledger.transfers) {
    if (item.date > through) continue
    add(item.from, -item.cents)
    add(item.to, item.cents)
  }
  return balances
}

export function summarize(entries: Entry[], month: string) {
  const days = new Map<string, Entry[]>()
  const totals = new Map<string, { expense: number; income: number }>()
  let expense = 0
  let income = 0
  let gross = 0
  let received = false
  for (const entry of entries.filter(item => item.date.startsWith(month + '-')).sort(byDate)) {
    if (!days.has(entry.date)) {
      days.set(entry.date, [])
      totals.set(entry.date, { expense: 0, income: 0 })
    }
    days.get(entry.date)!.push(entry)
    if (entry.kind === 'expense') gross += entry.cents
    if (entry.linkedId) received = true
  }
  for (const entry of reportEntries(entries)) {
    const day = totals.get(entry.date)
    if (!day) continue
    day[entry.kind] += entry.cents
    if (entry.kind === 'income') income += entry.cents
    else expense += entry.cents
  }
  return { expense, income, balance: income - expense, days, totals, adjusted: received || gross !== expense }
}

export function backupJSON(ledger: Ledger, syncId?: string) {
  return JSON.stringify({ app: 'ohokane', version: 4, currency: 'CNY', syncId, ...ledger }, null, 2)
}

const validKind = (value: unknown): value is Kind => value === 'income' || value === 'expense'

const validAmount = (value: number) => Number.isSafeInteger(value) && value > 0 && value < 1e11
const validName = (value: string, max: number) =>
  typeof value === 'string' && !!value && value === value.trim() && value.length <= max
const claimTypes = Object.keys(claimLabels)

export function validateRelations(entries: Entry[]) {
  const byId = new Map(entries.map(entry => [entry.id, entry]))
  const sources = new Set<string>()
  const sums = new Map<string, { refunds: number; received: number }>()
  for (const item of entries) {
    if (item.sourceId !== undefined) {
      if (typeof item.sourceId !== 'string' || !item.sourceId || sources.has(item.sourceId)) {
        throw new Error('导入记录重复或缺少来源，请重新核对。')
      }
      sources.add(item.sourceId)
    }
    if (item.claim !== undefined && (item.kind !== 'expense' || !item.claim ||
        !claimTypes.includes(item.claim.type) || !validAmount(item.claim.cents) || item.claim.cents > item.cents)) {
      throw new Error('应收金额必须大于零且不能超过支出。')
    }
    if (item.linkedId === undefined && item.recovery === undefined) continue
    const original = item.linkedId && byId.get(item.linkedId)
    if (!original || original.kind !== 'expense' || item.kind !== 'income' || !item.recovery ||
        (item.recovery !== 'refund' && item.recovery !== original.claim?.type)) {
      throw new Error('请先处理与原支出关联的退款或收款记录。')
    }
    if (item.date < original.date) throw new Error('收款日期不能早于原支出。')
    const sum = sums.get(original.id) ?? { refunds: 0, received: 0 }
    if (item.recovery === 'refund') sum.refunds += item.cents
    else sum.received += item.cents
    const due = original.claim?.cents ?? 0
    if (sum.refunds + due > original.cents) throw new Error('退款和应收合计不能超过支出。')
    if (sum.received > due) throw new Error('累计收款不能超过应收金额。')
    sums.set(original.id, sum)
  }
}

export function parseBackup(source: string): Ledger {
  let data
  try {
    data = JSON.parse(source)
  } catch {
    throw new Error('无法读取文件，请选择 ohokane 导出的 JSON 备份。')
  }
  if (data?.app !== 'ohokane' || ![3, 4].includes(data.version) || data.currency !== 'CNY') {
    throw new Error('备份格式或版本不支持，原账本未改动。')
  }
  if (data.version === 3) Object.assign(data, { accounts: [], transfers: [], goals: [] })
  const collections = ['entries', 'favorites', 'recurring', 'customCategories', 'budgets', 'accounts', 'transfers', 'goals']
  if (collections.some(key => !Array.isArray(data[key]))) throw new Error('备份数据不完整，原账本未改动。')
  function checkId(ids: Set<string>, id: string) {
    if (typeof id !== 'string' || !id || ids.has(id)) throw new Error('备份记录缺少标识或有重复。')
    ids.add(id)
  }
  const accountIds = new Set<string>()
  const accountNames = new Set<string>()
  const accounts = data.accounts.map((item: Account) => {
    checkId(accountIds, item?.id)
    const { id, name, initial } = item
    if (!validName(name, 20) || accountNames.has(name) || !Number.isSafeInteger(initial) || Math.abs(initial) >= 1e11) {
      throw new Error('账户名称重复或余额无效。')
    }
    accountNames.add(name)
    return { id, name, initial }
  })
  const transferIds = new Set<string>()
  const transfers = data.transfers.map((item: Transfer) => {
    checkId(transferIds, item?.id)
    const { id, from, to, date, cents } = item
    if (!accountIds.has(from) || !accountIds.has(to) || from === to || !validDate(date) || !validAmount(cents)) {
      throw new Error('转账记录无效，请检查账户、日期和金额。')
    }
    return { id, from, to, date, cents }
  })
  const goalIds = new Set<string>()
  const goals = data.goals.map((item: Goal) => {
    checkId(goalIds, item?.id)
    const { id, name, deadline, saved, target } = item
    if (!validName(name, 24) || !validDate(deadline) || !validAmount(target)
        || !Number.isSafeInteger(saved) || saved < 0 || saved > target) throw new Error('存钱目标无效。')
    return { id, name, deadline, saved, target }
  })
  const names = { expense: new Set(presets.expense), income: new Set(presets.income) }
  const customCategories = data.customCategories.map((item: Category) => {
    if (!validKind(item?.kind) || !validName(item.name, 12) || names[item.kind].has(item.name)
        || (item.position !== undefined && (!Number.isSafeInteger(item.position) || item.position < 0))) {
      throw new Error('备份中的分类无效或重复，原账本未改动。')
    }
    names[item.kind].add(item.name)
    return { kind: item.kind, name: item.name, position: item.position }
  })
  function readBill(item: Bill, ids: Set<string>): Bill {
    checkId(ids, item?.id)
    const { id, kind, cents, category, note, accountId, tags } = item
    if (!validKind(kind) || !validAmount(cents) || !names[kind].has(category) || typeof note !== 'string'
        || (accountId !== undefined && !accountIds.has(accountId))
        || (tags !== undefined && (!Array.isArray(tags) || tags.length > 8 || tags.some(tag => !validName(tag, 20))))) {
      throw new Error('备份中的账单无效，请检查分类、账户、金额或标签。')
    }
    return { id, kind, cents, category, note, accountId, tags }
  }
  const entryIds = new Set<string>()
  const entries = data.entries.map((item: Entry) => {
    const bill = readBill(item, entryIds)
    const { date, createdAt, sourceId, claim, recovery, linkedId } = item
    if (!validDate(date) || !Number.isSafeInteger(createdAt) || createdAt < 0 || claim === null) {
      throw new Error('备份中的记录无效，原账本未改动。')
    }
    return { ...bill, date, createdAt, sourceId, claim: claim && { type: claim.type, cents: claim.cents }, recovery, linkedId }
  })
  validateRelations(entries)
  const favoriteIds = new Set<string>()
  const favorites = data.favorites.map((item: Bill) => readBill(item, favoriteIds))
  const ruleIds = new Set<string>()
  const recurring = data.recurring.map((item: Recurring) => {
    const bill = readBill(item, ruleIds)
    const { frequency, next, day } = item
    if (typeof frequency !== 'string' || !Object.hasOwn(frequencies, frequency)
        || !validDate(next) || !Number.isInteger(day) || day < 1 || day > 31) {
      throw new Error('备份中的周期账单无效，原账本未改动。')
    }
    return { ...bill, frequency, next, day }
  })
  const budgetKeys = new Set<string>()
  const budgets = data.budgets.map((item: Budget) => {
    const key = item?.month + '/' + (item?.category ?? '')
    if (typeof item?.month !== 'string' || !validDate(item.month + '-01') || budgetKeys.has(key)
        || (item.category !== undefined && !names.expense.has(item.category)) || !validAmount(item.cents)) {
      throw new Error('备份中的预算无效或重复，原账本未改动。')
    }
    budgetKeys.add(key)
    return { month: item.month, cents: item.cents, category: item.category }
  })
  return { entries, customCategories, budgets, favorites, recurring, accounts, transfers, goals }
}

function csvText(value: string) {
  const text = /^\s*[=+@-]/.test(value) ? "'" + value : value
  return '"' + text.replaceAll('"', '""') + '"'
}

export function exportCSV({ entries, accounts, transfers }: Ledger) {
  const names = new Map(accounts.map(item => [item.id, item.name]))
  const display = (id?: string) => csvText(id ? names.get(id) ?? '' : '')
  const rows = [...entries, ...transfers].sort((a, b) => b.date.localeCompare(a.date) ||
    ('createdAt' in b ? b.createdAt : 0) - ('createdAt' in a ? a.createdAt : 0))
  const lines = rows.map(item => {
    const amount = (item.cents / 100).toFixed(2)
    if ('from' in item) return [item.date, '转账', '', amount, '', display(item.from), display(item.to), '', '', ''].join(',')
    return [
      item.date, item.recovery ? recoveryLabels[item.recovery] + '到账' : item.kind === 'expense' ? '支出' : '收入',
      csvText(item.category), amount, csvText(item.note), display(item.accountId), '', csvText(item.tags?.join(' ') ?? ''),
      item.claim ? claimLabels[item.claim.type] : '', item.claim ? (item.claim.cents / 100).toFixed(2) : '',
    ].join(',')
  })
  return '\uFEFF' + ['日期,类型,分类,金额（元）,备注,账户,转入账户,标签,待收类型,应收金额（元）', ...lines].join('\r\n')
}
