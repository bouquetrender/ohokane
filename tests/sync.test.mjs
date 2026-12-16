import test from 'node:test'
import assert from 'node:assert/strict'
import { backupJSON, parseBackup } from '../src/ledger.ts'
import { mergeLedgers, syncURL } from '../src/sync.ts'

const expense = (id, cents = 200) => ({ id, kind: 'expense', note: '', category: '餐饮', date: '2026-12-10', cents, createdAt: 1 })
const book = (...entries) => parseBackup(backupJSON({
  entries, customCategories: [], accounts: [], transfers: [], budgets: [], recurring: [], goals: [], favorites: [],
}))

test('首次同步保留两边新增的账单，同一期周期账单不同的自动入账时间不产生冲突', () => {
  const rule = expense('r@2026-12-10')
  const result = mergeLedgers(book(rule, expense('a')), book({ ...rule, createdAt: 2 }, expense('b')))
  assert.equal(result.conflicts.length, 0)
  assert.deepEqual(result.merged.entries.map(item => item.id).sort(), ['a', 'b', rule.id])
  assert.deepEqual(result.changes, { upload: 1, download: 1, deleteLocal: 0, deleteRemote: 0 })
})

test('按上次同步结果区分新增、修改和删除，单侧编辑不冲突', () => {
  const base = book(expense('a'), expense('b'), expense('c'))
  const { merged, changes, conflicts } = mergeLedgers(book(expense('a'), expense('c', 250)), book(expense('b'), expense('c')), base)
  assert.deepEqual(changes, { upload: 1, download: 0, deleteLocal: 1, deleteRemote: 1 })
  assert.deepEqual(merged.entries, book(expense('c', 250)).entries)
  assert.equal(conflicts.length, 0)
  assert.equal(mergeLedgers(base, undefined, base).changes.deleteLocal, 0)
})

test('同一笔账单两端分别修改或删除，需要选择保留的版本', () => {
  const base = book(expense('a'), expense('b'))
  const local = book(expense('a', 250))
  const remote = book(expense('a', 300), expense('b', 400))
  const plan = mergeLedgers(local, remote, base)
  assert.equal(plan.conflicts.length, 2)
  const result = mergeLedgers(local, remote, base, { 'entries/a': 'local', 'entries/b': 'remote' })
  assert.deepEqual(result.merged.entries.map(item => item.cents), [250, 400])
})

test('同步地址只接受独立的 HTTPS 文件，不将口令放入 URL', () => {
  assert.equal(syncURL(' https://EXAMPLE.test/abc.json '), 'https://example.test/abc.json')
  for (const url of ['http://example.test/file', 'https://test:abc@example.test/file',
    'https://example.test/a/', 'https://example.test/a?abc', 'invalid']) assert.throws(() => syncURL(url))
})
