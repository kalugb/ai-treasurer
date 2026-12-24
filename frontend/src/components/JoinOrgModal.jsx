import { useState } from 'react'
import { button } from './button'
import { orgsAPI } from '../api/orgs'
import { fieldRequired } from './fieldMarks'

// Enter an invite code, see the organization's name, size and owner, then ask to join. The owner or an admin decides.
export default function JoinOrgModal({ onClose, onRequested }) {
  const [code, setCode] = useState('')
  const [preview, setPreview] = useState(null)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const input = 'h-10 w-full rounded-lg border border-line bg-paper px-3 font-mono text-[14px] uppercase tracking-[0.15em] text-ink outline-none focus:border-blue focus:shadow-[0_0_0_3px_var(--color-blue-ring)]'

  const check = async (event) => {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      setPreview(await orgsAPI.previewJoin(code.trim()))
    } catch (e) {
      setError(e?.response?.data?.detail || 'Could not check that code.')
    } finally {
      setBusy(false)
    }
  }

  const send = async () => {
    setBusy(true); setError('')
    try {
      await orgsAPI.join(code.trim())
      setSent(true)
      onRequested?.()
    } catch (e) {
      setError(e?.response?.data?.detail || 'Could not send the request.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-20 grid place-items-center bg-[rgb(28_35_36/38%)] p-5" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-[min(100%,460px)] rounded-[14px] border border-line bg-white p-6 shadow-[0_20px_50px_rgb(28_35_36/18%)]" role="dialog" aria-modal="true" aria-labelledby="join-org-title">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div><h2 id="join-org-title" className="font-display text-[20px] tracking-[-0.03em]">Join an organization</h2><p className="mt-1.5 text-[13px] leading-6 text-muted">Ask the owner or an admin for the 12-character invite code.</p></div>
          <button className="rounded-lg px-2 py-1 text-xs font-bold text-blue" type="button" onClick={onClose}>Close</button>
        </div>
        {sent ? (
          <div className="grid gap-4"><p className="rounded-lg bg-green-soft p-3 text-[13px] font-bold text-green" role="status">Request sent to {preview?.orgName}. You will see its status on the Organization page once the owner or an admin decides.</p><div className="flex justify-end"><button className={button.primary} type="button" onClick={onClose}>Done</button></div></div>
        ) : preview ? (
          <div className="grid gap-4">
            <dl className="grid gap-2 rounded-lg border border-line bg-paper p-4 text-[13px]">
              <div className="flex justify-between"><dt className="text-muted">Organization</dt><dd className="font-bold">{preview.orgName}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Members</dt><dd className="font-bold">{preview.memberCount}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Owner</dt><dd className="font-bold">{preview.ownerName || 'Unknown'}</dd></div>
            </dl>
            {error && <p className="text-xs font-bold text-red-700" role="alert">{error}</p>}
            <div className="flex justify-end gap-2"><button className={button.secondary} type="button" onClick={() => { setPreview(null); setError('') }} disabled={busy}>Back</button><button className={button.primary} type="button" onClick={send} disabled={busy}>{busy ? 'Sending...' : 'Request to join'}</button></div>
          </div>
        ) : (
          <form className="grid gap-4" onSubmit={check}>
            <label className="grid gap-2 text-xs font-bold text-ink"><span>Invite code {fieldRequired}</span><input className={input} value={code} onChange={(e) => setCode(e.target.value)} maxLength={12} placeholder="ABCDEFGH2345" autoFocus disabled={busy} /></label>
            {error && <p className="text-xs font-bold text-red-700" role="alert">{error}</p>}
            <div className="flex justify-end gap-2"><button className={button.secondary} type="button" onClick={onClose}>Cancel</button><button className={button.primary} type="submit" disabled={busy || code.trim().length !== 12}>{busy ? 'Checking...' : 'Continue'}</button></div>
          </form>
        )}
      </div>
    </div>
  )
}
