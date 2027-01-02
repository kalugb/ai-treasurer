import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { button } from '../components/button'
import { orgsAPI } from '../api/orgs'
import { teamsAPI } from '../api/teams'
import { Skeleton } from '../components/Skeleton'
import { organizationAPI } from '../api/organization'
import { fieldRequired } from '../components/fieldMarks'

// Owner/admin page for one organization: members and their permissions, join requests, invite code, audit log.
// Which buttons show follows the caller's role; the server refuses anything else.
const TABS = [['details', 'Details'], ['members', 'Members'], ['requests', 'Join requests'], ['code', 'Invite code'], ['audit', 'Audit log']]
const ACTION_LABELS = {
  'invite_code.regenerated': 'Regenerated the invite code',
  'join_request.approved': 'Approved a join request',
  'join_request.rejected': 'Rejected a join request',
  'member.role_changed': 'Changed a role',
  'member.permissions_changed': 'Changed permissions',
  'member.removed': 'Removed a member',
  'member.left': 'Left the organization',
  'ownership.transferred': 'Transferred ownership',
}
const cell = 'rounded-md border border-line bg-transparent px-2 py-1 text-[11px] font-bold text-blue hover:border-blue hover:bg-blue-soft disabled:opacity-40'
const cellDanger = 'rounded-md border border-transparent bg-red-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-red-700 disabled:opacity-40' // Remove buttons, same red as button.danger
const cellActive = 'rounded-md border border-blue bg-blue px-2 py-1 text-[11px] font-bold text-white disabled:opacity-40' // the button of the open permission panel
const when = (value) => (value ? new Date(value).toLocaleString() : '')
const errorText = (error, fallback) => error?.response?.data?.detail || fallback

function Section({ title, help, children }) {
  return (
    <fieldset className="grid gap-2 border-t border-line pt-3 first:border-t-0 first:pt-0">
      <legend className="text-[13px] font-bold text-ink">{title}</legend>
      <p className="-mt-1 text-xs leading-5 text-muted">{help}</p>
      {children}
    </fieldset>
  )
}

function Choice({ type = 'checkbox', name, checked, onChange, label, hint, disabled }) {
  return (
    <label className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition ${checked ? 'border-blue bg-blue-soft/40' : 'border-line bg-white hover:bg-paper'} ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}>
      <input className="mt-0.5" type={type} name={name} checked={checked} onChange={onChange} disabled={disabled} />
      <span className="grid gap-0.5"><strong className="text-[12px] text-ink">{label}</strong>{hint && <span className="leading-5 text-muted">{hint}</span>}</span>
    </label>
  )
}

