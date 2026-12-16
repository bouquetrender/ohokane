import test from 'node:test'
import assert from 'node:assert/strict'
import { decryptBackup, encryptBackup, isEncryptedBackup } from '../src/backupCrypto.ts'

test('大备份和中文、表情可往返，同一密码每次生成不同密文', async () => {
  const json = JSON.stringify({ app: 'ohokane', version: 4, note: '早餐 🥐'.repeat(30000) })
  const password = ' 密码保留空格  '
  const first = await encryptBackup(json, password)
  const second = await encryptBackup(json, password)
  assert.equal(isEncryptedBackup(json), false)
  assert.equal(isEncryptedBackup(first), true)
  assert.ok(!first.includes('早餐') && !first.includes(password))
  for (const key of ['salt', 'iv', 'data']) assert.notEqual(JSON.parse(first)[key], JSON.parse(second)[key])
  assert.equal(await decryptBackup(first, password), json)
})

test('空密码、错误密码、篡改和未知格式均拒绝处理', async () => {
  const json = '{"app":"ohokane"}'
  const password = 'test-password'
  await assert.rejects(encryptBackup(json, '  '), /密码/)
  assert.equal(isEncryptedBackup('{oops'), false)
  await assert.rejects(decryptBackup(json, password), /加密备份/)
  const encrypted = await encryptBackup(json, password)
  const envelope = JSON.parse(encrypted)
  await assert.rejects(decryptBackup(encrypted, 'wrong'), /密码错误/)
  await assert.rejects(decryptBackup(JSON.stringify({ ...envelope, version: 5 }), password), /版本/)
  const data = Buffer.from(envelope.data, 'base64')
  data[0] ^= 1
  envelope.data = data.toString('base64')
  await assert.rejects(decryptBackup(JSON.stringify(envelope), password), /损坏/)
})
