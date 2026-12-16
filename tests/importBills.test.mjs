import test from 'node:test'
import assert from 'node:assert/strict'
import { readBillFile } from '../src/importBills.ts'

const wechat = '\uFEFF微信支付账单明细\r\n仅用于测试,,,,\r\n交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注\r\n'
const input = (source, ledger = []) => readBillFile(new File([source], '模拟.csv'), ledger)

test('微信 CSV 可处理带 BOM、换行、双引号和千分位的记录，精确保留支付单号', async () => {
  const csv = wechat + '2026/1/2 9:07:23,商户消费,"测试,商户","打车\n""快车""",支出,"￥1,234.50",零钱,支付成功,12345678901234567890123\t,1000,/\r\n' +
    '2026-01-02,微信红包,测试人,/,收入,¥20,零钱,已存入零钱,22,,/'
  const result = await input(csv)
  assert.equal(result.platform, '微信支付')
  assert.equal(result.items.length, 2)
  const [car, red] = result.items
  assert.equal(car.entry.date, '2026-01-02')
  assert.equal(car.entry.note, '测试,商户 · 打车\n"快车"')
  assert.equal(car.entry.category, '交通')
  assert.equal(car.entry.cents, 123450)
  assert.equal(car.entry.sourceId, 'wechat:12345678901234567890123')
  assert.equal(red.entry.kind, 'income')
  assert.equal(red.entry.category, '红包')
  assert.equal(red.selected, true)
})

test('支付宝 GBK CSV 能识别金额、分类和交易订单号', async () => {
  // 合成的 GBK 交易行，食堂购买豆浆 4.50 元。
  const gbk = Buffer.from('1qe4trGmw/fPuA0KvbvS18qxvOQsvbvS17fWwOAsvbvS17bUt70sttS3vdXLusUsyczGt8u1w/csytUv1qcsvfC27izK1S+4tr/ut73KvSy9u9LX17TMrCy9u9LXtqm1pbrFLMnMvNK2qbWlusUssbjXoiwNCjIwMjYtMTItMTMgMDc6NDU6MDMsss3S+8PAyrMsyrPMwywstrm9rCzWp7P2LDQuNTAs0+C27iy9u9LXs8m5piwyMDI2MTIxMzAwNywszt4s', 'base64')
  const result = await input(gbk)
  assert.equal(result.platform, '支付宝')
  const { entry } = result.items[0]
  assert.equal(entry.category, '餐饮')
  assert.equal(entry.cents, 450)
  assert.equal(entry.sourceId, 'alipay:20261213007')
  assert.ok(entry.note.includes('豆浆'))
})

test('跳过重复、非收支、关闭与无效行，疑似手工重复和退款需人工确认', async () => {
  const row = '2026-01-01 15:01:02,商户消费,测试店,咖啡,支出,19.90,零钱,支付成功,1,,/\r\n'
  const csv = wechat + row.repeat(2) + row.replace(',1,', ',2,') +
    row.replace('支出', '不计收支') + row.replace('支付成功', '交易关闭') +
    row.replace('2026-01-01', '2026-02-29') + row.replace('19.90', '1.009') +
    '2026-01-03,退款,测试店,咖啡,收入,19.90,零钱,退款成功,3,,/\r\n' +
    '2026-01-03,商户消费,测试店,咖啡,支出,19.90,零钱,支付成功,,,/'
  const first = await input(csv, [{ date: '2026-01-01', cents: 1990, kind: 'expense' }])
  assert.equal(first.duplicates, 1)
  assert.equal(first.skipped, 4)
  assert.deepEqual(first.items.map(row => row.selected), [false, false, false, true])
  const second = await input(csv, first.items.map(row => row.entry))
  assert.equal(second.duplicates, 5)
  assert.equal(second.items.length, 0)
})

test('只接受可识别的原始交易明细', async () => {
  await assert.rejects(input('日期,金额,交易对象'), /表头/)
  await assert.rejects(input(wechat + '"未闭合'), /CSV/)
  await assert.rejects(readBillFile(new File(['sample'], '模拟.zip'), []), /解压/)
  await assert.rejects(readBillFile(new File(['sample'], '模拟.xlsx'), []), /XLSX/)
})

test('同一订单的原始消费和多次部分退款独立核对，文件内和跨文件重复均跳过', async () => {
  const first = '2026-12-01 09:00:00,购物,店员,衣服,支出,99.00,零钱,已部分退款,123,,/\r\n'
  const refund = '2026-12-02 09:15:00,购物,店员,衣服,收入,15.00,零钱,退款成功,123,,/\r\n'
  const file = wechat + first + refund + refund.replace('09:15', '09:20') + refund
  const result = await input(file)
  assert.equal(result.duplicates, 1)
  assert.deepEqual(result.items.map(row => row.entry.category), ['购物', '退款', '退款'])
  assert.ok(result.items.every(row => !row.selected && row.review.includes('退款')))
  assert.equal((await input(file, result.items.map(row => row.entry))).duplicates, 4)
  const alipay = file.replace('交易单号', '交易订单号').replace('已部分退款', '已退回')
  const separate = await input(alipay, result.items.map(row => row.entry))
  assert.equal(separate.platform, '支付宝')
  assert.equal(separate.items.length, 3)
  assert.ok(separate.items.every(row => !row.selected && row.review.includes('退款')))
})
