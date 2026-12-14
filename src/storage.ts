import { openDB, type DBSchema } from 'idb'
import { presets, type Category, type Entry, type Ledger } from './ledger'

interface BookDB extends DBSchema {
  entries: { key: string; value: Entry }
  categories: { key: [string, string]; value: Category }
}

const db = openDB<BookDB>('ohokane', 1, {
  upgrade(database) {
    database.createObjectStore('entries', { keyPath: 'id' })
    database.createObjectStore('categories', { keyPath: ['kind', 'name'] })
  },
})

export async function readLedger(): Promise<Ledger> {
  const transaction = (await db).transaction(['entries', 'categories'])
  const [entries, customCategories] = await Promise.all([
    transaction.objectStore('entries').getAll(),
    transaction.objectStore('categories').getAll(),
  ])
  return { entries, customCategories }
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

export async function replaceLedger(ledger: Ledger) {
  const tx = (await db).transaction(['entries', 'categories'], 'readwrite')
  const entries = tx.objectStore('entries')
  const categories = tx.objectStore('categories')
  // 清空和写入必须在同一个事务中，任一记录写入失败时一起回滚。
  await Promise.all([
    entries.clear(), categories.clear(),
    ...ledger.entries.map(entry => entries.add(entry)),
    ...ledger.customCategories.map(category => categories.add(category)),
    tx.done,
  ])
}
