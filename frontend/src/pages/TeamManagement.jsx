/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useId, useRef, useState } from 'react'
import Icon from '../components/Icon'
import { button } from '../components/button'
import { teamsAPI } from '../api/teams'
import { receiptsAPI } from '../api/receipts'
import { fieldRequired, fieldOptional, fieldRecommended } from '../components/fieldMarks'
import { OrganizationRequiredEmptyState } from '../components/OrganizationContext'
import { useSelectedOrganization } from '../hooks/useSelectedOrganization'
import { useSnapshotMode } from '../context/snapshotMode'
import { useOrgAccess } from '../hooks/useOrgAccess'
import { useToast } from '../context/toast'

const roles = ['Lead', 'Co-Lead', 'Member']
const field = 'grid gap-2 text-xs font-bold text-ink'
const input = 'h-10 w-full rounded-lg border border-line bg-paper px-3 text-[13px] text-ink outline-none focus:border-blue focus:shadow-[0_0_0_3px_var(--color-blue-ring)]'

function Modal({ title, description, onClose, children, labelledBy }) {
	const dialogRef = useRef(null)

	useEffect(() => {
		const dialog = dialogRef.current
		const focusable = dialog?.querySelectorAll('button, input, select, textarea')
		focusable?.[0]?.focus()

		const handleKeyDown = (event) => {
			if (event.key === 'Escape') onClose()
			if (event.key !== 'Tab' || !focusable?.length) return
			const first = focusable[0]
			const last = focusable[focusable.length - 1]
			if (event.shiftKey && document.activeElement === first) {
				event.preventDefault()
				last.focus()
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault()
				first.focus()
			}
		}

		document.addEventListener('keydown', handleKeyDown)
		return () => document.removeEventListener('keydown', handleKeyDown)
	}, [onClose])

	return (
		<div
			className="fixed inset-0 z-20 grid place-items-center bg-[rgb(28_35_36/38%)] p-5"
			role="presentation"
			onMouseDown={(event) => {
				if (event.target === event.currentTarget) onClose()
			}}
		>
			<div
				ref={dialogRef}
				className="max-h-[90vh] w-[min(100%,620px)] overflow-y-auto rounded-[14px] border border-line bg-white p-6 shadow-[0_20px_50px_rgb(28_35_36/18%)]"
				role="dialog"
				aria-modal="true"
				aria-labelledby={labelledBy}
			>
				<div className="mb-6 flex items-start justify-between gap-5">
					<div>
						<h2 id={labelledBy} className="font-display text-[20px] tracking-[-0.03em]">{title}</h2>
						<p className="mt-1.5 text-[13px] leading-6 text-muted">{description}</p>
					</div>
					<button className="rounded-lg px-2 py-1 text-xs font-bold text-blue focus-visible:outline-[3px] focus-visible:outline-blue-ring" type="button" onClick={onClose}>Close</button>
				</div>
				{children}
			</div>
		</div>
	)
}

function MemberRow({ member, index, onChange, onRemove, canRemove }) {
	const isCustomRole = !roles.includes(member.role)
	return (
		<div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-lg border border-line bg-paper p-3 max-[560px]:grid-cols-1">
			<label className={field}>
				<span>Member {fieldRequired}</span>
				<input className={input} value={member.name} maxLength={200} onChange={(event) => onChange(index, 'name', event.target.value)} placeholder="e.g. Jamie Lee" />
			</label>
			<label className={field}>
				<span>Role {fieldRequired}</span>
				<select className={input} value={isCustomRole ? 'Custom' : member.role} onChange={(event) => onChange(index, 'role', event.target.value === 'Custom' ? '' : event.target.value)}>
					{roles.map((role) => <option key={role} value={role}>{role}</option>)}
					<option value="Custom">Custom role</option>
				</select>
			</label>
			<button className="grid size-10 place-items-center rounded-lg border border-line text-muted hover:border-red-300 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 max-[560px]:absolute max-[560px]:right-8" type="button" aria-label={`Remove member ${index + 1}`} onClick={() => onRemove(index)} disabled={!canRemove}>
				<Icon name="close" size={16} />
			</button>
			{isCustomRole && (
				<label className={`grid gap-2 text-xs font-bold text-ink max-[560px]:col-span-1 ${member.role ? 'col-span-2' : 'col-span-2'}`}>
					<span>Custom role {fieldRequired}</span>
					<input className={input} value={member.role} onChange={(event) => onChange(index, 'role', event.target.value)} placeholder="e.g. Advisor" />
				</label>
			)}
		</div>
	)
}

