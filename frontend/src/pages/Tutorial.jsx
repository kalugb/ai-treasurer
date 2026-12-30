import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import TutorialNote from '../components/TutorialNote'
import { Skeleton, SkeletonGroup } from '../components/Skeleton'
import { button } from '../components/button'
import { useSelectedOrganization } from '../hooks/useSelectedOrganization'
import { useOrgAccess } from '../hooks/useOrgAccess'
import { useTutorialFacts } from '../hooks/useTutorialFacts'
import { useSnapshotMode } from '../context/snapshotMode'
import { MAIN_STEPS, GUIDES, computeProgress, progressSummary, guideState, goToPage, resolveTask } from '../api/tutorial'
import { startTask } from '../hooks/useTutorialTask'

// Go there: remember the task (the floating tracker follows it on every page), then open its page
const begin = (goTo, type, item) => { startTask(type, item.id); goToPage(goTo, item.page) }
const openLinked = (goTo, link) => { const guide = resolveTask(link); if (guide) begin(goTo, guide.type, guide) }

const panel = 'rounded-[14px] border border-line bg-white p-5.5 max-[560px]:p-4'
const chip = 'inline-flex shrink-0 items-center gap-1 rounded-[20px] px-2.5 py-1 text-[11px] font-bold'
const CHIPS = {
	done: ['bg-green-soft text-green', 'Done'],
	current: ['bg-blue text-white', 'Do this next'],
	locked: ['bg-paper text-muted', 'Waiting for an earlier step'],
	blocked: ['bg-brown-soft text-brown', 'Not available to you'],
	unknown: ['bg-brown-soft text-brown', "Couldn't check"],
	optional: ['bg-paper text-muted', 'Optional'],
}

function Chip({ status }) {
	const [tone, label] = CHIPS[status]
	return <span className={`${chip} ${tone}`}>{status === 'done' && <Icon name="check" size={12} />}{label}</span>
}

