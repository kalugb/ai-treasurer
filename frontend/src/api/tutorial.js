// Tutorial content + progress logic. Pure: no requests here (see hooks/useTutorialFacts.js), no HTML, no data-built URLs.
// A fact the page couldn't read is null, and null means "unknown", never "not done".

// "Go there" may only open these pages; the target never comes from the URL, storage or server data.
export const TUTORIAL_PAGES = new Set(['organization', 'teams', 'folders', 'reimbursement', 'snapshots', 'settings'])
export const goToPage = (goTo, page) => { if (TUTORIAL_PAGES.has(page)) goTo(page) }

export const MAX_TEAMS_CHECKED = 3 // receipts are read for the first few teams only, to keep the page cheap

const NEED_TEAMS = 'Ask an owner or admin to do this, or to give you permission to change teams.'
const NEED_RECEIPTS = 'Ask an owner or admin to give you permission to change receipts.'
const NEED_ADMIN = 'Only the owner and admins can do this.'
const NEED_OWNER = 'Only the organization owner connects Google Drive and sets folder IDs.'

const num = (n) => (Number.isFinite(n) ? n : null)
const gt0 = (n) => (num(n) === null ? null : n > 0)
const both = (a, b) => (a === false || b === false ? false : a === null || b === null ? null : true)

// Extra help on the receipt steps: Drive sync is an alternative to uploading, and what to do if Drive isn't connected yet.
// `link` switches the tracker to the "Connect Google Drive" guide (a fixed id, never data).
const DRIVE_LINK = { type: 'guide', id: 'connect-drive' }
export const driveNote = (f) => {
  if (f.driveConnected === true) return { text: 'Google Drive is connected, so you can also choose Sync Google Drive to bring in the receipts of a team\'s Drive folder. The team needs its folder ID first.', link: { ...DRIVE_LINK, label: 'How to set the folder ID' } }
  if (f.driveConnected === false) return { text: 'You haven\'t connected Google Drive yet. If you connect it, you can sync receipts straight from a Drive folder instead of uploading them one by one.', link: { ...DRIVE_LINK, label: 'How to connect Google Drive' } }
  return null // couldn't tell
}

// Main guide, in order. `done(facts)` -> true | false | null. `blocked(access)` -> reason text when this role can't do it.
export const MAIN_STEPS = [
	{
		id: 'organization', page: 'organization', title: 'Create or join an organization',
		text: 'Everything in the app belongs to an organization, so this comes first.',
		how: ['Open Organization.', 'Choose Add organization and enter a name, or Join organization and paste an invite code from an owner.', 'Select the organization you want to work in.'],
		done: (f) => gt0(f.orgCount),
	},
	{
		id: 'team', page: 'teams', title: 'Add a team with a budget',
		text: 'A team groups receipts and has a budget to compare spending against.',
		how: ['Open Team Management.', 'Choose Add team, enter the name and its budget.', 'Add members if you like (optional).'],
		done: (f) => gt0(f.teamCount),
		blocked: (a) => (a.canWriteTeams ? null : NEED_TEAMS),
	},
	{
		id: 'drive', page: 'settings', title: 'Connect Google Drive', optional: true,
		text: 'Optional. Skip it if you will upload receipts by hand.',
		how: ['Open Settings and choose Connect Google.', 'Open Team Management, edit the team and paste the Drive folder ID from the folder URL.', 'The folder must belong to the connected Google account.'],
		done: (f) => both(f.driveConnected === null ? null : f.driveConnected === true, gt0(f.foldersLinked)),
		blocked: (a) => (a.isOwner ? null : NEED_OWNER),
	},
	{
		id: 'receipts', page: 'folders', title: 'Add or sync your first receipt',
		text: 'Upload a receipt, or sync the Drive folder of a team.',
		how: ['Open Receipts management and pick the team.', 'Choose Add receipt to upload a file, or Sync Google Drive.', 'Use Scan with AI to fill the name and amount, then check them.'],
		done: (f) => (f.receiptCount === 0 && f.receiptsPartial ? null : gt0(f.receiptCount)),
		blocked: (a) => (a.canWriteReceipts ? null : NEED_RECEIPTS),
		note: driveNote,
	},
	{
		id: 'amounts', page: 'folders', title: 'Set missing receipt amounts',
		text: 'Receipts synced from Drive start without an amount, and totals ignore them until you set one.',
		how: ['In Receipts management choose Set missing amounts.', 'Enter each amount and press Save & next, or use Fill all with AI and review the result.'],
		done: (f) => {
			if (num(f.receiptCount) === null || num(f.unsetCount) === null) return null
			if (f.receiptCount === 0) return false
			return f.unsetCount === 0 && f.receiptsPartial ? null : f.unsetCount === 0
		},
		blocked: (a) => (a.canWriteReceipts ? null : NEED_RECEIPTS),
		detail: (f) => (num(f.unsetCount) > 0 ? `${f.unsetCount} receipt${f.unsetCount === 1 ? '' : 's'} still without an amount.` : null),
	},
	{
		id: 'cash', page: 'reimbursement', title: 'Record cash in and a reimbursement',
		text: 'Cash flow is the money received minus the reimbursements paid out.',
		how: ['Open Cash flow.', 'On the Cash in tab choose Add cash in.', 'On the Reimbursement tab choose Add reimbursement and link its receipts.'],
		done: (f) => both(gt0(f.cashInCount), gt0(f.reimbursementCount)),
		blocked: (a) => (a.isAdmin ? null : NEED_ADMIN),
		detail: (f) => (num(f.cashInCount) === null || num(f.reimbursementCount) === null ? null : `Cash in: ${f.cashInCount}. Reimbursements: ${f.reimbursementCount}.`),
	},
	{
		id: 'snapshot', page: 'snapshots', title: 'Take a snapshot',
		text: 'A snapshot saves how the organization looks right now, so you can look back later.',
		how: ['Open Snapshot Management.', 'Choose Create snapshot and give it a name.', 'Use View to see it later. Snapshots are read-only.'],
		done: (f) => gt0(f.snapshotCount),
		blocked: (a) => (a.isAdmin ? null : NEED_ADMIN),
	},
]

