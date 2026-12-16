import test from 'node:test'
import assert from 'node:assert/strict'
import {
  accountBalances, backupJSON, customNames, exportCSV, newEntry, orderedCategories, parseBackup,
  reportEntries, searchEntries, summarize, validateRelations,
} from '../src/ledger.ts'
import { renameCategory, reorderCategories } from '../src/categoryActions.ts'

const empty = {
  entries: [], customCategories: [], budgets: [], recurring: [], favorites: [], accounts: [], goals: [], transfers: [],
}
const accounts = [{ id: 'a', name: '现金', initial: 12000 }, { id: 'b', name: '银行卡', initial: -1000 }]
const purchase = { id: 'a1', kind: 'expense', cents: 10000, category: '餐饮', accountId: 'a', date: '2026-11-30',
  createdAt: 10, tags: ['旅行'], note: '午饭', claim: { type: 'share', cents: 5000 } }
const paid = { id: 'a2', kind: 'income', cents: 3000, category: '其他', accountId: 'b', date: '2026-12-01',
  linkedId: 'a1', recovery: 'share', createdAt: 11, note: '已收' }
const refund = { ...paid, id: 'a3', recovery: 'refund', category: '退款', cents: 1000 }
const transfer = { id: 't', date: '2026-12-02', from: 'a', to: 'b', cents: 500 }
const entries = [purchase, paid, refund]
const ledger = { ...empty, accounts, entries, transfers: [transfer] }
const roundTrip = value => parseBackup(backupJSON(value))

test('旧版 JSON 升级后保留预算和既有账单，拒绝残缺的新版备份', () => {
  const legacy = { app: 'ohokane', version: 3, currency: 'CNY', entries: [{ ...purchase, accountId: undefined, claim: undefined }],
    customCategories: [], budgets: [{ month: '2026-11', cents: 50000 }], favorites: [], recurring: [] }
  const book = parseBackup(JSON.stringify(legacy))
  assert.deepEqual(book.accounts, [])
  assert.equal(book.entries[0].note, '午饭')
  assert.equal(book.budgets[0].cents, 50000)
  assert.throws(() => parseBackup(JSON.stringify({ ...legacy, version: 4 })), /不完整/)
  assert.throws(() => parseBackup(JSON.stringify({ ...legacy, version: 5 })), /版本/)
})

test('新版备份往返保留标签、账户、转账、来源、目标、总预算及分类预算', () => {
  const full = { ...ledger, entries: [{ ...purchase, sourceId: 'wechat:123' }, paid, refund],
    budgets: [{ month: '2026-11', category: '餐饮', cents: 30000 }, { month: '2026-11', cents: 50000 }],
    goals: [{ id: 'g', name: '旅行基金', target: 100000, saved: 50000, deadline: '2027-05-01' }] }
  assert.deepEqual(JSON.parse(JSON.stringify(roundTrip(full))), full)
  assert.throws(() => roundTrip({ ...full, accounts: [] }), /转账/)
  assert.throws(() => roundTrip({ ...full, goals: [{ ...full.goals[0], saved: 200000 }] }), /存钱目标/)
  assert.throws(() => roundTrip({ ...full, budgets: [...full.budgets, full.budgets[0]] }), /预算/)
  assert.throws(() => roundTrip({ ...full, entries: [...full.entries, { ...full.entries[0], id: 'x' }] }), /导入记录/)
})

test('跨月退款和分笔回款抵扣原消费，收款当日仍能查到明细，账户按到账日结算', () => {
  const november = summarize(entries, '2026-11')
  assert.equal(november.expense, 6000)
  assert.equal(november.totals.get('2026-11-30').expense, 6000)
  assert.equal(november.days.get('2026-11-30')[0].cents, 10000)
  const december = summarize(entries, '2026-12')
  assert.equal(december.income, 0)
  assert.equal(december.days.get('2026-12-01').length, 2)
  assert.deepEqual([...accountBalances(ledger, '2026-11-30').values()], [2000, -1000])
  assert.deepEqual([...accountBalances(ledger, '2026-12-01').values()], [2000, 3000])
  assert.deepEqual([...accountBalances(ledger, '2026-12-02').values()], [1500, 3500])
  assert.equal(reportEntries(entries)[0].cents, 6000)
  assert.equal(reportEntries([{ ...purchase, claim: undefined }, { ...refund, cents: 10000 }]).length, 0)
})

test('拒绝无关联原单、提前到账、超额和应收类型错误', () => {
  validateRelations(entries)
  assert.throws(() => validateRelations([paid]), /关联/)
  assert.throws(() => validateRelations([purchase, { ...paid, date: '2026-11-01' }]), /日期/)
  assert.throws(() => validateRelations([purchase, paid, { ...paid, id: 'a4' }]), /累计收款/)
  assert.throws(() => validateRelations([purchase, { ...refund, cents: 5100 }]), /退款和应收/)
  assert.throws(() => validateRelations([purchase, { ...paid, recovery: 'advance' }]), /关联/)
})

test('按标签、应收类型和金额查询，常用账单复用标签和账户但不复制应收', () => {
  assert.deepEqual(searchEntries(entries, '#旅行'), [purchase])
  assert.deepEqual(searchEntries(entries, 'AA'), [paid, purchase])
  assert.deepEqual(searchEntries(entries, '-100元'), [purchase])
  const copy = newEntry(purchase, '2026-12-01')
  assert.deepEqual(copy.tags, purchase.tags)
  assert.equal(copy.accountId, 'a')
  assert.equal(copy.claim, undefined)
})

test('分类排序、改名、合并联动常用账单、周期账单、分类预算，保留同名收入分类', () => {
  const item = { ...purchase, category: '聚餐' }
  const book = { ...ledger, entries: [item], favorites: [item],
    recurring: [{ ...item, next: '2027-01-30', day: 30, frequency: 'month' }],
    customCategories: [{ kind: 'expense', name: '聚餐' }, { kind: 'expense', name: '宠物' }, { kind: 'income', name: '聚餐' }],
    budgets: [{ month: '2026-11', category: '聚餐', cents: 20000 }, { month: '2026-11', category: '餐饮', cents: 10000 }] }
  const sorted = reorderCategories(book, 'expense', ['宠物', '聚餐'])
  assert.deepEqual(orderedCategories(sorted, 'expense').slice(0, 2), ['宠物', '聚餐'])
  const renamed = renameCategory(sorted, 'expense', '聚餐', '约饭')
  const merged = roundTrip(renameCategory(renamed, 'expense', '约饭', '餐饮'))
  for (const key of ['entries', 'favorites', 'recurring']) assert.equal(merged[key][0].category, '餐饮')
  assert.deepEqual(merged.budgets, [{ month: '2026-11', category: '餐饮', cents: 30000 }])
  assert.deepEqual(customNames(merged, 'income'), ['聚餐'])
  assert.deepEqual(customNames(merged, 'expense'), ['宠物'])
  assert.equal(book.budgets[1].cents, 10000)
})

test('CSV 包含转账、收回款与标签，并转义账户名中的公式', () => {
  const csv = exportCSV({ ...ledger, accounts: [{ ...accounts[0], name: '=1+1' }, accounts[1]] })
  assert.match(csv, /转账,,5\.00,,"'=1\+1","银行卡"/)
  assert.match(csv, /退款到账,"退款",10\.00/)
  assert.match(csv, /"旅行",AA 分摊,50\.00/)
})
