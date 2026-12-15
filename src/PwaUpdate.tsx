import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'

const labels = {
  idle: '手动检查',
  checking: '检查中…',
  installing: '更新中，完成后刷新',
  latest: '已是最新版本',
  offline: '请联网后重试',
  failed: '更新失败，点击重试',
  unsupported: '当前环境不支持',
}

// 首次打开时页面可能还没有 controller，记录首次就绪的版本。
const pageWorker = navigator.serviceWorker?.ready.then(registration => registration.active)

export function PwaUpdate({ disabled }: { disabled: boolean }) {
  const [status, setStatus] = useState<keyof typeof labels>('idle')
  const running = status === 'checking' || status === 'installing'

  useEffect(() => {
    if (!running) return
    const sw = navigator.serviceWorker
    const request = new AbortController()
    const { signal } = request

    function fail() {
      if (signal.aborted) return
      request.abort()
      setStatus(navigator.onLine ? 'failed' : 'offline')
    }

    async function check() {
      let registration = await sw.getRegistration()
      if (!registration) registration = await sw.register('/sw.js')
      else if (!registration.installing) await registration.update()
      if (signal.aborted) return

      const worker = registration.installing ?? registration.waiting
      if (!worker) {
        const initial = await pageWorker
        if (signal.aborted) return
        if (initial && registration.active !== initial) window.location.reload()
        else setStatus('latest')
        return
      }

      setStatus('installing')
      // 完整缓存后才切换版本，离开设置后不再触发刷新。
      const advance = () => {
        if (worker.state === 'redundant') fail()
        else if (worker.state === 'installed') worker.postMessage('SKIP_WAITING')
        else if (worker.state === 'activated' && sw.controller === worker) {
          request.abort()
          window.location.reload()
        }
      }
      worker.addEventListener('statechange', advance, { signal })
      sw.addEventListener('controllerchange', advance, { signal })
      advance()
    }

    const timeout = window.setTimeout(fail, 30000)
    void check().catch(fail)
    return () => {
      window.clearTimeout(timeout)
      request.abort()
    }
  }, [running])

  function update() {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) setStatus('unsupported')
    else setStatus(navigator.onLine ? 'checking' : 'offline')
  }

  return (
    <button className="action mb-5" disabled={disabled || running} onClick={update} aria-label="更新 PWA">
      <RefreshCw className={running ? 'motion-safe:animate-spin' : undefined}/>更新 PWA
      <span role="status">{labels[status]}</span>
    </button>
  )
}
