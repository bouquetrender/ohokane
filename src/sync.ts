import { backupJSON, claimLabels, frequencies, money, parseBackup, type Ledger } from './ledger.ts'
import { decryptBackup, encryptBackup } from './backupCrypto.ts'

export type Connection = { url: string; username: string; password: string; secret: string }
export type Choice = 'local' | 'remote'
const sections = {
  entries: '账单', customCategories: '分类', budgets: '预算', favorites: '常用账单', recurring: '周期账单',
  accounts: '账户', transfers: '转账', goals: '存钱目标',
}

type Row = Ledger[keyof Ledger][number]
function rowKey(row: Row) {
  if ('id' in row) return row.id
  return 'month' in row ? row.month + '/' + (row.category ?? '') : row.kind + '/' + row.name
}

function describe(book: Ledger, row?: Row) {
  const account = (id: string) => book.accounts.find(item => item.id === id)?.name
  if (!row) return '已删除'
  if ('target' in row) return row.name + ' · 已存 ' + money(row.saved) + ' / ' + money(row.target) + ' · ' + row.deadline
  if ('initial' in row) return row.name + ' · 初始余额 ' + money(row.initial)
  if ('position' in row || !('cents' in row)) return row.name + (row.position === undefined ? '' : ' · 排序 ' + (row.position + 1))
  if ('month' in row) return [row.month, row.category, money(row.cents)].filter(Boolean).join(' · ')
  if ('from' in row) return [row.date, account(row.from) + ' → ' + account(row.to), money(row.cents)].join(' · ')
  return [
    'date' in row ? row.date : 'next' in row ? frequencies[row.frequency] + ' · ' + row.next : '',
    row.kind === 'income' ? '收入' : '支出', row.category, row.note, money(row.cents), row.tags?.join(' '),
    row.accountId && account(row.accountId),
    'claim' in row && row.claim && claimLabels[row.claim.type] + ' ' + money(row.claim.cents),
  ].filter(Boolean).join(' · ')
}

function indexRows(items: Row[] = []) {
  return new Map(items.map(item => [rowKey(item), item]))
}

// 两台设备可能各自补记同一期账单，创建时间不同不构成冲突。
function same(a?: Row, b?: Row) {
  const json = (row?: Row) => JSON.stringify(row, (key, value) => key === 'createdAt' ? undefined : value)
  return json(a) === json(b)
}

export function mergeLedgers(local: Ledger, remote?: Ledger, base?: Ledger, choices: Record<string, Choice> = {}) {
  const conflicts: { id: string; title: string; local: string; remote: string }[] = []
  const changes = { upload: 0, download: 0, deleteLocal: 0, deleteRemote: 0 }
  const merged = {} as Ledger
  // 用同一个备份读取器规范字段顺序，同时排除无效引用。
  const current = parseBackup(backupJSON(local))
  for (const key of Object.keys(sections) as (keyof Ledger)[]) {
    const before = indexRows(remote && base?.[key])
    const ours = indexRows(current[key])
    const theirs = indexRows(remote?.[key])
    const rows: Row[] = []
    for (const id of new Set([...ours.keys(), ...theirs.keys()])) {
      const a = ours.get(id)
      const b = theirs.get(id)
      const previous = before.get(id)
      let result = a
      if (!same(a, b)) {
        if (same(a, previous)) result = b
        else if (!same(b, previous)) {
          const token = key + '/' + id
          conflicts.push({ id: token, title: sections[key], local: describe(local, a), remote: describe(remote!, b) })
          if (choices[token] === 'remote') result = b
        }
        if (result === a) {
          if (a) changes.upload++
          else changes.deleteRemote++
        } else if (b) changes.download++
        else changes.deleteLocal++
      }
      if (result) rows.push(result)
    }
    Object.assign(merged, { [key]: rows })
  }
  return { merged, changes, conflicts }
}

export function syncURL(value: string) {
  let url: URL
  try { url = new URL(value.trim()) } catch { throw new Error('文件地址无效。') }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.search ||
      url.pathname.endsWith('/')) throw new Error('请输入 HTTPS 文件地址，不能含账号、密码或查询参数。')
  return url.href
}

async function request(connection: Connection, body?: string, etag?: string) {
  const headers = new Headers()
  if (connection.username) {
    const bytes = new TextEncoder().encode(connection.username + ':' + connection.password)
    headers.set('Authorization', 'Basic ' + btoa(String.fromCharCode(...bytes)))
  }
  if (body) {
    headers.set('Content-Type', 'application/json')
    if (etag) headers.set('If-Match', etag)
    else headers.set('If-None-Match', '*')
  }
  const url = syncURL(connection.url)
  const response = await fetch(url, {
    method: body ? 'PUT' : 'GET', headers, body, cache: 'no-store', credentials: 'omit', redirect: 'error',
    referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000),
  }).catch(() => { throw new Error('连接失败，请检查网络、文件地址和 WebDAV 跨域设置。') })
  if (!body && response.status === 404) return
  if (response.status === 412) throw new Error('其他设备刚刚修改了账本，请重新预览同步。')
  if (response.status === 401 || response.status === 403) throw new Error('访问被拒绝，请核对 WebDAV 账号、密码和权限。')
  if (!(body ? [200, 201, 204] : [200]).includes(response.status)) throw new Error('同步服务返回 ' + response.status + '，请确认目录存在且可读写。')
  return response
}

export async function fetchRemote(connection: Connection) {
  const response = await request(connection)
  if (!response) return {}
  const etag = response.headers.get('ETag')
  if (!etag?.startsWith('"') || !etag.endsWith('"')) {
    throw new Error('服务未提供强 ETag，请允许浏览器读取 ETag 后再同步，以免覆盖其他设备的修改。')
  }
  const json = await decryptBackup(await response.text(), connection.secret)
  const remote = parseBackup(json)
  const { syncId } = JSON.parse(json)
  return { remote, etag, syncId: typeof syncId === 'string' && syncId ? syncId : undefined }
}

export async function uploadRemote(connection: Connection, ledger: Ledger, syncId: string, etag?: string) {
  const body = await encryptBackup(backupJSON(ledger, syncId), connection.secret)
  await request(connection, body, etag)
  const saved = await request(connection)
  if (!saved || (await saved.text()).trim() !== body || !saved.headers.get('ETag')?.startsWith('"')) {
    throw new Error('无法确认云端文件已保存，本机账本未修改。请检查 ETag 与读写权限后重新预览。')
  }
}
