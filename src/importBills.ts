import { unzipSync } from 'fflate'
import { parseCents, two, validDate, type Entry } from './ledger.ts'
import { suggestCategory } from './quickEntry.ts'

export interface ImportRow {
  entry: Entry
  review: string
  selected: boolean
}

function csvRows(data: Uint8Array) {
  let source: string
  try {
    source = new TextDecoder('utf-8', { fatal: true }).decode(data)
  } catch {
    source = new TextDecoder('gb18030').decode(data)
  }

  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i <= source.length; i++) {
    const char = source[i] ?? '\n'
    if (char === '"' && (quoted || !field.trim())) {
      if (quoted && source[i + 1] === '"') {
        field += '"'
        i++
      } else quoted = !quoted
    } else if (!quoted && (char === ',' || char === '\n' || char === '\r')) {
      row.push(field.trim())
      field = ''
      if (char === ',') continue
      if (row.some(Boolean)) rows.push(row)
      row = []
    } else field += char
  }
  if (quoted) throw new Error('CSV 引号不完整，请使用原始账单文件。')
  return rows
}

function xlsxRows(data: Uint8Array) {
  const shared = 'xl/sharedStrings.xml'
  const sheet = 'xl/worksheets/sheet1.xml'
  let remaining = 16 * 1024 * 1024
  const files = unzipSync(data, { filter: file => {
    if (file.name !== shared && file.name !== sheet) return false
    remaining -= file.originalSize
    if (remaining < 0) throw new Error()
    return true
  } })
  const elements = (parent: Document | Element, name: string) =>
    Array.from(parent.getElementsByTagNameNS('*', name))
  function xml(name: string) {
    const source = new TextDecoder().decode(files[name])
    if (!source || source.includes('<!DOCTYPE')) throw new Error()
    const doc = new DOMParser().parseFromString(source, 'application/xml')
    if (elements(doc, 'parsererror').length) throw new Error()
    return doc
  }
  const text = (cell: Element) => elements(cell, 't').map(t => t.textContent).join('').trim()
  const strings = files[shared] ? elements(xml(shared), 'si').map(text) : []
  return elements(xml(sheet), 'row').map(row => {
    const fields: string[] = []
    for (const cell of elements(row, 'c')) {
      // 微信导出的空单元格可能被省略，按列号读取，避免后面的金额、单号错位。
      const letters = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0]
      const col = letters ? [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 : fields.length
      if (col > 63) continue
      const type = cell.getAttribute('t')
      const value = elements(cell, 'v')[0]?.textContent?.trim() ?? ''
      fields[col] = type === 's' ? strings[Number(value)] ?? '' : type === 'inlineStr' ? text(cell) : value
    }
    return fields
  })
}

function transactionTime(input: string) {
  // Excel 的数字日期使用 1899-12-30 为原点，按表内的年月日读取，避免时区偏移。
  if (/^\d{5}(\.\d+)?$/.test(input)) {
    input = new Date(Math.round((Number(input) - 25569) * 86400) * 1000).toISOString()
  }
  const parts = input.match(/^(\d{4})[-/](\d\d?)[-/](\d\d?)(?:[ T]+(\d\d?):(\d\d)(?::(\d\d)(?:\.\d+)?Z?)?)?$/)
  if (!parts) return
  const date = parts[1] + '-' + two(+parts[2]) + '-' + two(+parts[3])
  const time = two(Number(parts[4] ?? 0)) + ':' + (parts[5] ?? '00') + ':' + (parts[6] ?? '00')
  const createdAt = Date.parse(date + 'T' + time)
  if (validDate(date) && createdAt >= 0) return { date, time, createdAt }
}

function matchKey(entry: Pick<Entry, 'date' | 'kind' | 'cents'>) {
  return [entry.date, entry.kind, entry.cents].join('|')
}

