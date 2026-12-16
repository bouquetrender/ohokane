import { useEffect, useMemo, useState } from 'react'
import { backupJSON, parseBackup, type Ledger } from './ledger'
import { fetchRemote, mergeLedgers, syncURL, uploadRemote, type Choice, type Connection } from './sync'
import { lastSync, readLedger, replaceLedger, type SyncState } from './storage'

type Preview = { local: Ledger; remote?: Ledger; etag?: string; syncId?: string; connection: Connection }

export function DeviceSync({ reload, busy, setBusy }: {
  reload: () => Promise<void>; busy: boolean; setBusy: (value: boolean) => void
}) {
  const [previous, setPrevious] = useState<SyncState>()
  const [url, setURL] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [secret, setSecret] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [preview, setPreview] = useState<Preview>()
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  useEffect(() => {
    lastSync().then(state => {
      setPrevious(state)
      setURL(value => value || state?.url || '')
    }).catch(() => setError('上次同步信息读取失败，请重新打开。'))
  }, [])

  const plan = useMemo(() => {
    if (!preview) return
    const base = previous?.url === preview.connection.url && previous.syncId === preview.syncId ? previous.ledger : undefined
    const merged = mergeLedgers(preview.local, preview.remote, base, choices)
    let issue = ''
    if (merged.conflicts.every(item => choices[item.id])) {
      try { parseBackup(backupJSON(merged.merged)) } catch (reason) {
        issue = reason instanceof Error ? reason.message : '两端账本无法合并。'
      }
    }
    return { ...merged, issue }
  }, [preview, previous, choices])

  async function inspect() {
    if (busy) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const connection = { url: syncURL(url), username: username.trim(), password, secret }
      const cloud = await fetchRemote(connection)
      setPrevious(await lastSync())
      setChoices({})
      setPreview({ connection, local: await readLedger(), ...cloud })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '预览失败，请重试。')
    } finally {
      setBusy(false)
    }
  }

  async function sync() {
    if (!preview || !plan || busy) return
    setBusy(true)
    setError('')
    let uploaded = false
    try {
      const ledger = parseBackup(backupJSON(plan.merged))
      if (backupJSON(await readLedger()) !== backupJSON(preview.local)) throw new Error('本机账本已变化，请重新预览同步。')
      const syncId = preview.syncId ?? crypto.randomUUID()
      if (!preview.syncId || plan.changes.upload || plan.changes.deleteRemote) {
        await uploadRemote(preview.connection, ledger, syncId, preview.etag)
        uploaded = true
      }
      const state = { url: preview.connection.url, ledger, syncId, time: Date.now() }
      await replaceLedger(ledger, preview.local, state)
      setPrevious(state)
      setSecret('')
      setPassword('')
      setStatus('同步完成，当前共有 ' + ledger.entries.length + ' 笔记录。')
      await reload()
    } catch (reason) {
      setError((uploaded ? '云端已更新，本机保存失败，请重新同步。' : '') +
        (reason instanceof Error ? reason.message : '同步失败，请重试。'))
    } finally {
      setPreview(undefined)
      setConfirm('')
      setBusy(false)
    }
  }

  if (preview && plan) {
    const { changes, conflicts } = plan
    const ready = !plan.issue && conflicts.every(item => choices[item.id]) && (!!preview.remote || confirm === preview.connection.secret)
    return <>
      <p className="muted text-sm mb-2 wrap-anywhere">{preview.connection.url}</p>
      <p>{preview.remote ? '合并后' : '新建云端账本'} · {plan.merged.entries.length} 笔账单</p>
      <p className="text-sm mt-2">上传 {changes.upload} 项，下载 {changes.download} 项</p>
      {!!(changes.deleteLocal || changes.deleteRemote) && <p className="text-sm danger mt-2">
        将删除本机 {changes.deleteLocal} 项、云端 {changes.deleteRemote} 项。请先确认备份。
      </p>}
      {!preview.remote && <label className="block mt-4 text-sm">云端没有此文件，请再次输入账本密码
        <input type="password" className="text-input" autoComplete="new-password" value={confirm} onChange={event => setConfirm(event.target.value)}/>
        {confirm && confirm !== preview.connection.secret && <span className="danger">两次密码不一致</span>}
      </label>}
      {!!conflicts.length && <p className="my-4">有 {conflicts.length} 处修改冲突，请逐项选择保留的版本。</p>}
      {conflicts.map(item => <fieldset key={item.id} className="my-4">
        <legend className="muted text-sm">{item.title}</legend>
        {(['local', 'remote'] as const).map(key => <button key={key} className="choice w-full text-left mt-2 px-3 py-2 wrap-anywhere"
          disabled={busy} aria-pressed={choices[item.id] === key} onClick={() => setChoices({ ...choices, [item.id]: key })}>
          {key === 'local' ? '本机' : '云端'} · {item[key]}
        </button>)}
      </fieldset>)}
      {plan.issue && <p className="error" role="alert">{plan.issue} 请调整冲突选项或返回账本处理后重试。</p>}
      <div className="flex gap-3 mt-5">
        <button disabled={busy} className="choice px-5" onClick={() => { setPreview(undefined); setConfirm('') }}>取消</button>
        <button disabled={busy || !ready} className="primary" onClick={sync}>{busy ? '同步中…' : '确认同步'}</button>
      </div>
    </>
  }

  return <form className="space-y-4" onSubmit={event => { event.preventDefault(); void inspect() }}>
    <p className="muted text-sm leading-6">通过自己的 WebDAV 服务手动同步。两台设备使用同一文件地址和账本密码。预览后确认，才会合并并保存。</p>
    {previous && <p className="muted text-sm">上次同步于 {new Date(previous.time).toLocaleString('zh-CN')}</p>}
    <label className="block">WebDAV 文件地址
      <input type="url" disabled={busy} className="text-input" required value={url} placeholder="https://example.com/dav/ohokane.json"
        onChange={event => setURL(event.target.value)}/>
    </label>
    <div className="grid grid-cols-2 gap-4">
      <label>服务账号
        <input className="text-input" autoComplete="off" disabled={busy} value={username} placeholder="选填" onChange={event => setUsername(event.target.value)}/>
      </label>
      <label>服务密码
        <input className="text-input" type="password" autoComplete="off" value={password} disabled={busy || !username.trim()} onChange={event => setPassword(event.target.value)}/>
      </label>
    </div>
    <label className="block">账本加密密码
      <input className="text-input" type="password" autoComplete="off" placeholder="至少 8 位，请妥善保管" required minLength={8}
        value={secret} disabled={busy} onChange={event => setSecret(event.target.value)}/>
    </label>
    <p className="muted text-sm leading-6">账本在本机加密。请妥善保管加密密码，忘记后无法解密云端文件。</p>
    <details className="text-sm muted leading-6 wrap-anywhere">
      <summary className="positive cursor-pointer">WebDAV 服务要求</summary>
      <p className="mt-2">请先建好目录。填写专用的 HTTPS 文件地址，服务账号支持 Basic 认证。首次同步将合并两端的数据，之后也会同步删除操作。</p>
      <p className="mt-2">跨域访问需允许 {location.origin} 发起 GET、PUT 和 OPTIONS 请求，允许 Authorization、Content-Type、If-Match 和 If-None-Match 请求头。服务需支持条件写入，并向浏览器公开强 ETag。</p>
    </details>
    {status && <p role="status" className="positive text-sm">{status}</p>}
    {error && <p role="alert" className="error">{error}</p>}
    <button className="primary" disabled={busy || !url.trim() || secret.trim().length < 8}>{busy ? '正在读取…' : '预览同步'}</button>
  </form>
}