function MainStep({ step, index, result, goTo }) {
	const status = result?.status
	return (
		<li className={`grid gap-3 rounded-xl border p-4 ${status === 'current' ? 'border-blue bg-blue-soft/30' : 'border-line bg-white'}`}>
			<div className="flex flex-wrap items-start gap-3">
				<span className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold ${status === 'done' ? 'bg-green text-white' : 'bg-paper text-muted'}`}>{status === 'done' ? <Icon name="check" size={14} /> : index + 1}</span>
				<div className="min-w-0 flex-1">
					<h3 className="font-display text-[15px] tracking-[-0.02em] text-ink">{step.title}</h3>
					<p className="mt-1 text-xs leading-5 text-muted">{step.text}</p>
				</div>
				<Chip status={status} />
			</div>
			{status !== 'done' && (
				<ol className="ml-10 grid list-decimal gap-1 pl-4 text-xs leading-5 text-ink">
					{step.how.map((line) => <li key={line}>{line}</li>)}
				</ol>
			)}
			{result?.note && status !== 'done' && <div className="ml-10"><TutorialNote note={result.note} onLink={(link) => openLinked(goTo, link)} /></div>}
			{result?.detail && <p className="ml-10 text-xs font-bold text-brown">{result.detail}</p>}
			{result?.reason && status !== 'done' && <p className="ml-10 text-xs font-bold text-brown">{result.reason}</p>}
			{status !== 'blocked' && status !== 'locked' && (
				<div className="ml-10"><button className={status === 'current' ? button.primary : button.secondary} type="button" onClick={() => begin(goTo, 'step', step)}>{status === 'done' ? 'Open' : 'Go there'} <Icon name="arrow" size={15} /></button></div>
			)}
		</li>
	)
}

function Guide({ guide, facts, access, loading, goTo }) {
	const state = facts ? guideState(guide, facts, access) : { done: undefined, reason: null, detail: null, note: null }
	const ticked = state.done === true
	return (
		<details className="group rounded-xl border border-line bg-white open:bg-paper/40">
			<summary className="flex cursor-pointer list-none items-center gap-3 p-4 focus-visible:outline-[3px] focus-visible:outline-blue-ring">
				<span className={`grid size-6 shrink-0 place-items-center rounded-full ${ticked ? 'bg-green text-white' : 'border border-line text-transparent'}`} aria-hidden="true"><Icon name="check" size={13} /></span>
				<strong className="flex-1 text-[14px] text-ink">{guide.title}</strong>
				{loading && guide.done ? <Skeleton className="h-5 w-16 rounded-[20px]" /> : state.done === true ? <span className={`${chip} bg-green-soft text-green`}>Done</span> : state.done === null ? <span className={`${chip} bg-brown-soft text-brown`}>Couldn't check</span> : null}
				<span className="transition-transform duration-200 group-open:rotate-90"><Icon name="chevron" size={14} /></span>
			</summary>
			<div className="grid gap-3 px-4 pb-4 pl-13">
				<ol className="grid list-decimal gap-1 pl-4 text-xs leading-5 text-ink">{guide.steps.map((line) => <li key={line}>{line}</li>)}</ol>
				{state.note && !ticked && <TutorialNote note={state.note} onLink={(link) => openLinked(goTo, link)} />}
				{state.detail && <p className="text-xs font-bold text-brown">{state.detail}</p>}
				{state.reason && <p className="text-xs font-bold text-brown">{state.reason}</p>}
				<div><button className={button.secondary} type="button" onClick={() => begin(goTo, 'guide', guide)}>Go there <Icon name="arrow" size={15} /></button></div>
			</div>
		</details>
	)
}

export default function Tutorial({ goTo }) {
	const organization = useSelectedOrganization()
	const access = useOrgAccess()
	const { readOnly } = useSnapshotMode()
	const orgId = organization?.id ?? null
	// the role only decides which requests are worth making; give up waiting for it after a few seconds
	const [waited, setWaited] = useState(false)
	useEffect(() => { const t = setTimeout(() => setWaited(true), 4000); return () => clearTimeout(t) }, [])
	const enabled = !readOnly && (!orgId || access.loaded || waited)
	const { facts, loading, refresh } = useTutorialFacts({ orgId, isAdmin: access.isAdmin, enabled })
	const busy = !facts // loading, or waiting for the role before asking
	const progress = facts ? computeProgress(facts, access) : null
	const summary = progress ? progressSummary(progress) : null

	return (
		<>
			<header className="mb-9 flex items-end justify-between gap-6 max-[820px]:flex-col max-[820px]:items-start">
				<div>
					<button className="mb-3 inline-flex items-center gap-1 text-xs font-bold text-blue hover:underline" type="button" onClick={() => goToPage(goTo, 'settings')}>&larr; Settings</button>
					<h1 className="font-display text-[clamp(28px,3vw,42px)] leading-[1.08] tracking-tighter text-ink">Tutorial</h1>
					<p className="mt-3 max-w-xl text-[13px] leading-6 text-muted">Follow the steps to start tracking receipts from scratch. The status updates from your real data{organization ? ` in ${organization.orgName ?? organization.name}` : ''} when you open this page or press Refresh.</p>
				</div>
				{!readOnly && <button className={button.secondary} type="button" onClick={refresh} disabled={busy || loading}><Icon name="sync" size={15} /> {!busy && loading ? 'Updating…' : 'Refresh'}</button>}
			</header>

			{readOnly ? (
				<div className={`${panel} grid min-h-40 place-items-center text-center text-[13px] text-muted`}>The tutorial status uses live data. Exit the snapshot to see it.</div>
			) : (
				<div className="grid gap-5">
					{!orgId && <p className="rounded-lg bg-brown-soft px-3.5 py-2.5 text-xs font-bold text-brown" role="status">No organization is selected yet, so the steps after the first can't be checked. Start with step 1.</p>}
					<section className={panel} aria-labelledby="tutorial-main">
						<div className="mb-4 flex flex-wrap items-end justify-between gap-3">
							<div><h2 id="tutorial-main" className="font-display text-[17px] tracking-[-0.03em]">Start tracking receipts from scratch</h2><p className="mt-1.5 text-[13px] leading-[1.55] text-muted">Seven steps, in order. The Google Drive step is optional.</p></div>
							{busy ? <Skeleton className="h-6 w-28 rounded-[20px]" /> : summary && <span className="rounded-[20px] bg-blue-soft px-2.25 py-1.5 text-[11px] font-bold text-blue">{summary.done} of {summary.total} done</span>}
						</div>
						{summary && <div className="mb-4 h-2 overflow-hidden rounded-full bg-blue-soft" role="progressbar" aria-valuemin={0} aria-valuemax={summary.total} aria-valuenow={summary.done} aria-label="Tutorial progress"><div className="h-full rounded-full bg-blue transition-[width] duration-300" style={{ width: `${(summary.done / summary.total) * 100}%` }} /></div>}
						{busy ? (
							<SkeletonGroup label="Loading your progress" className="grid gap-3">{MAIN_STEPS.map((s) => <Skeleton key={s.id} className="h-20 w-full rounded-xl" />)}</SkeletonGroup>
						) : (
							<ol className="grid gap-3">{MAIN_STEPS.map((step, i) => <MainStep key={step.id} step={step} index={i} result={progress[i]} goTo={goTo} />)}</ol>
						)}
					</section>

					<section className={panel} aria-labelledby="tutorial-guides">
						<div className="mb-4"><h2 id="tutorial-guides" className="font-display text-[17px] tracking-[-0.03em]">Quick guides</h2><p className="mt-1.5 text-[13px] leading-[1.55] text-muted">Short how-tos for one task. A tick means you have already done it.</p></div>
						<div className="grid gap-2.5">{GUIDES.map((guide) => <Guide key={guide.id} guide={guide} facts={facts} access={access} loading={busy} goTo={goTo} />)}</div>
					</section>
				</div>
			)}
		</>
	)
}
