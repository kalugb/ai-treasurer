import { useCallback, useEffect, useRef } from 'react'
import Icon from './Icon'
import TutorialNote from './TutorialNote'
import { Skeleton, SkeletonGroup } from './Skeleton'
import { button } from './button'
import { useSelectedOrganization } from '../hooks/useSelectedOrganization'
import { useOrgAccess } from '../hooks/useOrgAccess'
import { useTutorialFacts } from '../hooks/useTutorialFacts'
import { useTutorialTask, setTrackerOpen, startTask, stopTask } from '../hooks/useTutorialTask'
import { useSnapshotMode } from '../context/snapshotMode'
import { taskView, resolveTask, goToPage } from '../api/tutorial'
import { DATA_CHANGED_EVENT } from '../api/client'

// Floating tutorial tracker (bottom right, every page): the step/guide chosen with "Go there" on the Tutorial page,
// its instructions, and whether it is done yet. Reads the same read-only data as the Tutorial page, only while a task
// is chosen: on start, right after any write the app makes (DATA_CHANGED_EVENT, so it is live), when opened, every POLL_MS while
// open and visible (a safety net), and on page changes (at most once per POLL_MS). When the task turns done the panel opens by itself.
const POLL_MS = 15000
const AFTER_WRITE_MS = 400 // lets a burst of writes settle into one refresh

const STATES = {
	done: ['bg-green-soft text-green', 'Done'],
	open: ['bg-blue-soft text-blue', 'Not done yet'],
	waiting: ['bg-paper text-muted', 'Waiting for an earlier step'],
	blocked: ['bg-brown-soft text-brown', 'Not available to you'],
	unknown: ['bg-brown-soft text-brown', "Couldn't check"],
}

