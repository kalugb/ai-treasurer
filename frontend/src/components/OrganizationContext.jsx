import { useEffect, useRef, useState } from 'react'
import Icon from './Icon'
import { button } from './button'
import { useAuth } from '../context/auth'
import { useToast } from '../context/toast'
import { organizationAPI } from '../api/organization'
import { orgsAPI } from '../api/orgs'
import { selectOrganization } from '../hooks/useSelectedOrganization'

export function OrganizationContext({ organization, onGoToOrganization }) {
	const label = organization?.orgName ?? organization?.name ?? null
	return (
		<div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-line bg-white p-4">
			<div className="flex min-w-0 items-center gap-3">
				<span className="grid size-8 shrink-0 place-items-center rounded-lg bg-blue-soft text-blue"><Icon name="grid" size={16} /></span>
				{organization && label ? (
					<span className="grid gap-0.5">
						<span className="text-[11px] font-bold tracking-widest uppercase text-muted">Selected organization</span>
						<strong className="text-[13px] text-ink">{label}</strong>
					</span>
				) : (
					<span className="text-sm text-muted">Choose an organization to view this page.</span>
				)}
			</div>
			<button className={button.secondary} type="button" onClick={onGoToOrganization}>Change Organization</button>
		</div>
	)
}

// The no-org empty state on org-dependent pages. Lists the user's organizations for a
// one-click quick select (no page switch); the CTA still routes to the Organization page
// for creating/joining. Props are optional so existing call sites keep working.
export function OrganizationRequiredEmptyState({ onGoToOrganization }) {
	const { push } = useToast()
	const userKey = useAuth().user?.userKey
	const [orgs, setOrgs] = useState(null) // null = loading, [] = none exist
	const fetchedFor = useRef(null)

	useEffect(() => {
		if (!userKey || fetchedFor.current === userKey) return undefined
		fetchedFor.current = userKey
		let cancelled = false
		organizationAPI.getOrganization(userKey)
			.then((res) => {
				if (cancelled) return
				const items = Array.isArray(res)
					? res.map((org) => ({
						id: org?.id ?? org?._id ?? null,
						orgName: org?.orgName ?? org?.org_name ?? org?.name ?? null,
						createdAt: org?.createdAt ?? org?.created_at ?? null,
						ownerId: org?.ownerId ?? org?.owner_id ?? userKey,
					})).filter((o) => o.orgName && o.id)
					: []
				setOrgs(items)
			})
			.catch(() => { if (!cancelled) setOrgs([]) })
		return () => { cancelled = true }
	}, [userKey])

	const select = (org) => {
		selectOrganization(org)
		orgsAPI.setActive(org.id).catch(() => {}) // best effort, same as the Organization page
		push(`Organization ${org.orgName} selected.`, 'success')
	}

	return (
		<section className="grid min-h-80 place-items-center rounded-[14px] border border-line bg-white p-8 text-center">
			<div className="w-full max-w-md">
				<span className="mx-auto grid size-14 place-items-center rounded-2xl bg-blue-soft text-blue"><Icon name="grid" size={24} /></span>
				<h2 className="mt-5 font-display text-[20px] tracking-[-0.03em]">Create and choose an organization first</h2>
				<p className="mt-2 text-[13px] leading-6 text-muted">Organizations keep your financial data separate. Create one, then select it to continue.</p>

				{orgs && orgs.length > 0 && (
					<div className="mt-6 grid gap-2 text-left">
						<p className="text-center text-[11px] font-bold tracking-widest uppercase text-muted">Your organizations</p>
						{orgs.slice(0, 6).map((org) => (
							<button
								key={org.id}
								type="button"
								onClick={() => select(org)}
								className="flex items-center gap-3 rounded-lg border border-line bg-paper px-4 py-3 text-left transition hover:border-blue hover:bg-blue-soft/40 focus-visible:outline-[3px] focus-visible:outline-blue-ring"
							>
								<span className="grid size-8 shrink-0 place-items-center rounded-lg bg-blue-soft text-blue"><Icon name="grid" size={16} /></span>
								<span className="min-w-0 flex-1 truncate text-[13px] font-bold text-ink">{org.orgName}</span>
								<span className="text-[11px] font-bold text-blue">Select</span>
							</button>
						))}
						{orgs.length > 6 && <p className="text-center text-xs text-muted">+ {orgs.length - 6} more in Organizations</p>}
					</div>
				)}

				{onGoToOrganization && (
					<button className={`${button.primary} mt-6`} type="button" onClick={onGoToOrganization}><Icon name="grid" size={16} /> Go to Organizations</button>
				)}
			</div>
		</section>
	)
}
