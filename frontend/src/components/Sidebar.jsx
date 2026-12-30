import { useCallback, useEffect, useRef, useState } from 'react'
import Icon from './Icon'
import { navGroups } from '../api/mockData'
import { useSelectedOrganization } from '../hooks/useSelectedOrganization'
import { useCurrentUser, userInitials } from '../hooks/useCurrentUser'
import { useAuth } from '../context/auth'
import Modal from './Modal'
import { button } from './button'
import { TOUR_OPENED_EVENT, TOUR_CLOSED_EVENT } from '../hooks/useOnboardingTour'

const navFocus = 'focus-visible:outline-[3px] focus-visible:outline-blue-ring focus-visible:outline-offset-2'

export default function Sidebar({ page, setPage }) {
	const organization = useSelectedOrganization()
	const user = useCurrentUser()
	const { logout } = useAuth()
	const userName = user?.displayName || user?.email || (user ? 'Set your name in Settings' : '')
	const [pinned, setPinned] = useState(() => {
		// start with the group of the page you are on open, so the nav isn't all shut
		const active = navGroups.find((group) => group.items.some((item) => item.id === page))
		return active ? { [active.label]: true } : {}
	}) // groups opened by click
	const [confirmLogout, setConfirmLogout] = useState(false)
	const pinnedBeforeTour = useRef(null)
	const navRef = useRef(null)
	const [edges, setEdges] = useState({ top: false, bottom: false }) // is there more nav above / below the visible part
	const updateEdges = useCallback(() => {
		const el = navRef.current
		if (!el) return
		const top = el.scrollTop > 2
		const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 2
		setEdges((e) => (e.top === top && e.bottom === bottom ? e : { top, bottom }))
	}, [])
	useEffect(() => {
		// groups opening/closing and window resizes change what fits; watch the nav and each group (fires once on start too)
		const el = navRef.current
		if (!el) return
		const observer = new ResizeObserver(updateEdges)
		observer.observe(el)
		for (const child of el.children) observer.observe(child)
		return () => observer.disconnect()
	}, [updateEdges])
	useEffect(() => {
		// the onboarding tour needs every nav item visible; the groups go back to how they were when it ends
		const open = () => {
			setPinned((p) => { pinnedBeforeTour.current ??= p; return Object.fromEntries(navGroups.map((g) => [g.label, true])) })
		}
		const close = () => {
			if (pinnedBeforeTour.current) setPinned(pinnedBeforeTour.current)
			pinnedBeforeTour.current = null
		}
		window.addEventListener(TOUR_OPENED_EVENT, open)
		window.addEventListener(TOUR_CLOSED_EVENT, close)
		return () => { window.removeEventListener(TOUR_OPENED_EVENT, open); window.removeEventListener(TOUR_CLOSED_EVENT, close) }
	}, [])
	return (
		<div className="sticky top-0 h-svh w-(--sidebar-width) max-w-[50%] min-w-55 shrink-0 max-[560px]:w-14.5 max-[560px]:min-w-14.5">
			<aside className="flex h-full w-full flex-col overflow-hidden border-r border-line bg-sidebar pt-7 pr-3.5 pb-4.5 pl-3.5 transition-[width] duration-150 ease-out max-[560px]:px-2">
				<div className="flex shrink-0 items-center gap-2.5 px-2.5 pb-8 font-display text-base font-extrabold whitespace-nowrap text-ink max-[560px]:px-1.5 max-[560px]:pb-7">
					<span className="grid size-7.5 shrink-0 place-items-center rounded-[9px] bg-blue text-white"><Icon name="brand" size={17} /></span>
					<span className="shrink-0 max-[560px]:hidden">AI Treasurer</span>
				</div>

				<div className="relative -mx-1 min-h-0 flex-1">
				<nav ref={navRef} onScroll={updateEdges} aria-label="Main navigation" className="grid h-full content-start overflow-y-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
					{navGroups.map((group) => {
						const isOpen = !!pinned[group.label]
						return (
							<div className="mb-2 grid gap-1 max-[560px]:mb-3" key={group.label}>
								<button
									className={`flex w-full items-center justify-between rounded-[9px] border-0 px-3 py-2 text-left text-[10px] font-bold tracking-[0.12em] uppercase text-muted hover:text-blue max-[560px]:hidden ${navFocus}`}
									aria-expanded={isOpen}
									onClick={() => setPinned((p) => ({ ...p, [group.label]: !p[group.label] }))}
								>
									{group.label}
									<span className={`transition-transform duration-200 ${isOpen ? 'rotate-90' : ''}`}><Icon name="chevron" size={12} /></span>
								</button>
								<div className={`grid transition-[grid-template-rows] duration-200 ease-out max-[560px]:grid-rows-[1fr] ${isOpen ? 'grid-rows-[1fr]' : 'invisible grid-rows-[0fr] max-[560px]:visible'}`}>
									<div className="grid min-h-0 gap-1 overflow-hidden">
										{group.items.map((item) => (
											<button
												key={item.id}
												data-tour={item.id}
												className={`flex min-h-10 w-full items-center gap-3 rounded-[9px] border-0 px-3 text-left text-[14px] whitespace-nowrap text-muted transition-colors duration-200 ease-out hover:bg-blue-soft hover:text-blue max-[560px]:justify-center max-[560px]:px-0 ${navFocus} ${page === item.id ? 'bg-blue-soft text-blue' : ''}`}
												onClick={() => setPage(item.id)}
											>
												<Icon name={item.icon} size={16} />
												<span className="shrink-0 max-[560px]:hidden">{item.label}</span>
											</button>
										))}
									</div>
								</div>
							</div>
						)
					})}
				</nav>
				<div aria-hidden="true" className={`pointer-events-none absolute inset-x-0 top-0 h-8 bg-linear-to-b from-sidebar to-transparent transition-opacity duration-200 ${edges.top ? 'opacity-100' : 'opacity-0'}`} />
				<div aria-hidden="true" className={`pointer-events-none absolute inset-x-0 bottom-0 flex h-10 items-end justify-center bg-linear-to-t from-sidebar to-transparent pb-0.5 text-muted transition-opacity duration-200 ${edges.bottom ? 'opacity-100' : 'opacity-0'}`}><span className="rotate-90"><Icon name="chevron" size={12} /></span></div>
			</div>

				<div className="mt-auto grid shrink-0 gap-3 border-t border-line pt-3">
					<div className="grid gap-1.5 px-2 max-[560px]:hidden">
						<span className="px-1 text-[10px] font-bold tracking-[0.12em] uppercase text-muted">Organization</span>
						<div className="flex items-center gap-2 rounded-lg border border-line bg-white px-2.5 py-2">
							<span className="grid size-6 shrink-0 place-items-center rounded-md bg-blue-soft text-blue"><Icon name="grid" size={12} /></span>
							<span className="truncate text-[13px] font-bold text-ink" title={organization?.orgName ?? organization?.name ?? ""}>{organization?.orgName ?? organization?.name ?? "No organization"}</span>
						</div>
					</div>
					<div className="flex min-w-0 items-center gap-2.5 px-2 max-[560px]:flex-col max-[560px]:justify-center max-[560px]:px-0">
						<div className="grid size-8 shrink-0 place-items-center rounded-full bg-brown-soft text-[11px] font-bold text-brown" aria-hidden="true">{user ? userInitials(user) : ''}</div>
						<div className="overflow-hidden whitespace-nowrap max-[560px]:hidden">
							<strong className="block overflow-hidden text-xs text-ellipsis" title={userName}>{userName}</strong>
							<small className="mt-0.75 block overflow-hidden text-[11px] text-ellipsis text-muted" title={user?.displayName && user?.email ? user.email : undefined}>{user?.displayName && user?.email ? user.email : 'Personal workspace'}</small>
						</div>
						<button className="ml-auto grid size-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-blue-soft hover:text-blue focus-visible:outline-[3px] focus-visible:outline-blue-ring max-[560px]:ml-0" aria-label="Sign out" title="Sign out" onClick={() => setConfirmLogout(true)}><Icon name="logout" size={16} /></button>
					</div>
				</div>
			</aside>
			<Modal
				isOpen={confirmLogout}
				onClose={() => setConfirmLogout(false)}
				title="Sign out?"
				footer={<>
					<button className={button.secondary} type="button" onClick={() => setConfirmLogout(false)}>Cancel</button>
					<button className={button.danger} type="button" onClick={logout}><Icon name="logout" size={16} /> Sign out</button>
				</>}
			>
				<p className="text-[13px] leading-[1.55] text-muted">You will need to sign in again to get back to your treasurer workspace.</p>
			</Modal>
			<button
				className="absolute top-1/2 -right-2.25 z-2 grid w-4.5 -translate-y-1/2 cursor-col-resize place-items-center border-0 bg-transparent p-0 focus:outline-none focus-visible:[&>span]:outline-[3px] focus-visible:[&>span]:outline-blue-ring focus-visible:[&>span]:outline-offset-2 max-[560px]:hidden"
				aria-label="Drag to resize navigation"
				onPointerDown={() => { window.__resizing = true }}
			>
				<span className="grid size-7 place-items-center rounded-full border border-line bg-sidebar text-muted shadow-sm transition-colors hover:border-blue hover:bg-blue-soft hover:text-blue">
					<Icon name="resize" size={14} />
				</span>
			</button>
		</div>
	)
}