const EXAMPLE_FOLDER_ID = '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
const HIDE_DELAY_MS = 150 // long enough to move the pointer from the icon onto the panel
const chip = 'rounded bg-paper px-1.5 py-0.5 font-mono text-[11px] break-all [overflow-wrap:anywhere] text-ink'
const stepList = 'mt-1.5 grid list-decimal gap-1 pl-4 marker:font-bold marker:text-blue'

// "i" icon that opens a help panel (same hover/click/Esc behaviour as ExplainButton). The panel anchors to the nearest `relative` parent.
function FolderIdHelpIcon() {
	const [open, setOpen] = useState(false)
	const [pinned, setPinned] = useState(false) // a click pins the panel open until the next click outside it
	const timer = useRef(null)
	const buttonRef = useRef(null)
	const panelRef = useRef(null)
	const panelId = useId()

	useEffect(() => () => clearTimeout(timer.current), [])
	useEffect(() => {
		if (!pinned) return
		const onDown = (event) => {
			if (buttonRef.current?.contains(event.target) || panelRef.current?.contains(event.target)) return
			setPinned(false)
			setOpen(false)
		}
		document.addEventListener('mousedown', onDown)
		return () => document.removeEventListener('mousedown', onDown)
	}, [pinned])
	const show = () => { clearTimeout(timer.current); setOpen(true) }
	const hideSoon = () => {
		if (pinned) return
		clearTimeout(timer.current)
		timer.current = setTimeout(() => setOpen(false), HIDE_DELAY_MS)
	}
	const toggle = (event) => {
		event.preventDefault() // the icon sits inside a <label>: never focus the input behind it
		event.stopPropagation()
		clearTimeout(timer.current)
		setPinned(!pinned)
		setOpen(!pinned)
	}

	return (
		<>
			<button
				ref={buttonRef}
				type="button"
				className="grid size-5 place-items-center rounded-full text-muted transition hover:text-blue focus-visible:outline-[3px] focus-visible:outline-blue-ring"
				aria-label="How to find the Google Drive folder ID"
				aria-expanded={open}
				aria-describedby={open ? panelId : undefined}
				onMouseEnter={show} onMouseLeave={hideSoon} onFocus={show} onBlur={hideSoon} onClick={toggle}
				onKeyDown={(event) => { if (event.key === 'Escape' && open) { setOpen(false); setPinned(false); event.stopPropagation() } }}
			>
				<Icon name="info" size={15} />
			</button>
			{open && (
				<div ref={panelRef} className="absolute top-full right-0 z-20 pt-2" onMouseEnter={show} onMouseLeave={hideSoon}>
					<div id={panelId} role="note" className="grid max-h-72 w-110 max-w-[calc(100vw-6rem)] gap-4 overflow-y-auto rounded-xl border border-line bg-white p-3.5 text-left text-xs leading-[1.5] font-normal whitespace-normal text-ink shadow-xl min-[560px]:grid-cols-2">
						<section>
							<h3 className="text-[10px] font-bold tracking-[0.12em] uppercase text-muted">How to get the folder ID</h3>
							<ol className={stepList}>
								<li>Open <strong>drive.google.com</strong> and sign in.</li>
								<li>Open the folder that holds this team's receipts.</li>
								<li>Copy the part of the address after <code className={chip}>/folders/</code>.</li>
							</ol>
							<p className="mt-2 text-muted">Example address:</p>
							<code className={`${chip} mt-1 block`}>https://drive.google.com/drive/folders/{EXAMPLE_FOLDER_ID}</code>
							<p className="mt-2 text-muted">The folder ID is:</p>
							<code className={`${chip} mt-1 block`}>{EXAMPLE_FOLDER_ID}</code>
						</section>
						<section>
							<h3 className="text-[10px] font-bold tracking-[0.12em] uppercase text-muted">How to connect Google Drive</h3>
							<ol className={stepList}>
								<li>Open <strong>Settings</strong> from the sidebar.</li>
								<li>Find the <strong>Google</strong> card.</li>
								<li>Press <strong>Connect Google</strong> and approve access.</li>
							</ol>
							<p className="mt-2 rounded-lg bg-amber-50 p-2 text-amber-900">The folder must belong to the connected Google account, or sync won't find it.</p>
						</section>
					</div>
				</div>
			)}
		</>
	)
}

