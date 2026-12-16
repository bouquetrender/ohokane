import { localDate, noteSuggestions, parseCents, presets, two, validDate, type Category, type Entry, type Kind } from './ledger.ts'

const aliases: Record<string, string[]> = {
  餐饮: ['早饭', '午饭', '晚饭', '吃饭', '外卖', '咖啡', '奶茶', '瑞幸', '麦当劳', '食堂', '宵夜', '零食', '水果', '小吃', '肯德基'],
  交通: ['出租车', '滴滴', '高铁', '火车', '骑车', '单车', '通勤', '出行'],
  日用: ['便利店'],
  购物: ['淘宝', '京东', '拼多多'],
  住房: ['租金', '燃气', '煤气'],
  医疗: ['看病', '医院', '药店'],
  旅行: ['酒店', '民宿', '旅游'],
  工资: ['薪资', '发薪'],
  奖金: ['年终奖'],
}

export function suggestCategory(kind: Kind, note: string) {
  const names = presets[kind].filter(name => name !== '其他')
  return names.find(name => note.includes(name)) ?? names.find(name =>
    [...noteSuggestions(kind, name), ...(aliases[name] ?? [])].some(word => note.includes(word)))
}

function matchCategory(note: string, custom: Category[]): Category {
  const explicit = custom.find(item => note.startsWith(item.name))
  if (explicit) return explicit
  const income = /^(收入|收到|到账|收款)|到账$/.test(note)
  const expense = /^(支出|花了|支付|付了)/.test(note)
  const candidates: Kind[] = income ? ['income'] : expense ? ['expense'] : ['expense', 'income']
  for (const kind of candidates) {
    const category = suggestCategory(kind, note)
    if (category) return { kind, name: category }
  }
  return { kind: income || /返现|报销|收款/.test(note) ? 'income' : 'expense', name: '其他' }
}

// 只识别一笔明确的金额，多个数字时交由用户修正，避免把日期、数量当成金额。
export function parseQuickEntry(input: string, date: string, today: string, custom: Category[]) {
  let text = input.normalize('NFKC').trim()
  const relative = text.match(/^(今天|昨天|前天)/)
  const absolute = text.match(/^(?:(\d{4})[-年/])?(\d{1,2})[-月/](\d{1,2})日?/)
  if (relative) {
    const day = new Date(today + 'T12:00:00')
    day.setDate(day.getDate() - ['今天', '昨天', '前天'].indexOf(relative[0]))
    date = localDate(day)
    text = text.slice(relative[0].length)
  } else if (absolute) {
    date = [absolute[1] || today.slice(0, 4), two(+absolute[2]), two(+absolute[3])].join('-')
    text = text.slice(absolute[0].length)
  }
  if (!validDate(date)) return
  const amounts = text.match(/[+-]?¥?\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s*(?:元|块钱|块)?/g)
  if (amounts?.length !== 1 || /\.\.|(^|[^\d])\.\d/.test(text)) return
  const amount = amounts[0].trim()
  const cents = parseCents(amount.replace(/[+¥,元块钱\s-]/g, ''))
  if (!cents) return
  const note = text.replace(amounts[0], ' ').replace(/\s+/g, ' ').trim()
  const { kind, name } = matchCategory(amount.startsWith('+') ? '收入' + note :
    amount.startsWith('-') ? '支出' + note : note, custom)
  return { kind, category: name, note, cents, date }
}

export function personalSuggestions(entries: Entry[], kind: Kind, category: string) {
  const usage = new Map<string, { times: number; last: number }>()
  for (const item of entries) {
    if (item.category !== category || item.kind !== kind || item.linkedId) continue
    const note = item.note.trim()
    if (!note || note.length > 18) continue
    const old = usage.get(note)
    usage.set(note, { times: (old?.times ?? 0) + 1, last: Math.max(old?.last ?? 0, item.createdAt) })
  }
  const frequent = [...usage].sort(([, a], [, b]) => b.times - a.times || b.last - a.last)
    .slice(0, 3).map(([note]) => note)
  return [...new Set([...frequent, ...noteSuggestions(kind, category)])].slice(0, 5)
}

export function parseTags(text: string) {
  return [...new Set(text.split(/[\s,，#、]+/).filter(Boolean))]
}