export default function TutorialTracker({ page, goTo }) {
	const task = useTutorialTask()
	const organization = useSelectedOrganization()
	const access = useOrgAccess()
	const { readOnly } = useSnapshotMode()
	const enabled = Boolean(task) && !readOnly
	const { facts, refresh } = useTutorialFacts({ orgId: organization?.id ?? null, isAdmin: access.isAdmin, enabled, keepStale: true })
	const open = Boolean(task?.open)
	const ref = enabled ? resolveTask(task) : null
	const view = ref && facts ? taskView(task, facts, access) : null
	const state = view?.state ?? null

	// pop the panel open the moment the task turns done (not when it was already done at the start)
	const prevState = useRef(null)
	const taskKey = ref ? `${ref.type}:${ref.id}` : null
	useEffect(() => { prevState.current = null }, [taskKey])
	useEffect(() => {
		if (prevState.current && prevState.current !== 'done' && state === 'done') setTrackerOpen(true)
		if (state) prevState.current = state
	}, [state])

	const last = useRef(0)
	const refreshNow = useCallback(() => { last.current = Date.now(); refresh() }, [refresh])
	useEffect(() => { if (enabled) last.current = Date.now() }, [enabled]) // the first fetch happens by itself
	useEffect(() => { if (open) refreshNow() }, [open, refreshNow])
	useEffect(() => {
		if (!open) return undefined
		const id = setInterval(() => { if (document.visibilityState === 'visible') refreshNow() }, POLL_MS)
		return () => clearInterval(id)
	}, [open, refreshNow])
	useEffect(() => { if (enabled && Date.now() - last.current > POLL_MS) refreshNow() }, [page, enabled, refreshNow])
	useEffect(() => {
		if (!enabled) return undefined
		let timer
		const onChange = () => { clearTimeout(timer); timer = setTimeout(refreshNow, AFTER_WRITE_MS) }
		window.addEventListener(DATA_CHANGED_EVENT, onChange)
		return () => { clearTimeout(timer); window.removeEventListener(DATA_CHANGED_EVENT, onChange) }
	}, [enabled, refreshNow])
	useEffect(() => {
		if (!open) return undefined
		const onKey = (event) => { if (event.key === 'Escape') setTrackerOpen(false) }
		window.addEventListener('keydown', onKey)
		return () => window.removeEventListener('keydown', onKey)
	}, [open])

	if (!ref) return null
	const [tone, label] = STATES[state ?? 'unknown']
	const next = view?.next ? resolveTask({ type: 'step', id: view.next.id }) : null

	return (
		<>
			{open && (
				<section className="fixed right-5 bottom-34 z-40 grid max-h-[70vh] w-[min(calc(100vw-2.5rem),340px)] gap-3 overflow-y-auto rounded-[14px] border border-line bg-white p-4 shadow-[0_20px_50px_rgb(28_35_36/18%)]" role="dialog" aria-label="Tutorial progress">
					<div className="flex items-start justify-between gap-3">
						<div className="min-w-0"><p className="text-[10px] font-bold tracking-widest uppercase text-muted">Tutorial</p><h2 className="font-display text-[15px] tracking-[-0.02em] text-ink">{ref.title}</h2></div>
						<button className="rounded-lg px-2 py-1 text-xs font-bold text-blue focus-visible:outline-[3px] focus-visible:outline-blue-ring" type="button" onClick={() => setTrackerOpen(false)} aria-label="Minimize tutorial progress"><Icon name="close" size={14} /></button>
					</div>
					{!view ? (
						<SkeletonGroup label="Checking your progress" className="grid gap-2"><Skeleton className="h-6 w-28 rounded-[20px]" /><Skeleton className="h-3 w-full" /><Skeleton className="h-3 w-5/6" /></SkeletonGroup>
					) : (
						<>
							<span className={`inline-flex w-fit items-center gap-1 rounded-[20px] px-2.5 py-1 text-[11px] font-bold ${tone}`}>{view.state === 'done' && <Icon name="check" size={12} />}{label}</span>
							{view.summary && <div className="grid gap-1"><div className="h-1.5 overflow-hidden rounded-full bg-blue-soft" role="progressbar" aria-valuemin={0} aria-valuemax={view.summary.total} aria-valuenow={view.summary.done} aria-label="Tutorial progress"><div className="h-full rounded-full bg-blue transition-[width] duration-300" style={{ width: `${(view.summary.done / view.summary.total) * 100}%` }} /></div><small className="text-[11px] text-muted">{view.summary.done} of {view.summary.total} steps done</small></div>}
							{view.state === 'done'
								? <p className="text-xs leading-5 text-green">{next || !view.summary ? 'Nice, this one is done. Go to the next step, or close this.' : 'Every step is done. Nice work.'}</p>
								: <ol className="grid list-decimal gap-1 pl-4 text-xs leading-5 text-ink">{ref.lines.map((line) => <li key={line}>{line}</li>)}</ol>}
							{view.note && view.state !== 'done' && <TutorialNote note={view.note} onLink={(link) => { const guide = resolveTask(link); if (!guide) return; startTask(guide.type, guide.id); setTrackerOpen(true); goToPage(goTo, guide.page) }} />}
							{view.waitingFor && view.state === 'waiting' && <p className="text-xs font-bold text-brown">Finish "{view.waitingFor}" first.</p>}
							{view.detail && <p className="text-xs font-bold text-brown">{view.detail}</p>}
							{view.reason && view.state !== 'done' && <p className="text-xs font-bold text-brown">{view.reason}</p>}
						</>
					)}
					<div className="flex flex-wrap items-center gap-2">
						{state === 'done' ? (
							<>
								{next && <button className={button.primary} type="button" onClick={() => { startTask('step', next.id); goToPage(goTo, next.page) }}>Next: {next.title} <Icon name="arrow" size={15} /></button>}
								<button className={next ? button.secondary : button.primary} type="button" onClick={stopTask}>Close</button>
							</>
						) : (
							<>
								<button className={button.primary} type="button" onClick={() => goToPage(goTo, ref.page)}>Go to page <Icon name="arrow" size={15} /></button>
								<button className={button.secondary} type="button" onClick={refreshNow}><Icon name="sync" size={15} /> Refresh</button>
								<button className="ml-auto text-xs font-bold text-muted underline-offset-2 hover:text-blue hover:underline focus-visible:outline-[3px] focus-visible:outline-blue-ring" type="button" onClick={stopTask}>Stop tracking</button>
							</>
						)}
					</div>
				</section>
			)}
			<button
				className="fixed right-5 bottom-20 z-40 grid size-12 place-items-center rounded-full border border-line bg-blue text-white shadow-lg transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-[3px] focus-visible:outline-blue-ring focus-visible:outline-offset-2"
				type="button" aria-expanded={open} aria-label={`Tutorial progress: ${ref.title}${state === 'done' ? ' (done)' : ''}`}
				onClick={() => setTrackerOpen(!open)}
			>
				<Icon name="insight" size={20} />
				{state === 'done' && <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-green text-white ring-2 ring-white" aria-hidden="true"><Icon name="check" size={12} /></span>}
			</button>
		</>
	)
}