function TeamModal({ team, teams, onClose, onSave, serverError }) {
	const editing = Boolean(team)
	const [name, setName] = useState(team?.name || '')
	const [budget, setBudget] = useState(team?.budget ?? '')
	const folderLocked = !useOrgAccess().isOwner // only the owner sets a team's Drive folder (Drive is the owner's connection)
	const [googleDriveFolderId, setGoogleDriveFolderId] = useState(team?.googleDriveFolderId || '')
	const [members, setMembers] = useState(team?.members?.length ? team.members : [])
	const [errors, setErrors] = useState({})
	const [removal, setRemoval] = useState(null) // { count } (null count = unknown) while the user must confirm a folder change
	const [checking, setChecking] = useState(false)

	const updateMember = (index, key, value) => {
		setMembers((current) => current.map((member, memberIndex) => memberIndex === index ? { ...member, [key]: value } : member))
	}

	const submit = async (event) => {
		event.preventDefault()
		const nextErrors = {}
		const trimmedName = name.trim()
		if (!trimmedName) nextErrors.name = 'Team name is required.'
		if (teams.some((item) => item.id !== team?.id && item.name.toLowerCase() === trimmedName.toLowerCase())) nextErrors.name = 'A team with this name already exists.'
		if (budget !== '' && budget !== null && Number(budget) < 0) nextErrors.budget = 'Enter a budget of zero or more.'
		if (members.length && members.some((member) => !member.name.trim() || !member.role.trim())) nextErrors.members = 'Enter a name and role for every member.'
		setErrors(nextErrors)
		if (Object.keys(nextErrors).length) return
		const nextFolder = googleDriveFolderId.trim()
		const oldFolder = team?.googleDriveFolderId || ''
		// pointing the team at a DIFFERENT folder: the next sync deletes every Drive receipt that isn't in it (clearing the ID only stops syncing)
		if (editing && oldFolder && nextFolder && nextFolder !== oldFolder && !removal) {
			setChecking(true)
			let count = null
			try {
				count = (await receiptsAPI.getReceipts(team.id)).filter((r) => r.source !== 'local_upload').length
			} catch { /* unknown: warn anyway */ }
			setChecking(false)
			if (count !== 0) { setRemoval({ count }); return }
		}
		onSave({ id: team?.id, name: trimmedName, budget: budget === '' ? 0 : Number(budget), googleDriveFolderId: nextFolder, members: members.map((member) => ({ ...member, name: member.name.trim(), role: member.role.trim() })) })
	}

	return (
		<Modal
			title={editing ? 'Edit team' : 'Add team'}
			description={editing ? 'Update the budget and people assigned to this team. Budget and members are optional.' : 'Set a budget and add members if needed — both optional.'}
			labelledBy="team-form-title"
			onClose={onClose}
		>
			<form className="grid gap-5" onSubmit={submit} noValidate>
				<label className={field}>
					<span>Team name {fieldRequired}</span>
					<input className={input} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Marketing" aria-invalid={Boolean(errors.name)} />
					{errors.name && <span className="font-normal text-red-600">{errors.name}</span>}
					{serverError && <span className="font-normal text-red-600">{serverError}</span>}
				</label>
				<label className={field}>
					<span>Team budget set {fieldOptional}</span>
					<div className="relative">
						<span className="absolute inset-y-0 left-3 grid place-items-center text-muted">RM</span>
						<input className={`${input} pl-9`} type="number" min="0" step="0.01" value={budget} onChange={(event) => setBudget(event.target.value)} placeholder="0.00" aria-invalid={Boolean(errors.budget)} />
					</div>
					{errors.budget && <span className="font-normal text-red-600">{errors.budget}</span>}
				</label>
				<label className={field}>
					<span className="relative flex items-center gap-1.5">Google Drive folder ID {fieldRecommended} <FolderIdHelpIcon /></span>
					<div className="flex items-center gap-2">
						<input className={`${input} flex-1`} disabled={folderLocked} value={googleDriveFolderId} onChange={(event) => { setGoogleDriveFolderId(event.target.value); setRemoval(null) }} placeholder="e.g. 1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms" />
						<button
							type="button"
							className="inline-flex h-10 shrink-0 items-center rounded-lg bg-red-50 px-3.5 text-[12px] font-semibold text-red-600 transition enabled:hover:bg-red-100 focus-visible:outline-[3px] focus-visible:outline-blue-ring disabled:cursor-not-allowed disabled:bg-transparent disabled:text-muted disabled:opacity-60"
							onClick={() => { setGoogleDriveFolderId(''); setRemoval(null) }}
							disabled={!googleDriveFolderId || folderLocked}
						>
							Remove
						</button>
					</div>
					<p className="text-[11px] text-muted">{folderLocked ? 'Only the organization owner can set or change the Google Drive folder.' : <>Find this in the Google Drive folder URL: drive.google.com/drive/folders/<strong>FOLDER_ID</strong></>}</p>
				</label>
				<fieldset className="grid gap-3">
					<legend className="text-xs font-bold text-ink">Team members {fieldOptional}</legend>
					<div className="grid gap-2">
						{members.map((member, index) => (
							<MemberRow key={index} member={member} index={index} onChange={updateMember} onRemove={(memberIndex) => setMembers((current) => current.filter((_, itemIndex) => itemIndex !== memberIndex))} canRemove />
						))}
					</div>
					{errors.members && <span className="text-xs font-normal text-red-600">{errors.members}</span>}
					<button className={button.secondary} type="button" onClick={() => setMembers((current) => [...current, { name: '', role: 'Member' }])}>
						<Icon name="plus" size={15} /> Add member
					</button>
				</fieldset>
				{removal && (
					<div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-800" role="alert">
						<strong className="flex items-center gap-1.5"><Icon name="insight" size={14} /> This changes the Google Drive folder</strong>
						<p className="mt-1">{removal.count == null ? 'Drive receipts of this team' : `${removal.count} Drive ${removal.count === 1 ? 'receipt' : 'receipts'} of this team`} that are not in the new folder will be <strong>deleted</strong> on the next sync, with their amounts, labels, notes and groups. This can't be undone. Receipts uploaded by hand stay. Press the button again to save anyway.</p>
					</div>
				)}
				<div className="flex gap-2 border-t border-line pt-5">
					<button className={removal ? button.danger : button.primary} type="submit" disabled={checking}>{checking ? 'Checking…' : removal ? 'Save anyway' : editing ? 'Save changes' : 'Add team'}</button>
					<button className={button.secondary} type="button" onClick={onClose}>Cancel</button>
				</div>
			</form>
		</Modal>
	)
}

