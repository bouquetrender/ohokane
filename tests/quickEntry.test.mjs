import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseQuickEntry, parseTags, personalSuggestions } from '../src/quickEntry.ts'
import { listSettlements, splitClaim } from '../src/settlement.ts'
import { reportEntries, validateRelations } from '../src/ledger.ts'

const parse = text => parseQuickEntry(text, '2026-03-01', '2026-01-01', [{ kind: 'expense', name: '猫咪' }])

test('一句话按选择日期预填，昨天跨年，支持角分和收入', () => {
  assert.deepEqual(parse('昨天打车 35'), { category: '交通', kind: 'expense', date: '2025-12-31', cents: 3500, note: '打车' })
  assert.deepEqual(parse('午饭 23.5'), { category: '餐饮', kind: 'expense', date: '2026-03-01', cents: 2350, note: '午饭' })
  assert.deepEqual(parse('工资到账 15000'), { category: '工资', kind: 'income', date: '2026-03-01', cents: 1500000, note: '工资到账' })
  assert.deepEqual(parse('2024年2月29日 猫咪 ￥１，０００．０１元'), {
    category: '猫咪', kind: 'expense', date: '2024-02-29', cents: 100001, note: '猫咪',
  })
})

test('一句话拒绝无效日期、无效金额及多金额输入', () => {
  for (const value of ['', '昨天加油', '打车 0 元', '吃饭 18.999', '2月30日 35', '午饭 23 交通 12', '打车 .5']) {
    assert.equal(parse(value), undefined, value)
  }
})

test('按分类、频次、最近使用推荐，去重且忽略关联收款', () => {
  const note = (text, createdAt, extra = {}) => ({ note: text, createdAt, category: '咖啡', kind: 'expense', ...extra })
  const entries = [note('瑞幸', 1), note('瑞幸', 2), note('星巴克', 3), note('Manner', 4), note('公司', 5, { kind: 'income' }),
    note('同事', 6, { linkedId: 'abc' }), note('水', 7, { category: '餐饮' })]
  assert.deepEqual(personalSuggestions(entries, 'expense', '咖啡'), ['瑞幸', 'Manner', '星巴克'])
  assert.deepEqual(personalSuggestions(entries, 'expense', '餐饮'), ['水', '早餐', '午餐', '晚餐', '夜宵'])
  assert.deepEqual(parseTags('#日本旅行 家庭，#出游 家庭'), ['日本旅行', '家庭', '出游'])
})

test('AA 分摊到分，合计保持一致', () => {
  assert.equal(splitClaim(10000, 3), 6666)
  assert.equal(splitClaim(10001, 3), 6667)
  assert.equal(splitClaim(12000, 2), 6000)
  for (const value of [0, 1, 1.5, 101]) assert.equal(splitClaim(100, value), 0)
})

test('部分收款与退款合并显示，只有实际到账抵扣支出，应收额预留', () => {
  const source = { id: 'bill', date: '2026-02-02', kind: 'expense', cents: 10000, claim: { type: 'share', cents: 6000 } }
  const common = { linkedId: source.id, date: '2026-03-01', kind: 'income' }
  const first = { ...common, id: 'share1', recovery: 'share', cents: 2000 }
  const second = { ...common, id: 'share2', recovery: 'share', cents: 1500 }
  const refund = { ...common, id: 'refund', recovery: 'refund', cents: 500 }
  const entries = [source, first, second, refund]
  validateRelations(entries)
  const [summary] = listSettlements(entries)
  assert.equal(summary.pending, 2500)
  assert.equal(summary.refundable, 3500)
  assert.equal(summary.received, 3500)
  assert.equal(summary.refunded, 500)
  assert.deepEqual(reportEntries(entries), [{ ...source, cents: 6000 }])
  assert.throws(() => validateRelations([...entries, { ...refund, id: 'bad1', cents: 3501 }]))
  assert.throws(() => validateRelations([...entries, { ...first, id: 'bad2', cents: 2501 }]))
})
