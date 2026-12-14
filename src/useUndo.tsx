import { useEffect, useState } from 'react'
import { saveBill } from './storage'
import type { Entry } from './ledger'

export function useUndo(reload: () => Promise<void>) {
  const [deleted, setDeleted] = useState<Entry>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!deleted) return
    setFailed(false)
    const timer = window.setTimeout(() => setDeleted(undefined), 6000)
    return () => window.clearTimeout(timer)
  }, [deleted])

  async function restore() {
    if (!deleted) return
    try {
      await saveBill(deleted)
      await reload()
      setDeleted(undefined)
    } catch {
      setFailed(true)
    }
  }

  const notice = deleted && <div className="undo" role="status">
    <span>{failed ? '恢复失败，请重试' : '已删除一笔记录'}</span>
    <button onClick={restore}>{failed ? '重试' : '撤销'}</button>
  </div>
  return { setDeleted, notice }
}
