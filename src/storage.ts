import { openDB, type DBSchema, type IDBPTransaction } from 'idb'
import {
  backupJSON, localDate, newEntry, nextOccurrence, parseBackup, presets, validateRelations,
  type Account, type Bill, type Budget, type Category, type Entry, type Goal, type Ledger, type Recurring, type Transfer,
} from './ledger'

export interface SyncState { url: string; syncId: string; ledger: Ledger; time: number }

interface BookDB extends DBSchema {
  entries: { key: string; value: Entry; indexes: { linkedId: string; sourceId: string } }
  categories: { key: [string, string]; value: Category }
  budgets: { key: string; value: Budget }
  limits: { key: [string, string]; value: Budget }
  favorites: { key: string; value: Bill }
  recurring: { key: string; value: Recurring }
  accounts: { key: string; value: Account }
  transfers: { key: string; value: Transfer }
  goals: { key: string; value: Goal }
  sync: { key: string; value: SyncState }
}

const stores = ['entries', 'categories', 'budgets', 'limits', 'favorites', 'recurring', 'accounts', 'transfers', 'goals', 'sync'] as const
const db = openDB<BookDB>('ohokane', 4, {
  upgrade(database, _, __, tx) {
    for (const name of stores) {
      if (database.objectStoreNames.contains(name)) continue
      const keyPath = name === 'categories' ? ['kind', 'name'] : name === 'limits' ? ['month', 'category']
        : name === 'budgets' ? 'month' : name === 'sync' ? undefined : 'id'
      database.createObjectStore(name, { keyPath })
    }
    const entries = tx.objectStore('entries')
    entries.createIndex('linkedId', 'linkedId')
    entries.createIndex('sourceId', 'sourceId', { unique: true })
  },
  blocked() { window.dispatchEvent(new Event('ledger-blocked')) },
  blocking() {
    void db.then(database => database.close())
    window.dispatchEvent(new Event('ledger-obsolete'))
  },
})

async function postDueBills(today: string) {
  // 同一事务中生成记录并推进日期，多个窗口同时打开也只会记一次。
  const tx = (await db).transaction(['entries', 'recurring'], 'readwrite')
  const rules = tx.objectStore('recurring')
  const entries = tx.objectStore('entries')
  for (const rule of await rules.getAll()) {
    if (rule.next > today) continue
    while (rule.next <= today) {
      const id = rule.id + '@' + rule.next
      if (!await entries.getKey(id)) await entries.add(newEntry(rule, rule.next, id))
      rule.next = nextOccurrence(rule)
    }
    await rules.put(rule)
  }
  await tx.done
}

async function snapshot(tx: IDBPTransaction<BookDB, typeof stores, 'readonly' | 'readwrite'>): Promise<Ledger> {
  const [entries, customCategories, budgets, limits, favorites, recurring, accounts, transfers, goals] = await Promise.all([
    tx.objectStore('entries').getAll(), tx.objectStore('categories').getAll(), tx.objectStore('budgets').getAll(),
    tx.objectStore('limits').getAll(), tx.objectStore('favorites').getAll(), tx.objectStore('recurring').getAll(),
    tx.objectStore('accounts').getAll(), tx.objectStore('transfers').getAll(), tx.objectStore('goals').getAll(),
  ])
  return { entries, customCategories, budgets: [...budgets, ...limits], favorites, recurring, accounts, transfers, goals }
}

export async function readLedger(): Promise<Ledger> {
  await postDueBills(localDate())
  return snapshot((await db).transaction(stores))
}

export async function saveBudget(month: string, cents: number | null, category?: string) {
  const database = await db
  if (!category) {
    if (cents === null) await database.delete('budgets', month)
    else await database.put('budgets', { month, cents })
    return
  }
  const tx = database.transaction(['limits', 'categories'], 'readwrite')
  if (cents === null) await tx.objectStore('limits').delete([month, category])
  else {
    if (!presets.expense.includes(category) && !await tx.objectStore('categories').getKey(['expense', category])) {
      throw new Error('分类已变更，请刷新账本。')
    }
    await tx.objectStore('limits').put({ month, cents, category })
  }
  await tx.done
}

export async function saveGoal(goal: Goal | null, previous?: Goal) {
  const tx = (await db).transaction('goals', 'readwrite')
  const id = goal?.id ?? previous!.id
  if (JSON.stringify(await tx.store.get(id)) !== JSON.stringify(previous)) {
    throw new Error('目标已在其他窗口更新，请重新打开后再操作。')
  }
  await Promise.all([goal ? tx.store.put(goal) : tx.store.delete(id), tx.done])
}

export async function saveBill(item: Entry | Bill | Recurring) {
  const store = 'date' in item ? 'entries' : 'next' in item ? 'recurring' : 'favorites'
  const tx = (await db).transaction(['entries', 'categories', 'accounts', 'recurring', 'favorites'], 'readwrite')
  if (item.accountId && !await tx.objectStore('accounts').getKey(item.accountId)) throw new Error('账户不存在，请重新选择。')
  if ('date' in item) {
    const entries = tx.objectStore('entries')
    const original = item.linkedId ? await entries.get(item.linkedId) : undefined
    const receipts = await entries.index('linkedId').getAll(item.linkedId ?? item.id)
    validateRelations([...(original ? [original] : []), ...receipts.filter(e => e.id !== item.id), item])
  }
  const categories = tx.objectStore('categories')
  if (!presets[item.kind].includes(item.category) && !await categories.getKey([item.kind, item.category])) {
    await categories.add({ kind: item.kind, name: item.category })
  }
  await Promise.all([tx.objectStore(store).put(item), tx.done])
}

