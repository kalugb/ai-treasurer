import { useCallback, useEffect, useState } from 'react'
import { organizationAPI } from '../api/organization'
import { teamsAPI } from '../api/teams'
import { usersAPI } from '../api/users'
import { orgsAPI } from '../api/orgs'
import { cashInAPI } from '../api/cashin'
import { snapshotsAPI } from '../api/snapshots'
import { fetchReceipts, isUnset } from '../api/receipts'
import { MAX_TEAMS_CHECKED } from '../api/tutorial'

// What the Tutorial page knows about the user's progress. Read-only GETs through the normal client (the server checks
// the session and membership on every one), one batch per open/refresh, no polling. A request that fails gives null
// ("couldn't check"), never a made-up 0. `enabled` false (snapshot mode, access not loaded yet) makes no request at all.
const pick = (result, fn) => (result.status === 'fulfilled' ? fn(result.value) : null)
const list = (v) => (Array.isArray(v) ? v : null)

export async function loadFacts({ orgId, isAdmin }) {
	const [orgs, drive, mine, teams, cash, snaps] = await Promise.allSettled([
		organizationAPI.getOrganization(),
		usersAPI.driveStatus(),
		orgsAPI.myRequests(),
		orgId ? teamsAPI.getTeams(orgId) : Promise.resolve([]),
		orgId ? cashInAPI.cashflow(orgId, undefined, 1, 0) : Promise.resolve({ cashInCount: 0, reimbursementCount: 0 }),
		orgId && isAdmin ? snapshotsAPI.list(orgId) : orgId ? Promise.reject(new Error('not allowed')) : Promise.resolve([]), // members can't list snapshots: don't ask
	])
	const orgList = pick(orgs, list)
	const teamList = pick(teams, list)

	// receipts of the first few teams only; the answer says so when more teams exist
	let receiptCount = orgId ? null : 0
	let unsetCount = orgId ? null : 0
	const receiptsPartial = (teamList?.length ?? 0) > MAX_TEAMS_CHECKED
	if (orgId && teamList) {
		const settled = await Promise.allSettled(teamList.slice(0, MAX_TEAMS_CHECKED).map((t) => fetchReceipts(t.id)))
		if (settled.every((r) => r.status === 'fulfilled')) {
			const all = settled.flatMap((r) => r.value)
			receiptCount = all.length
			unsetCount = all.filter(isUnset).length
		}
	}

	return {
		orgCount: orgList ? orgList.length : null,
		ownedCount: orgList ? orgList.filter((o) => o.role === 'owner').length : null,
		joinedCount: orgList ? orgList.filter((o) => o.role !== 'owner').length : null,
		teamCount: teamList ? teamList.length : null,
		foldersLinked: teamList ? teamList.filter((t) => t.googleDriveFolderId).length : null,
		driveConnected: pick(drive, (d) => d?.connected === true),
		pendingRequests: pick(mine, (r) => (Array.isArray(r) ? r.filter((x) => x.status === 'pending').length : null)),
		receiptCount, unsetCount, receiptsPartial,
		cashInCount: pick(cash, (c) => (Number.isFinite(c?.cashInCount) ? c.cashInCount : null)),
		reimbursementCount: pick(cash, (c) => (Number.isFinite(c?.reimbursementCount) ? c.reimbursementCount : null)),
		snapshotCount: pick(snaps, (s) => (Array.isArray(s) ? s.length : null)),
	}
}

// Last answer per org + role, kept in memory only (nothing is written to storage). Opening the page shows it at once while a
// fresh batch loads in the background, so the page never starts from a blank skeleton after the first visit.
// shortcut: lost on reload and per tab, so the first visit after a reload still waits once; move to a server cache if that matters.
const lastFacts = new Map()

export function useTutorialFacts({ orgId, isAdmin, enabled }) {
	const [version, setVersion] = useState(0)
	const [loaded, setLoaded] = useState({ key: null, scope: null, facts: null })
	const scope = `${orgId}|${isAdmin}`
	const key = `${scope}|${version}`
	useEffect(() => {
		if (!enabled) return undefined
		let cancelled = false
		loadFacts({ orgId, isAdmin }).then((facts) => { lastFacts.set(scope, facts); if (!cancelled) setLoaded({ key, scope, facts }) })
		return () => { cancelled = true }
	}, [enabled, orgId, isAdmin, key, scope])
	const refresh = useCallback(() => setVersion((v) => v + 1), [])
	const fresh = loaded.key === key
	return { facts: fresh ? loaded.facts : enabled ? lastFacts.get(scope) ?? null : null, loading: enabled && !fresh, refresh }
}
