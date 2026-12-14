import { parseCents } from './ledger'

export const keys = ['1', '2', '3', '+', '4', '5', '6', '−', '7', '8', '9', '×', '.', '0', 'Backspace', '÷']
const numeric = /^\d{1,9}(\.\d{0,2})?$/
const operator = /[+−×÷]/

export function appendKey(value: string, key: string) {
  if (key === 'Backspace') return value.slice(0, -1)
  if (operator.test(key)) return value.replace(/[+−×÷]$/, '') + (value ? key : '')
  const last = value.split(operator).at(-1)!
  const next = ((key === '.' && !last ? '0' : last) + key).replace(/^0(?=\d)/, '')
  if (!numeric.test(next) || value.length >= 64) return value
  return value.slice(0, value.length - last.length) + next
}

// 运算过程保留精确分数，乘除优先，最终结果才四舍五入到分。
export function calculate(value: string) {
  if (!operator.test(value)) return parseCents(value)
  const parts = value.split(/([+−×÷])/)
  let total = 0n
  let scale = 1n
  let numerator = BigInt(parseCents(parts[0]))
  let denominator = 1n
  for (let i = 1; i < parts.length; i += 2) {
    if (!numeric.test(parts[i + 1])) return 0
    const amount = BigInt(parseCents(parts[i + 1]))
    const op = parts[i]
    if (op === '×') {
      numerator *= amount
      denominator *= 100n
    } else if (op === '÷') {
      if (!amount) return 0
      numerator *= 100n
      denominator *= amount
    } else {
      total = total * denominator + numerator * scale
      scale *= denominator
      numerator = op === '+' ? amount : -amount
      denominator = 1n
    }
  }
  total = total * denominator + numerator * scale
  scale *= denominator
  const cents = Number((total + scale / 2n) / scale)
  return cents > 0 && cents < 1e11 ? cents : 0
}
