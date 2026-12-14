import { openDB, type DBSchema } from 'idb'
import { presets, type Backup, type Budget, type Category, type Entry, type Ledger } from './ledger'

interface BookDB extends DBSchema {
  entries: { key: string; value: Entry }
  categories: { key: [string, string]; value: Category }
  budgets: { key: string; value: Budget }
}

const db = openDB<BookDB>('ohokane', 2, {
  upgrade(database, oldVersion) {
    if (oldVersion < 1) {
      database.createObjectStore('entries', { keyPath: 'id' })
      database.createObjectStore('categories', { keyPath: ['kind', 'name'] })
    }
    if (oldVersion < 2) database.createObjectStore('budgets', { keyPath: 'month' })
  },
})

export async function readLedger(): Promise<Ledger> {
  const transaction = (await db).transaction(['entries', 'categories', 'budgets'])
  const [entries, customCategories, budgets] = await Promise.all([
    transaction.objectStore('entries').getAll(),
    transaction.objectStore('categories').getAll(),
    transaction.objectStore('budgets').getAll(),
  ])
  return { entries, customCategories, budgets }
}

export async function saveBudget(month: string, cents: number | null) {
  const database = await db
  if (cents === null) await database.delete('budgets', month)
  else await database.put('budgets', { month, cents })
}

export async function saveEntry(entry: Entry) {
  const tx = (await db).transaction(['entries', 'categories'], 'readwrite')
  const writes: Promise<unknown>[] = [tx.objectStore('entries').put(entry), tx.done]
  if (!presets[entry.kind].includes(entry.category)) {
    writes.push(tx.objectStore('categories').put({ kind: entry.kind, name: entry.category }))
  }
  await Promise.all(writes)
}

export async function removeEntry(id: string) {
  await (await db).delete('entries', id)
}

export async function replaceLedger(ledger: Backup) {
  const tx = (await db).transaction(['entries', 'categories', 'budgets'], 'readwrite')
  const entries = tx.objectStore('entries')
  const categories = tx.objectStore('categories')
  const budgets = tx.objectStore('budgets')
  // 清空和写入必须在同一个事务中，任一记录写入失败时一起回滚。
  await Promise.all([
    entries.clear(), categories.clear(),
    ...ledger.entries.map(entry => entries.add(entry)),
    ...ledger.customCategories.map(category => categories.add(category)),
    // 旧版备份不包含预算，恢复时保留设备上已有的预算。
    ...(ledger.budgets ? [budgets.clear(), ...ledger.budgets.map(item => budgets.add(item))] : []),
    tx.done,
  ])
}