function DeleteModal({ team, organization, onClose, onDelete }) {
	const [confirmation, setConfirmation] = useState('')
	const [impact, setImpact] = useState(null) // null = loading
	const [failed, setFailed] = useState(false)
	const [attempt, setAttempt] = useState(0)
	const [deleting, setDeleting] = useState(false)
	const matches = confirmation === team.name

	useEffect(() => {
		let cancelled = false
		setImpact(null)
		setFailed(false)
		teamsAPI.deleteImpact(team.id, organization.id, organization.ownerId)
			.then((res) => { if (!cancelled) setImpact(res) })
			.catch(() => { if (!cancelled) setFailed(true) })
		return () => { cancelled = true }
	}, [team.id, organization.id, organization.ownerId, attempt])

	const money = (n) => `RM${(n ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
	const confirmDelete = async () => {
		setDeleting(true)
		try {
			await onDelete(team.id, impact.records > 0)
		} finally {
			setDeleting(false)
		}
	}
	return (
		<Modal title={`Delete ${team.name}?`} description="This action cannot be undone. All team settings will be permanently removed." labelledBy="delete-team-title" onClose={onClose}>
			<div className="grid gap-5">
				<div className="rounded-lg border border-red-200 bg-red-50 p-4 text-[13px] leading-6 text-red-800">
					Deleting this team is irreversible. Type the exact team name below to confirm.
				</div>
				{impact === null && !failed && <p className="flex items-center gap-2 text-xs text-muted"><Icon name="spinner" size={14} /> Checking what this team contains…</p>}
				{failed && (
					<p className="text-xs font-bold text-red-700" role="alert">
						Couldn’t check what this team contains, so it can’t be deleted safely yet.{' '}
						<button className="text-blue underline" type="button" onClick={() => setAttempt((n) => n + 1)}>Retry</button>
					</p>
				)}
				{impact && (impact.receipts > 0 || impact.records > 0) && (
					<div className="rounded-lg border border-red-300 bg-red-50 p-4 text-[13px] leading-6 text-red-900" role="alert">
						<strong className="block">This will also permanently delete:</strong>
						<ul className="mt-1 list-disc pl-5">
							{impact.receipts > 0 && <li>{impact.receipts} receipt{impact.receipts === 1 ? '' : 's'}, including uploaded files</li>}
							{impact.records > 0 && <li>{impact.records} reimbursement record{impact.records === 1 ? '' : 's'} ({impact.reimbursedRecords} already reimbursed, totalling {money(impact.reimbursedAmount)}). They are deleted forever, not just detached from the team.</li>}
						</ul>
					</div>
				)}
				<label className={field}>
					Team name
					<input className={input} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder={team.name} />
				</label>
				<div className="flex justify-end gap-2 border-t border-line pt-5">
					<button className={button.secondary} type="button" onClick={onClose} disabled={deleting}>Cancel</button>
					<button className="inline-flex min-h-10.5 items-center justify-center rounded-lg bg-red-600 px-4 text-[13px] font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40" type="button" disabled={!matches || !impact || deleting} onClick={confirmDelete}>{deleting ? 'Deleting…' : 'Delete team'}</button>
				</div>
			</div>
		</Modal>
	)
}
function usagePercent(team, used) {
	return team.budget > 0 ? Math.round((used / team.budget) * 100) : 0
}

export default function TeamManagement() {
	const organization = useSelectedOrganization()
	const [teams, setTeams] = useState([])
	const [usedByTeam, setUsedByTeam] = useState({})
	const [editingTeam, setEditingTeam] = useState(null)
	const [deleteTeam, setDeleteTeam] = useState(null)
	const [showForm, setShowForm] = useState(false)
	const [loading, setLoading] = useState(false)
	const [serverError, setServerError] = useState(null)
	const [search, setSearch] = useState('')
	const [dateOrder, setDateOrder] = useState('desc')
	const { push } = useToast()
	const { readOnly: snapshotReadOnly } = useSnapshotMode()
	const access = useOrgAccess()
	const readOnly = snapshotReadOnly || !access.canWriteTeams // the server refuses the rest anyway

	useEffect(() => {
		if (!organization?.id) return
		setLoading(true)
		teamsAPI.getTeams(organization.id, organization.ownerId)
			.then((res) => setTeams(Array.isArray(res) ? res : []))
			.catch((e) => {
				if (e?.response?.status === 403) push('Not authorized for this organization.', 'error')
				else if (e?.response?.status !== 404) console.error(e)
			})
			.finally(() => setLoading(false))
	}, [organization?.id, organization?.ownerId, push])

	useEffect(() => {
		if (!organization?.id) setTeams([])
	}, [organization?.id])

	// derive real spend per team from receipt amounts (team.used in Mongo is stale/0), matching Folders
	useEffect(() => {
		if (!teams.length) { setUsedByTeam({}); return }
		let cancelled = false
		Promise.all(teams.map((team) =>
			receiptsAPI.getReceipts(team.id)
				.then((list) => [team.id, (Array.isArray(list) ? list : []).reduce((sum, r) => sum + (r.duplicate?.excluded ? 0 : r.receiptAmount ?? 0), 0)])
				.catch(() => [team.id, 0])
		)).then((entries) => { if (!cancelled) setUsedByTeam(Object.fromEntries(entries)) })
		return () => { cancelled = true }
	}, [teams])

	useEffect(() => {
		const autoEditTeamId = sessionStorage.getItem('autoEditTeamId')
		if (autoEditTeamId && teams.length > 0 && !readOnly) {
			const teamToEdit = teams.find(t => t.id === autoEditTeamId)
			if (teamToEdit) {
				setEditingTeam(teamToEdit)
				setShowForm(true)
				sessionStorage.removeItem('autoEditTeamId')
			}
		}
	}, [teams, readOnly])

	const onSaveTeam = async (team) => {
		const { id, ...input } = team
		const payload = id ? input : { ...input, orgId: organization.id, ownerId: organization.ownerId }
		try {
			const saved = id ? await teamsAPI.updateTeam(id, payload, organization.id, organization.ownerId) : await teamsAPI.createTeam(payload)
			setTeams((current) => id ? current.map((item) => item.id === id ? saved : item) : [...current, saved])
			setServerError(null)
			return true
		} catch (e) {
				const detail = e?.response?.data?.detail || 'Failed to save team.'
			if (e?.response?.status === 409) throw new Error(detail, { cause: e })
			push(detail, 'error')
			throw new Error(detail, { cause: e })
		}
	}

	const onDeleteTeam = async (id, confirmRecords) => {
		await teamsAPI.deleteTeam(id, organization.id, organization.ownerId, confirmRecords)
		setTeams((current) => current.filter((team) => team.id !== id))
	}

	const saveTeam = async (nextTeam) => {
		try {
			await onSaveTeam(nextTeam)
			setShowForm(false)
			setEditingTeam(null)
			setServerError(null)
			push(editingTeam ? `Team "${nextTeam.name}" updated successfully` : `Team "${nextTeam.name}" created successfully`, 'success')
		} catch (e) {
			if (e?.message?.includes('already exists')) setServerError(e.message)
			else if (e?.response?.status === 409) setServerError(e.response.data.detail)
		}
	}

	const removeTeam = async (id, confirmRecords = false) => {
		try {
			const team = teams.find(t => t.id === id)
			await onDeleteTeam(id, confirmRecords)
			setDeleteTeam(null)
			push(team ? `Team "${team.name}" deleted successfully` : 'Team deleted successfully', 'success')
		} catch (e) {
			push(e?.response?.data?.detail || 'Failed to delete team.', 'error')
		}
	}
	// legacy teams without createdAt sort to the bottom on "newest first"
	const q = search.trim().toLowerCase()
	const visibleTeams = teams
		.filter((t) => !q || t.name.toLowerCase().includes(q))
		.sort((a, b) => dateOrder === 'asc'
			? new Date(a.createdAt ?? 0) - new Date(b.createdAt ?? 0)
			: new Date(b.createdAt ?? 0) - new Date(a.createdAt ?? 0))

	if (!organization) return <>
		<header className="mb-9"><p className="mb-2.5 text-[11px] font-bold tracking-widest text-muted uppercase">Finance / Team management</p><h1 className="font-display text-[clamp(28px,3vw,42px)] leading-[1.08] tracking-tighter text-ink">Team management</h1><p className="mt-3 text-[13px] leading-6 text-muted">Keep budgets, ownership, and team roles in one place.</p></header>
		<OrganizationRequiredEmptyState />
	</>

	return (
		<>
			<header className="mb-9 flex items-end justify-between gap-6 max-[820px]:flex-col max-[820px]:items-start">
				<div>
					<p className="mb-2.5 text-[11px] font-bold tracking-widest text-muted uppercase">Finance / Team management — {organization.orgName}</p>
					<h1 className="font-display text-[clamp(28px,3vw,42px)] leading-[1.08] tracking-tighter text-ink">Team management</h1>
					<p className="mt-3 text-[13px] leading-6 text-muted">Keep budgets, ownership, and team roles in one place.</p>
				</div>
				{!readOnly && <button className={button.primary} type="button" onClick={() => setShowForm(true)}><Icon name="plus" size={16} /> Add team</button>}
			</header>
			<div className="mb-3 flex flex-wrap items-end gap-3">
				<label className="grid gap-1.5 text-xs font-bold text-ink">Search
					<input className="h-9 w-56 rounded-lg border border-line bg-white px-3 text-[12px] outline-none focus:border-blue focus:shadow-[0_0_0_3px_var(--color-blue-ring)]" type="search" placeholder="Search teams by name" value={search} onChange={(event) => setSearch(event.target.value)} />
				</label>
				<label className="grid gap-1.5 text-xs font-bold text-ink">Sort by time
					<select className="h-9 rounded-lg border border-line bg-white px-2 text-[12px] outline-none focus:border-blue focus:shadow-[0_0_0_3px_var(--color-blue-ring)]" value={dateOrder} onChange={(event) => setDateOrder(event.target.value)}>
						<option value="desc">Newest first</option>
						<option value="asc">Oldest first</option>
					</select>
				</label>
			</div>
			<section className="grid gap-3">
				{loading ? <div className="grid min-h-32 place-items-center rounded-[14px] border border-line bg-white p-8"><p className="text-sm text-muted">Loading teams…</p></div> : teams.length ? (visibleTeams.length ? visibleTeams.map((team) => {
					const used = usedByTeam[team.id] ?? 0
					const percentage = usagePercent(team, used)
					return (
						<article className="rounded-[14px] border border-line bg-white p-5" key={team.id}>
							<div className="flex items-start justify-between gap-4 max-[700px]:flex-col">
								<div className="flex min-w-0 items-start gap-3">
									<span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-soft text-blue"><Icon name="users" size={19} /></span>
									<div className="min-w-0"><h2 className="font-display text-[18px] tracking-[-0.03em] text-ink">{team.name}</h2><p className="mt-1 text-xs text-muted">{(team.members?.length ?? 0)} {(team.members?.length ?? 0) === 1 ? 'member' : 'members'} {team.orgName ? `· ${team.orgName}` : ''}</p></div>
								</div>
								{!readOnly && <div className="flex gap-2">
									<button className={button.secondary} type="button" onClick={() => { setEditingTeam(team); setShowForm(true) }}>Edit</button>
									<button className="inline-flex min-h-10.5 items-center justify-center rounded-lg border border-red-200 px-3.75 text-[13px] font-bold text-red-600 transition hover:bg-red-50 focus-visible:outline-[3px] focus-visible:outline-blue-ring" type="button" onClick={() => setDeleteTeam(team)}>Delete</button>
								</div>}
							</div>
							<div className="mt-5 grid grid-cols-[1.2fr_1fr] gap-6 border-t border-line pt-5 max-[700px]:grid-cols-1">
								<div>
									<div className="mb-2 flex items-end justify-between gap-3"><div><p className="text-[11px] font-bold tracking-[0.08em] text-muted uppercase">Budget used</p><p className="mt-1 font-display text-[18px] text-ink">RM{(used).toLocaleString()} <span className="font-body text-xs text-muted">/ RM{(team.budget ?? 0).toLocaleString()}</span></p></div><strong className={percentage >= 90 ? 'text-red-600' : 'text-blue'}>{percentage}%</strong></div>
									<div className="h-2 overflow-hidden rounded-full bg-blue-soft"><div className={percentage >= 90 ? 'h-full rounded-full bg-red-500' : 'h-full rounded-full bg-blue'} style={{ width: `${Math.min(100, percentage)}%` }} /></div>
								</div>
								<div><p className="mb-2 text-[11px] font-bold tracking-[0.08em] text-muted uppercase">Team members</p><div className="flex flex-wrap gap-2">{(team.members ?? []).length ? team.members.map((member) => <span className="rounded-full bg-paper px-3 py-1.5 text-xs text-ink" key={`${member.name}-${member.role}`}>{member.name} <span className="text-muted">· {member.role}</span></span>) : <span className="text-xs text-muted">No members yet — edit to add.</span>}</div></div>
							</div>
						</article>
					)
				}) : (
					<div className="grid min-h-32 place-items-center rounded-[14px] border border-dashed border-line bg-white p-8 text-center"><p className="text-sm text-muted">No teams match your search.</p></div>
				)) : (
					<div className="grid min-h-64 place-items-center rounded-[14px] border border-dashed border-line bg-white p-8 text-center">
						<div>
							<span className="mx-auto grid size-11 place-items-center rounded-xl bg-blue-soft text-blue"><Icon name="users" size={20} /></span>
							<h2 className="mt-4 font-display text-[16px]">No teams yet</h2>
							<p className="mt-1 text-xs text-muted">Add your first team for {organization.orgName}.</p>
							{!readOnly && <button className={`${button.primary} mt-4`} type="button" onClick={() => setShowForm(true)}><Icon name="plus" size={16} /> Add team</button>}
						</div>
					</div>
				)}
			</section>
			{(showForm || editingTeam) && <TeamModal team={editingTeam} teams={teams} onClose={() => { setShowForm(false); setEditingTeam(null); setServerError(null) }} onSave={saveTeam} serverError={serverError} />}
			{deleteTeam && <DeleteModal team={deleteTeam} organization={organization} onClose={() => setDeleteTeam(null)} onDelete={removeTeam} />}
		</>
	)
}
