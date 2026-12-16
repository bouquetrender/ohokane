const encoder = new TextEncoder()

function base64(bytes: Uint8Array) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return btoa(binary)
}

function bytes(value: string) {
  const binary = atob(value)
  const result = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) result[i] = binary.charCodeAt(i)
  return result
}

function checkPassword(password: string) {
  if (!globalThis.crypto?.subtle) throw new Error('当前浏览器无法使用加密功能，请通过 HTTPS 打开。')
  if (!password.trim()) throw new Error('请输入密码。')
}

// 加密格式 v1 的参数固定，不接受备份文件指定的计算量或算法。
async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
    key, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
}

function encryptedFile(input: string) {
  try {
    const file = JSON.parse(input)
    return file?.app === 'ohokane' && file.encrypted === true ? file : null
  } catch {
    return null
  }
}

export function isEncryptedBackup(input: string) {
  return encryptedFile(input) !== null
}

export async function encryptBackup(json: string, password: string) {
  checkPassword(password)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(password, salt)
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(json))
  return JSON.stringify({
    app: 'ohokane', encrypted: true, version: 1,
    salt: base64(salt), iv: base64(iv), data: base64(new Uint8Array(data)),
  })
}

export async function decryptBackup(encrypted: string, password: string) {
  checkPassword(password)
  const file = encryptedFile(encrypted)
  if (!file) throw new Error('请选择 ohokane 的加密备份。')
  if (file.version !== 1) throw new Error('不支持此加密备份版本。')
  try {
    const salt = bytes(file.salt)
    const iv = bytes(file.iv)
    const data = bytes(file.data)
    if (salt.length !== 16 || iv.length !== 12 || data.length < 16) throw new Error()
    const key = await deriveKey(password, salt)
    const json = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data)
    return new TextDecoder().decode(json)
  } catch {
    throw new Error('密码错误或备份已损坏。')
  }
}
