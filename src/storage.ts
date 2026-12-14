import { openDB, type DBSchema } from 'idb'
import { localDate, newEntry, nextOccurrence, presets, type Bill, type Budget, type Category, type Entry, type Ledger, type Recurring } from './ledger'

interface BookDB extends DBSchema {
  entries: { key: string; value: Entry }
  categories: { key: [string, string]; value: Category }
  budgets: { key: string; value: Budget }
  favorites: { key: string; value: Bill }
  recurring: { key: string; value: Recurring }
}

const stores = ['entries', 'categories', 'budgets', 'favorites', 'recurring'] as const
const db = openDB<BookDB>('ohokane', 3, {
  upgrade(database) {
    for (const name of stores) {
      if (database.objectStoreNames.contains(name)) continue
      const keyPath = name === 'categories' ? ['kind', 'name'] : name === 'budgets' ? 'month' : 'id'
      database.createObjectStore(name, { keyPath })
    }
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

export async function readLedger(): Promise<Ledger> {
  await postDueBills(localDate())
  const tx = (await db).transaction(stores)
  const [entries, customCategories, budgets, favorites, recurring] = await Promise.all([
    tx.objectStore('entries').getAll(),
    tx.objectStore('categories').getAll(),
    tx.objectStore('budgets').getAll(),
    tx.objectStore('favorites').getAll(),
    tx.objectStore('recurring').getAll(),
  ])
  return { entries, customCategories, budgets, favorites, recurring }
}

export async function saveBudget(month: string, cents: number | null) {
  const database = await db
  if (cents === null) await database.delete('budgets', month)
  else await database.put('budgets', { month, cents })
}

export async function saveBill(item: Entry | Bill | Recurring) {
  const store = 'date' in item ? 'entries' : 'next' in item ? 'recurring' : 'favorites'
  const tx = (await db).transaction([store, 'categories'], 'readwrite')
  const writes: Promise<unknown>[] = [tx.objectStore(store).put(item), tx.done]
  if (!presets[item.kind].includes(item.category)) {
    writes.push(tx.objectStore('categories').put({ kind: item.kind, name: item.category }))
  }
  await Promise.all(writes)
}

export async function removeBill(store: 'entries' | 'favorites' | 'recurring', id: string) {
  await (await db).delete(store, id)
}

export async function replaceLedger(ledger: Ledger) {
  const tx = (await db).transaction(stores, 'readwrite')
  // 清空和写入必须在同一个事务中，任一记录写入失败时一起回滚。
  await Promise.all([
    ...stores.map(name => tx.objectStore(name).clear()),
    ...ledger.entries.map(entry => tx.objectStore('entries').add(entry)),
    ...ledger.customCategories.map(category => tx.objectStore('categories').add(category)),
    ...ledger.budgets.map(item => tx.objectStore('budgets').add(item)),
    ...ledger.favorites.map(item => tx.objectStore('favorites').add(item)),
    ...ledger.recurring.map(item => tx.objectStore('recurring').add(item)),
    tx.done,
  ])
}