function PermissionEditor({ member, teams, onSave, onCancel, busy }) {
  const [draft, setDraft] = useState(member.permissions)
  const all = draft['teams.access'] === 'all'
  const list = Array.isArray(draft['teams.access']) ? draft['teams.access'] : []
  const toggleTeam = (id) => setDraft({ ...draft, 'teams.access': list.includes(id) ? list.filter((t) => t !== id) : [...list, id] })
  const noTeams = !all && list.length === 0
  return (
    <div className="mt-3 grid gap-4 rounded-lg border border-line bg-paper p-4">
      <p className="text-xs leading-5 text-muted">New members start with no access. Turn on only what {member.displayName} needs. Changes apply as soon as you save.</p>

      <Section title="Which teams can they open?" help="Teams control what they can see: the team's budget, its receipts and its members. They cannot see teams you leave unticked.">
        <Choice type="radio" name={`teams-${member.userId}`} checked={all} onChange={() => setDraft({ ...draft, 'teams.access': 'all' })} label="Every team" hint="Includes teams created later." />
        <Choice type="radio" name={`teams-${member.userId}`} checked={!all} onChange={() => setDraft({ ...draft, 'teams.access': list })} label="Only the teams I tick" hint={noTeams ? 'No team ticked yet, so they see no teams.' : undefined} />
        {!all && (
          <div className="ml-6 flex flex-wrap gap-2">
            {teams.length ? teams.map((t) => <label className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${list.includes(t.id) ? 'border-blue bg-blue-soft text-blue' : 'border-line bg-white text-ink'}`} key={t.id}><input type="checkbox" checked={list.includes(t.id)} onChange={() => toggleTeam(t.id)} /> {t.name}</label>) : <span className="text-xs text-muted">This organization has no teams yet.</span>}
          </div>
        )}
      </Section>

      <Section title="Can they change teams?" help="Create a team, or edit and delete the teams they can open (name, budget, members). Only the owner can set a team's Google Drive folder.">
        <Choice checked={draft['teams.write'] === true} onChange={(e) => setDraft({ ...draft, 'teams.write': e.target.checked })} label="Create, edit and delete teams" hint="Off: they can look at their teams but not change them." />
      </Section>

      <Section title="Can they change receipts?" help="Receipts belong to a team, so they can see the receipts of the teams they can open and nothing else. This lets them also upload, edit, group, scan with AI and delete those receipts. Syncing Google Drive stays owner and admin only.">
        <Choice checked={draft['receipts.write'] === true} onChange={(e) => setDraft({ ...draft, 'receipts.write': e.target.checked })} label="Create, edit and delete receipts" hint="Off: they can view those receipts but not change them." />
      </Section>

      <Section title="Can they sync Google Drive?" help="Allow this member to sync receipts from Google Drive for some or all teams. Owner and admin always have this capability.">
        <Choice type="radio" name={`google_drive-${member.userId}`} checked={draft['google_drive.sync'] === 'all' || (!Array.isArray(draft['google_drive.sync']) && !draft['google_drive.sync'])} onChange={() => setDraft({ ...draft, 'google_drive.sync': 'all' })} label="All teams" hint="Can sync for any team, including new ones created later." />
        <Choice type="radio" name={`google_drive-${member.userId}`} checked={Array.isArray(draft['google_drive.sync'])} onChange={() => setDraft({ ...draft, 'google_drive.sync': [] })} label="Only specific teams" hint="Tick the teams they may sync for." />
        {draft['google_drive.sync'] === 'all' && <span className="text-xs text-muted">Syncing all teams</span>}
        {Array.isArray(draft['google_drive.sync']) && draft['google_drive.sync'].length === 0 && <span className="text-xs text-muted">No teams selected</span>}
        {Array.isArray(draft['google_drive.sync']) && <div className="ml-6 flex flex-wrap gap-2">
          {teams.length ? teams.map((t) => {
            const isSelected = Array.isArray(draft['google_drive.sync']) && draft['google_drive.sync'].includes(t.id);
            const newSync = isSelected
              ? draft['google_drive.sync'].filter((tid) => tid !== t.id)
              : [...(draft['google_drive.sync'] || []), t.id];
            return <label className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${isSelected ? 'border-blue bg-blue-soft text-blue' : 'border-line bg-white text-ink'}`} key={t.id}><input type="checkbox" checked={isSelected} onChange={() => setDraft({ ...draft, 'google_drive.sync': newSync }) } /> {t.name}</label>;
          }) : <span className="text-xs text-muted">This organization has no teams yet.</span>}
        </div>}
      </Section>

      <p className="rounded-md bg-white p-2.5 text-[11px] leading-5 text-muted">Always the same for members, whatever you tick: cash flow and the dashboard are read-only, and snapshots, join requests and settings are for the owner and admins.</p>
      <div className="flex gap-2"><button className={button.primary} type="button" disabled={busy} onClick={() => onSave(draft)}>Save permissions</button><button className={button.secondary} type="button" onClick={onCancel}>Cancel</button></div>
    </div>
  )
}

