import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const paths = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter(file => file.isFile() && file.name !== 'sw.js')
  .map(file => file.parentPath.slice(4) + '/' + file.name)
  .sort()
const source = readFileSync('scripts/sw.js', 'utf8')
const hash = createHash('sha256').update(source)
for (const path of paths) hash.update(path).update(readFileSync('dist' + path))

const worker = source.replace('__CACHE__', 'ohokane-' + hash.digest('hex').slice(0, 16))
  .replace('__ASSETS__', JSON.stringify(paths.map(path => path === '/index.html' ? '/' : path)))
writeFileSync('dist/sw.js', worker)