export async function importEntries(items: Entry[]) {
  if (!items.length) return
  const tx = (await db).transaction(['entries', 'categories', 'accounts'], 'readwrite')
  const accounts = new Set(await tx.objectStore('accounts').getAllKeys())
  const categories = tx.objectStore('categories')
  const names = new Set((await categories.getAll()).map(c => c.kind + '/' + c.name))
  const additions: Category[] = []
  for (const item of items) {
    if (item.accountId && !accounts.has(item.accountId)) throw new Error('导入账户不存在。')
    const key = item.kind + '/' + item.category
    if (!presets[item.kind].includes(item.category) && !names.has(key)) {
      additions.push({ kind: item.kind, name: item.category })
      names.add(key)
    }
  }
  await Promise.all([...additions.map(item => categories.add(item)),
    ...items.map(item => tx.objectStore('entries').add(item)), tx.done])
}

export async function removeBill(store: 'entries' | 'favorites' | 'recurring', id: string) {
  const tx = (await db).transaction(store, 'readwrite')
  if (store === 'entries' && await tx.objectStore('entries').index('linkedId').getKey(id)) {
    throw new Error('请先删除这笔支出关联的退款或收款记录。')
  }
  await Promise.all([tx.objectStore(store).delete(id), tx.done])
}

export async function lastSync() {
  return (await db).get('sync', 'last')
}

// 批量修改前在同一事务中核对快照，防止跨窗口或同步等待期间覆盖新记录。
export async function replaceLedger(input: Ledger, expected?: Ledger, sync?: SyncState | null) {
  const ledger = parseBackup(backupJSON(input))
  const tx = (await db).transaction(stores, 'readwrite')
  if (expected && backupJSON(await snapshot(tx)) !== backupJSON(expected)) {
    throw new Error('本机账本已变化，请刷新后重试。')
  }
  const writes: Promise<unknown>[] = stores.filter(key => key !== 'sync').map(name => tx.objectStore(name).clear())
  if (sync === null) writes.push(tx.objectStore('sync').clear())
  if (sync) writes.push(tx.objectStore('sync').put(sync, 'last'))
  await Promise.all([
    ...writes,
    ...ledger.entries.map(entry => tx.objectStore('entries').add(entry)),
    ...ledger.customCategories.map(category => tx.objectStore('categories').add(category)),
    ...ledger.budgets.map(item => tx.objectStore(item.category ? 'limits' : 'budgets').add(item)),
    ...ledger.favorites.map(item => tx.objectStore('favorites').add(item)),
    ...ledger.recurring.map(item => tx.objectStore('recurring').add(item)),
    ...ledger.accounts.map(item => tx.objectStore('accounts').add(item)),
    ...ledger.transfers.map(item => tx.objectStore('transfers').add(item)),
    ...ledger.goals.map(item => tx.objectStore('goals').add(item)),
    tx.done,
  ])
}

export async function saveCategoryOrder(categories: Category[], previous: Category[]) {
  const tx = (await db).transaction('categories', 'readwrite')
  if (JSON.stringify(await tx.store.getAll()) !== JSON.stringify(previous)) {
    throw new Error('分类已在其他窗口更新，请刷新后重试。')
  }
  await Promise.all([...categories.map(item => tx.store.put(item)), tx.done])
}

export async function saveAccount(account: Account) {
  const tx = (await db).transaction('accounts', 'readwrite')
  if ((await tx.store.getAll()).some(other => other.id !== account.id && other.name === account.name)) {
    throw new Error('该账户名已存在。')
  }
  await Promise.all([tx.store.put(account), tx.done])
}

export async function removeAccount(id: string) {
  const tx = (await db).transaction(['accounts', 'entries', 'favorites', 'recurring', 'transfers'], 'readwrite')
  const transfers = await tx.objectStore('transfers').getAll()
  const bills = await Promise.all((['entries', 'recurring', 'favorites'] as const).map(key => tx.objectStore(key).getAll()))
  if (transfers.some(item => item.from === id || item.to === id) || bills.some(items => items.some(item => item.accountId === id))) {
    throw new Error('该账户仍有关联的账单或转账，请先调整这些记录。')
  }
  await Promise.all([tx.objectStore('accounts').delete(id), tx.done])
}

export async function saveTransfer(item: Transfer) {
  const tx = (await db).transaction(['accounts', 'transfers'], 'readwrite')
  const accounts = await tx.objectStore('accounts').getAllKeys()
  if (item.from === item.to || !accounts.includes(item.from) || !accounts.includes(item.to)) {
    throw new Error('请选择两个不同的有效账户。')
  }
  await Promise.all([tx.objectStore('transfers').put(item), tx.done])
}

export async function removeTransfer(id: string) {
  await (await db).delete('transfers', id)
}
