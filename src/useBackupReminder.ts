import { useState } from 'react'
import { localDate, type Ledger } from './ledger'

function storedDate(key: string) {
  try { return localStorage.getItem(key) ?? '' } catch { return '' }
}

function storeDate(key: string, date: string) {
  try { localStorage.setItem(key, date) } catch { /* 仅本次生效 */ }
}

export function useBackupReminder(ledger: Ledger | undefined, today: string) {
  const [confirmed, setConfirmed] = useState(() => storedDate('ohokane.backup'))
  const [started] = useState(() => {
    const first = storedDate('ohokane.started')
    if (!first) storeDate('ohokane.started', today)
    return first || today
  })
  const hasData = ledger && Object.values(ledger).some(items => items.length > 0)
  const firstEntry = ledger?.entries.reduce((time, item) => Math.min(time, item.createdAt), Date.now())
  const first = firstEntry && firstEntry < Date.parse(started + 'T00:00:00') ? localDate(new Date(firstEntry)) : started
  const due = !!hasData && Date.parse(today) - Date.parse(confirmed || first) >= 30 * 86400000

  function confirmSaved() {
    const date = localDate()
    storeDate('ohokane.backup', date)
    setConfirmed(date)
  }
  return { due, confirmed, confirmSaved }
}