// Small how-to guides. `done` is optional: with no `done` there is no tick, only the steps.
export const GUIDES = [
	{ id: 'create-org', page: 'organization', title: 'Create an organization', done: (f) => gt0(f.ownedCount), steps: ['Open Organization.', 'Choose Add organization in "Organizations you own".', 'Type a name and choose Create organization.', 'Press Select on the new organization to work in it.'] },
	{ id: 'join-org', page: 'organization', title: 'Join an organization', done: (f) => gt0(f.joinedCount), detail: (f) => (f.pendingRequests > 0 ? 'Request sent. Waiting for an owner or admin to approve it.' : null), steps: ['Ask an owner or admin for the invite code (Organization > Manage > Invite code).', 'Open Organization and choose Join organization in "Organizations you joined".', 'Paste the code and send the request.', 'Wait for approval. The status shows under "Your join requests".'] },
	{ id: 'invite', page: 'organization', title: 'Invite people', blocked: (a) => (a.isAdmin ? null : NEED_ADMIN), steps: ['Open Organization and choose Manage on your organization.', 'On the Invite code tab copy the code and send it to them. Codes expire.', 'On the Join requests tab approve the request.', 'On the Members tab choose Permissions to decide which teams they can open.'] },
	{ id: 'add-team', page: 'teams', title: 'Add a team', done: (f) => gt0(f.teamCount), blocked: (a) => (a.canWriteTeams ? null : NEED_TEAMS), steps: ['Open Team Management.', 'Choose Add team.', 'Enter the team name and its budget.', 'Choose Save.'] },
	{ id: 'connect-drive', page: 'settings', title: 'Connect Google Drive', done: (f) => (f.driveConnected === null ? null : f.driveConnected === true), steps: ['Open Settings.', 'In the Google card choose Connect Google and approve access.', 'Copy the folder ID from the Drive folder URL (the part after /folders/).', 'Paste it in Team Management > Edit team > Google Drive folder ID.'] },
	{ id: 'add-receipt', page: 'folders', title: 'Add a receipt', note: driveNote, done: (f) => (f.receiptCount === 0 && f.receiptsPartial ? null : gt0(f.receiptCount)), blocked: (a) => (a.canWriteReceipts ? null : NEED_RECEIPTS), steps: ['Open Receipts management and pick a team.', 'Choose Add receipt and choose the file (image, PDF or Excel).', 'Choose Scan with AI, or type the name and amount.', 'Choose Add receipt to save it.'] },
	{ id: 'cash-in', page: 'reimbursement', title: 'Record cash in', done: (f) => gt0(f.cashInCount), blocked: (a) => (a.isAdmin ? null : NEED_ADMIN), steps: ['Open Cash flow and the Cash in tab.', 'Choose Add cash in.', 'Enter the name, source, amount and date. A proof image is optional.', 'Choose Save.'] },
	{ id: 'reimbursement', page: 'reimbursement', title: 'Record a reimbursement', done: (f) => gt0(f.reimbursementCount), blocked: (a) => (a.isAdmin ? null : NEED_ADMIN), steps: ['Open Cash flow and the Reimbursement tab.', 'Choose Add reimbursement.', 'Pick the team, then the receipts involved.', 'Set the status and choose Save.'] },
	{ id: 'snapshot', page: 'snapshots', title: 'Add a snapshot', done: (f) => gt0(f.snapshotCount), blocked: (a) => (a.isAdmin ? null : NEED_ADMIN), steps: ['Open Snapshot Management.', 'Choose Create snapshot and name it.', 'Choose View on it to browse the saved data. Use Exit snapshot to come back.'] },
]