export default function OrgManage({ org, me, onBack, onPendingChange, onRename }) {
  const [tab, setTab] = useState(org.pendingRequests > 0 ? 'requests' : 'details') // open where the work is
  const [members, setMembers] = useState([])
  const [requests, setRequests] = useState([])
  const [code, setCode] = useState(null)
  const [audit, setAudit] = useState([])
  const [teams, setTeams] = useState([])
  const [editing, setEditing] = useState(null)
  const [name, setName] = useState(org.orgName)
  const [teamsLoaded, setTeamsLoaded] = useState(false)
  const [loaded, setLoaded] = useState(false) // members / requests arrived; until then stat cards show skeletons, not 0
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)
  const myRole = org.role
  const isOwner = myRole === 'owner'

  const [version, setVersion] = useState(0) // bump to reload everything after a change

  useEffect(() => {
    let cancelled = false
    Promise.all([orgsAPI.members(org.id), orgsAPI.requests(org.id), orgsAPI.inviteCode(org.id)])
      .then(([m, r, c]) => { if (!cancelled) { setMembers(m); setRequests(r); setCode(c); setLoaded(true); onPendingChange?.(org.id, r.length) } })
      .catch((error) => { if (!cancelled) setMessage({ error: true, text: errorText(error, 'Could not load this organization.') }) })
    return () => { cancelled = true }
  }, [org.id, version, onPendingChange])
  useEffect(() => { teamsAPI.getTeams(org.id).then((t) => setTeams(t ?? [])).catch(() => setTeams([])).finally(() => setTeamsLoaded(true)) }, [org.id])
  useEffect(() => {
    if (tab === 'audit') orgsAPI.audit(org.id).then(setAudit).catch(() => setAudit([]))
  }, [tab, org.id])
  const act = async (work, success) => {
    setBusy(true); setMessage(null)
    try {
      await work()
      if (success) setMessage({ text: success })
      setVersion((v) => v + 1)
    } catch (error) {
      setMessage({ error: true, text: errorText(error, 'That did not work. Try again.') })
    } finally {
      setBusy(false)
    }
  }

  const rename = async (event) => {
    event.preventDefault()
    setBusy(true); setMessage(null)
    try {
      const updated = await organizationAPI.updateOrganization(org.id, { orgName: name.trim() })
      onRename?.(updated)
      setMessage({ text: 'Organization name updated.' })
    } catch (error) {
      setMessage({ error: true, text: errorText(error, 'Could not rename the organization.') })
    } finally {
      setBusy(false)
    }
  }

  const admins = members.filter((m) => m.role === 'admin').length
  const plain = members.filter((m) => m.role === 'member').length

  const canTouch = (target) => target.userId !== me.userKey && (isOwner ? target.role !== 'owner' : target.role === 'member')

  const summary = (m) => {
    if (m.role !== 'member') return 'Everything'
    const p = m.permissions
    const bits = []
    bits.push(p['teams.access'] === 'all' ? 'all teams' : `${p['teams.access'].length} team${p['teams.access'].length === 1 ? '' : 's'}`)
    if (p['teams.write']) bits.push('edit teams')
    if (p['receipts.write']) bits.push('edit receipts')
    if (p['google_drive.sync']) {
      const sd = p['google_drive.sync']
      bits.push(Array.isArray(sd) ? `${sd.length} team${sd.length === 1 ? '' : 's'}` : 'all teams')
    }
    return bits.join(', ')
  }

  return (
    <>
      <header className="mb-9 flex items-end justify-between gap-6 max-[820px]:flex-col max-[820px]:items-start">
        <div>
          <button className="mb-3 inline-flex items-center gap-1 text-xs font-bold text-blue hover:underline" type="button" onClick={onBack}>&larr; All organizations</button>
          <h1 className="font-display text-[clamp(28px,3vw,42px)] leading-[1.08] tracking-tighter text-ink">{org.orgName}</h1>
          <p className="mt-3 text-[13px] text-muted">Your role: {myRole}</p>
        </div>
      </header>
      <section className="min-h-90 rounded-[14px] border border-line bg-white p-5.5 max-[560px]:p-4">
        <div className="mb-4 flex gap-1 border-b border-line" role="tablist">
          {TABS.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={`px-3 py-2 text-xs font-bold ${tab === id ? 'border-b-2 border-blue text-blue' : 'text-muted'}`} type="button" onClick={() => setTab(id)}>{label}{id === 'requests' && requests.length ? ` (${requests.length})` : ''}</button>)}
        </div>
        {message && <p className={`mb-3 rounded-lg px-3 py-2 text-xs font-bold ${message.error ? 'bg-red-50 text-red-700' : 'bg-green-soft text-green'}`} role="status">{message.text}</p>}

        {tab === 'details' && (
          <div className="grid gap-6">
            <dl className="grid grid-cols-4 gap-3 max-[820px]:grid-cols-2 max-[560px]:grid-cols-1">
              {[
                ['Members', loaded ? String(members.length) : null, loaded ? `${admins} admin${admins === 1 ? '' : 's'}, ${plain} member${plain === 1 ? '' : 's'}` : null],
                ['Teams', teamsLoaded ? String(teams.length) : null, 'Teams you can open'],
                ['Join requests', loaded ? String(requests.length) : null, 'Waiting for approval'],
                ['Your role', myRole, 'In this organization'],
              ].map(([label, value, hint]) => (
                <div className="rounded-xl border border-line bg-paper p-4" key={label}>
                  <dt className="text-[11px] font-bold tracking-widest uppercase text-muted">{label}</dt>
                  <dd className="mt-2 font-display text-[24px] tracking-tighter capitalize text-ink">{value ?? <Skeleton className="h-7 w-12" />}</dd>
                  <p className="mt-1 text-xs text-muted">{hint ?? <Skeleton className="h-3 w-24" />}</p>
                </div>
              ))}
            </dl>
            <dl className="grid max-w-xl grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[13px]">
              <dt className="text-muted">Owner</dt><dd className="font-semibold text-ink">{loaded ? (members.find((m) => m.role === 'owner')?.displayName ?? 'Unknown') : <Skeleton className="h-3.5 w-28" />}</dd>
              <dt className="text-muted">Created</dt><dd className="font-semibold text-ink">{org.createdAt ? new Date(org.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : 'Unknown'}</dd>
              <dt className="text-muted">Invite code</dt><dd className="font-semibold text-ink">{loaded ? (code?.code ? `Active, expires ${when(code.expiresAt)}` : 'None active') : <Skeleton className="h-3.5 w-40" />}</dd>
            </dl>
          <form className="grid max-w-md gap-4 border-t border-line pt-6" onSubmit={rename}>
            <label className="grid gap-2 text-xs font-bold text-ink"><span>Organization name {fieldRequired}</span>
              <input className="h-10 w-full rounded-lg border border-line bg-paper px-3 text-[13px] text-ink outline-none focus:border-blue focus:shadow-[0_0_0_3px_var(--color-blue-ring)]" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Acme Inc." maxLength={100} disabled={busy} />
            </label>
            <div><button className={button.primary} type="submit" disabled={busy || !name.trim() || name.trim() === org.orgName}>Save changes</button></div>
          </form>
          </div>
        )}

        {tab === 'members' && (
          <div className="grid">
            {members.map((m) => (
              <div className="border-t border-line py-3" key={m.userId}>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="grid flex-1 gap-0.5"><strong className="text-[13px]">{m.displayName}{m.userId === me.userKey ? ' (you)' : ''}</strong><small className="text-xs text-muted">{m.username ? `@${m.username} · ` : ''}{summary(m)}</small></span>
                  <span className="rounded-full bg-blue-soft px-2 py-0.5 text-[10px] font-bold uppercase text-blue">{m.role}</span>
                  {canTouch(m) && (
                    <span className="flex flex-wrap items-center gap-1.5">
                      {m.role === 'member' && <button className={editing === m.userId ? cellActive : cell} type="button" disabled={busy} aria-expanded={editing === m.userId} onClick={() => setEditing(editing === m.userId ? null : m.userId)}>Permissions</button>}
                      {isOwner && m.role === 'member' && <button className={cell} type="button" disabled={busy} onClick={() => act(() => orgsAPI.updateMember(org.id, m.userId, { role: 'admin' }), `${m.displayName} is now an admin.`)}>Make admin</button>}
                      {isOwner && m.role === 'admin' && <button className={cell} type="button" disabled={busy} onClick={() => act(() => orgsAPI.updateMember(org.id, m.userId, { role: 'member' }), `${m.displayName} is now a member.`)}>Make member</button>}
                      <button className={cellDanger} type="button" disabled={busy} onClick={() => window.confirm(`Remove ${m.displayName} from ${org.orgName}?`) && act(() => orgsAPI.removeMember(org.id, m.userId), `${m.displayName} was removed.`)}>Remove</button>
                    </span>
                  )}
                </div>
                {editing === m.userId && <PermissionEditor member={m} teams={teams} busy={busy} onCancel={() => setEditing(null)} onSave={(draft) => act(async () => { await orgsAPI.updateMember(org.id, m.userId, { permissions: draft }); setEditing(null) }, 'Permissions saved.')} />}
              </div>
            ))}
          </div>
        )}

        {tab === 'requests' && (
          <div className="grid">
            {requests.length === 0 && <p className="py-6 text-center text-sm text-muted">No pending requests.</p>}
            {requests.map((r) => (
              <div className="flex flex-wrap items-center gap-3 border-t border-line py-3" key={r.id}>
                <span className="grid flex-1 gap-0.5"><strong className="text-[13px]">{r.displayName}</strong><small className="text-xs text-muted">{r.username ? `@${r.username} · ` : ''}asked {when(r.createdAt)}</small></span>
                <button className={button.primary} type="button" disabled={busy} onClick={() => act(() => orgsAPI.decide(org.id, r.id, true), `${r.displayName} joined as a member with no permissions yet.`)}>Approve</button>
                <button className={button.dangerSoft} type="button" disabled={busy} onClick={() => act(() => orgsAPI.decide(org.id, r.id, false), `${r.displayName} was declined.`)}>Reject</button>
              </div>
            ))}
          </div>
        )}

        {tab === 'code' && (
          <div className="grid gap-3">
            <p className="text-[13px] leading-6 text-muted">Share this code with people who should ask to join. It works for 24 hours. A new code stops the old one at once.</p>
            {code?.code
              ? <div className="flex flex-wrap items-center gap-3"><code className="rounded-lg border border-line bg-paper px-4 py-2 font-mono text-[18px] tracking-[0.2em]">{code.code}</code><span className="text-xs text-muted">Expires {when(code.expiresAt)}</span></div>
              : <p className="text-sm font-bold text-brown">{code?.expired ? 'The last code expired.' : 'No invite code yet.'} Generate a new one.</p>}
            <div><button className={button.primary} type="button" disabled={busy} onClick={() => act(() => orgsAPI.regenerateCode(org.id), 'New invite code created. The old one no longer works.')}><Icon name="sync" size={14} /> {code?.code ? 'Regenerate code' : 'Generate code'}</button></div>
          </div>
        )}

        {tab === 'audit' && (
          <div className="grid">
            {audit.length === 0 && <p className="py-6 text-center text-sm text-muted">Nothing recorded yet.</p>}
            {audit.map((a) => {
              const name = (id) => members.find((m) => m.userId === id)?.displayName ?? id
              return (
                <div className="border-t border-line py-2.5 text-xs" key={a.id}>
                  <strong>{ACTION_LABELS[a.action] ?? a.action}</strong> by {a.actorName || name(a.actorId)}{a.targetUserId && a.targetUserId !== a.actorId ? ` for ${a.targetName || name(a.targetUserId)}` : ''} <span className="text-muted">· {when(a.at)}</span>
                  {(a.before || a.after) && <div className="mt-1 font-mono text-[11px] text-muted">{JSON.stringify(a.before)} → {JSON.stringify(a.after)}</div>}
                </div>
              )
            })}
          </div>
        )}
      </section>
    </>
  )
}