export async function readBillFile(file: File, entries: Entry[]) {
  if (file.size > 10 * 1024 * 1024) throw new Error('文件超过 10 MB，请分时间段导出。')
  const data = new Uint8Array(await file.arrayBuffer())
  let rows: string[][]
  if (/\.xlsx$/i.test(file.name)) {
    try { rows = xlsxRows(data) } catch { throw new Error('无法读取 XLSX，请使用解压后的原始账单或缩短导出时间范围。') }
  } else if (/\.csv$/i.test(file.name)) rows = csvRows(data)
  else throw new Error('请选择解压后的 CSV 或 XLSX 账单。')

  const header = rows.findIndex(row => row.some(value => /^交易(时间|日期|创建时间)$/.test(value)) &&
    row.some(value => /^收[\/／]?支/.test(value)))
  if (header < 0) throw new Error('没有找到账单表头，请检查是否为微信或支付宝交易明细。')
  const names = rows[header].map(value => value.normalize('NFKC').replace(/\s/g, ''))
  const index = (pattern: RegExp) => names.findIndex(value => pattern.test(value))
  const alipay = index(/^(交易分类|交易订单号|对方账号|收\/付款方式|交易号)$/) >= 0
  const dateCol = index(/^交易(时间|日期|创建时间)$/)
  const typeCol = index(/^交易(类型|分类)$/)
  const kindCol = index(/^收\/?支/)
  const moneyCol = index(/^金额(\(元\))?$/)
  const orderCol = index(/^交易(单号|订单号|号)$/)
  const statusCol = index(/^(当前状态|交易状态|状态)$/)
  const noteCols = [index(/^交易对方$/), index(/^商品(说明|名称)?$/), index(/^备注$/)]
  if (moneyCol < 0 || (orderCol < 0 && typeCol < 0)) throw new Error('无法识别交易字段，请使用原始账单。')

  const sources = new Set(entries.map(entry => entry.sourceId))
  const existing = new Set(entries.map(matchKey))
  const items: ImportRow[] = []
  let duplicates = 0
  let skipped = 0
  for (const row of rows.slice(header + 1)) {
    if (!row.some(Boolean)) continue
    const read = (col: number) => /^[/-]+$/.test(row[col]) ? '' : row[col] ?? ''
    const timestamp = transactionTime(read(dateCol))
    const kind = read(kindCol) === '支出' ? 'expense' : read(kindCol) === '收入' ? 'income' : null
    const value = read(moneyCol).normalize('NFKC').replace(/^[¥￥]?\s*/, '').replace(/元$/, '')
    const cents = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(value) ? parseCents(value.replaceAll(',', '')) : parseCents(value)
    const status = read(statusCol)
    if (!timestamp || !kind || !cents || /关闭|失败|取消|撤销|未支付|待支付|待付款|待收款|处理中/.test(status)) {
      skipped++
      continue
    }
    const { date, time, createdAt } = timestamp
    const note = [...new Set(noteCols.map(read).filter(Boolean))].join(' · ') || read(typeCol)
    const detail = read(typeCol) + ' ' + note
    const refund = /退款|退回|退还|已退|原路返回/.test(status + detail)
    const order = read(orderCol).replace(/^['\x60]/, '')
    // 同一原单可能同时包含支出和多次部分退款，不能仅按原单号合并。
    const identifier = !order || (refund && kind === 'income')
      ? JSON.stringify([order, date, time, kind, cents, order ? '' : note]) : order
    const sourceId = (alipay ? 'alipay:' : 'wechat:') + identifier
    if (sources.has(sourceId)) {
      duplicates++
      continue
    }
    sources.add(sourceId)
    const category = refund && kind === 'income' ? '退款' : suggestCategory(kind, detail) ?? '其他'
    const entry: Entry = { id: 'import:' + sourceId, kind, cents, category, note, date, createdAt, sourceId }
    const review = refund ? '涉及退款，请核对' : existing.has(matchKey(entry)) ? '同日同额，请核对' : ''
    items.push({ entry, review, selected: !review })
  }
  return { platform: alipay ? '支付宝' : '微信支付', items, duplicates, skipped }
}