// status: done | optional | unknown | blocked | current | locked
export function computeProgress(facts, access, steps = MAIN_STEPS) {
	let gated = false // an earlier required step is still open, so later ones wait
	return steps.map((step) => {
		const done = step.done(facts)
		const reason = step.blocked?.(access) ?? null
		const base = { id: step.id, reason, detail: step.detail?.(facts) ?? null, note: step.note?.(facts) ?? null }
		if (done === true) return { ...base, status: 'done' }
		if (step.optional) return { ...base, status: done === null ? 'unknown' : 'optional' }
		if (done === null && !reason) return { ...base, status: 'unknown' } // can't tell, so it doesn't hold the next step back
		if (gated && done !== null) return { ...base, status: 'locked' }
		gated = true
		return { ...base, status: reason ? 'blocked' : 'current' }
	})
}

// A small guide's tick: true / false / null (can't tell) / undefined (this guide has no tick)
export const guideState = (guide, facts, access) => ({
	done: guide.done ? guide.done(facts) : undefined,
	reason: guide.blocked?.(access) ?? null,
	detail: guide.detail?.(facts) ?? null,
	note: guide.note?.(facts) ?? null,
})

export const progressSummary = (progress, steps = MAIN_STEPS) => {
	const required = steps.map((s, i) => [s, progress[i]]).filter(([s]) => !s.optional)
	return { done: required.filter(([, p]) => p.status === 'done').length, total: required.length }
}

// ---- tracked task (the floating tracker): which step/guide the user is working on ----
// A stored ref is untrusted (sessionStorage can be edited), so it is only kept when it names a real step or guide.
export const TASK_TYPES = ['step', 'guide']
export function resolveTask(ref) {
	if (!ref || typeof ref !== 'object') return null
	const source = ref.type === 'step' ? MAIN_STEPS : ref.type === 'guide' ? GUIDES : null
	const item = source?.find((s) => s.id === ref.id)
	return item ? { type: ref.type, id: item.id, title: item.title, page: item.page, lines: item.how ?? item.steps } : null
}

// Live view of one tracked task. state: done | open | blocked | waiting | unknown
export function taskView(ref, facts, access) {
	const task = resolveTask(ref)
	if (!task || !facts) return null
	if (task.type === 'guide') {
		const guide = GUIDES.find((g) => g.id === task.id)
		const s = guideState(guide, facts, access)
		const state = s.done === true ? 'done' : s.reason ? 'blocked' : s.done === null ? 'unknown' : 'open' // no tick (undefined) = just steps
		return { task, state, reason: s.reason, detail: s.detail, note: s.note, summary: null, next: null }
	}
	const progress = computeProgress(facts, access)
	const index = MAIN_STEPS.findIndex((s) => s.id === task.id)
	const own = progress[index]
	const state = { done: 'done', optional: 'open', current: 'open', blocked: 'blocked', locked: 'waiting', unknown: 'unknown' }[own.status]
	const nextIndex = progress.findIndex((p) => p.status === 'current')
	const earlier = progress.findIndex((p, i) => i < index && ['current', 'blocked'].includes(p.status))
	return {
		task, state, reason: own.reason, detail: own.detail, note: own.note, summary: progressSummary(progress),
		waitingFor: earlier >= 0 ? MAIN_STEPS[earlier].title : null,
		next: nextIndex >= 0 && nextIndex !== index ? { id: MAIN_STEPS[nextIndex].id, title: MAIN_STEPS[nextIndex].title } : null,
	}
}
