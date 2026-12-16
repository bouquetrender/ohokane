import test from 'node:test'
import assert from 'node:assert/strict'
import { goalProgress, monthlyPlan, progressLabel, spendingHighlights } from '../src/insights.ts'
import { monthComparison } from '../src/expenses.ts'

const bill = (date, cents, category = '餐饮', note = '') => ({ date, cents, kind: 'expense', category, note })
const rule = (id, next, frequency, cents, day = Number(next.slice(8))) =>
  ({ id, next, frequency, cents, day, kind: 'expense', category: '住房', note: '' })

test('每月总预算和分类预算按净支出记账，预留固定开销后才分摊每日可用', () => {
  const ledger = {
    budgets: [
      { month: '2026-12', cents: 200000 },
      { month: '2026-12', category: '住房', cents: 100000 },
      { month: '2026-12', category: '餐饮', cents: 10000 },
      { month: '2027-01', cents: 10 },
    ],
    entries: [
      { ...bill('2026-12-03', 14000), id: 'meal' },
      { ...bill('2027-01-01', 1000), kind: 'income', linkedId: 'meal', recovery: 'refund' },
      { ...bill('2026-12-03', 8000), kind: 'income' },
      bill('2026-12-12', 8000, '住房'),
    ],
    recurring: [
      rule('rent', '2026-12-18', 'month', 91000),
      rule('cleaning', '2026-12-23', 'week', 1500),
      { ...rule('salary', '2026-12-28', 'month', 65000), kind: 'income' },
    ],
  }
  const plan = monthlyPlan(ledger, '2026-12', '2026-12-16')
  assert.equal(plan.daysLeft, 16)
  assert.equal(plan.spent, 21000)
  assert.equal(plan.reserved, 94000)
  assert.equal(plan.available, 85000)
  assert.equal(plan.daily, 5312)
  assert.equal(plan.categories[0].remaining, 92000)
  assert.equal(plan.categories[0].available, -2000)
  assert.equal(plan.categories[1].remaining, -3000)
  assert.deepEqual(plan.pending.map(item => item.date), ['2026-12-18', '2026-12-23', '2026-12-30'])
})

test('未设置总预算时仍可预览固定开销，排除已记入的规则及非本月年费', () => {
  const ledger = {
    budgets: [],
    entries: [{ ...bill('2026-12-23', 600), id: 'fare@2026-12-23' }],
    recurring: [
      rule('fare', '2026-12-16', 'week', 600),
      rule('renewal', '2027-03-31', 'year', 10000),
      rule('club', '2026-11-30', 'year', 10000),
    ],
  }
  const current = monthlyPlan(ledger, '2026-12', '2026-12-16')
  assert.equal(current.limit, undefined)
  assert.deepEqual(current.pending.map(item => item.date), ['2026-12-30'])
  const previous = monthlyPlan(ledger, '2026-11', '2026-12-16')
  assert.equal(previous.daysLeft, 0)
  assert.equal(previous.pending.length, 0)
})

test('月末和闰年规则保留原扣款日，未来月份不跳过首周，超支后每日预算归零', () => {
  const ledger = {
    budgets: [{ month: '2028-02', cents: 500 }],
    entries: [],
    recurring: [
      rule('rent', '2027-01-31', 'month', 300),
      rule('fee', '2027-02-28', 'year', 300, 29),
      rule('fare', '2026-12-16', 'week', 100),
    ],
  }
  const leap = monthlyPlan(ledger, '2028-02', '2026-12-15')
  assert.equal(leap.daily, 0)
  assert.equal(leap.daysLeft, 29)
  assert.deepEqual(leap.pending.map(item => item.date.slice(8)), ['02', '09', '16', '23', '29', '29'])
  const next = monthlyPlan(ledger, '2028-03', '2026-12-15')
  assert.equal(next.pending.at(-1).date, '2028-03-31')
  assert.equal(next.pending.length, 6)
})

test('本月对比只取两个月同期的净支出，包含本月新增或消失的分类', () => {
  const entries = [
    bill('2026-11-16', 1000),
    bill('2026-11-17', 900),
    bill('2026-12-16', 1700),
    bill('2026-12-17', 850),
    bill('2026-11-01', 400, '交通'),
    bill('2026-12-02', 800, '购物'),
    { ...bill('2026-12-02', 40000), kind: 'income' },
  ]
  const change = monthComparison(entries, '2026-12', '2026-12-16')
  assert.equal(change.before, 1400)
  assert.equal(change.difference, 1100)
  assert.deepEqual(change.sources, [['购物', 800], ['餐饮', 700], ['交通', -400]])
  assert.equal(monthComparison(entries, '2026-12', '2026-12-16', '交通').difference, -400)
  assert.equal(monthComparison(entries, '2026-12', '2027-01-01').difference, 1050)
  assert.equal(monthComparison(entries, '2027-01', '2026-12-16'), null)
})

test('消费洞察提取高频项目，零消费天数不包含首笔记录前或未来日期', () => {
  const entries = [
    { ...bill('2026-12-09', 2000), kind: 'income' },
    bill('2026-12-10', 1000, '餐饮', '咖啡'),
    bill('2026-12-12', 1300, '餐饮', '咖啡'),
    bill('2026-12-12', 4900),
    bill('2026-12-16', 9999),
  ]
  const data = spendingHighlights(entries, '2026-12-01', '2026-12-31', '2026-12-15')
  assert.deepEqual(data.frequent, { name: '咖啡', count: 2, cents: 2300 })
  assert.equal(data.zeroDays, 5)
  assert.equal(data.longest, 3)
  assert.deepEqual(data.peak, { date: '2026-12-12', cents: 6200 })
  assert.deepEqual(data.weekend, { days: 2, cents: 6200 })
  assert.deepEqual(data.weekday, { days: 5, cents: 1000 })
  assert.equal(data.cheapest, undefined)
  assert.equal(spendingHighlights([], '2026-12-01', '2026-12-31', '2026-12-15'), null)
})

test('年度回忆跨月连续计数，省钱月排除空白月和未结束的月份', () => {
  const entries = [bill('2028-01-31', 6000), bill('2028-03-01', 2000), bill('2028-04-03', 100)]
  const data = spendingHighlights(entries, '2028-01-01', '2028-12-31', '2028-04-03')
  assert.deepEqual(data.cheapest, ['2028-03', 2000])
  assert.equal(data.longest, 32)
  assert.equal(data.zeroDays, 61)
})

test('存钱计划含本月、向上取整到分，过期目标保留差额', () => {
  const goal = { target: 20000, saved: 10000, deadline: '2027-02-01' }
  assert.deepEqual(goalProgress(goal, '2026-12-30'), { remaining: 10000, months: 3, monthly: 3334 })
  assert.deepEqual(goalProgress(goal, '2027-02-01'), { remaining: 10000, months: 1, monthly: 10000 })
  assert.deepEqual(goalProgress(goal, '2027-02-02'), { remaining: 10000, months: 0, monthly: 0 })
  assert.equal(goalProgress({ ...goal, saved: 20000 }, '2027-01-12').monthly, 0)
  assert.equal(progressLabel(9999, 10000), '>99.9%')
  assert.equal(progressLabel(10000, 10000), '100%')
})
