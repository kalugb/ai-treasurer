import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { button } from './button'
import { usersAPI } from '../api/users'
import { useCurrentUser, dispatchUserChange } from '../hooks/useCurrentUser'
import { useSnapshotMode } from '../context/snapshotMode'
import { TOUR_START_EVENT, TOUR_OPENED_EVENT, TOUR_CLOSED_EVENT, TOOLTIP, buildSteps, shouldAutoOpen, startTour, placeTooltip } from '../hooks/useOnboardingTour'

const PAD = 6 // space between the highlighted button and its ring
const MAX_SETTLE_FRAMES = 40 // about 0.65s: the longest we wait for the sidebar's group animation to stop moving

const steps = buildSteps() // the sidebar is static, so the steps are too

const toRect = (r) => ({ top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height })

// First-visit spotlight over the sidebar. Opens once per account (settings.onboardingDone) and again from Settings.
export default function OnboardingTour() {
	const user = useCurrentUser()
	const { readOnly } = useSnapshotMode()
	const [open, setOpen] = useState(false)
	const [index, setIndex] = useState(0)
	const [rect, setRect] = useState(null)
	const direction = useRef(1)
	const autoStarted = useRef(false)
	const nextButton = useRef(null)
	const step = steps[index]

	useEffect(() => {
		const onStart = () => {
			direction.current = 1
			setIndex(0)
			setRect(null)
			setOpen(true)
			window.dispatchEvent(new Event(TOUR_OPENED_EVENT)) // the sidebar opens every group
		}
		window.addEventListener(TOUR_START_EVENT, onStart)
		return () => window.removeEventListener(TOUR_START_EVENT, onStart)
	}, [])

	// once per mount, so a replay or a profile refresh can't re-arm it
	useEffect(() => {
		if (autoStarted.current || !shouldAutoOpen(user, readOnly)) return
		autoStarted.current = true
		startTour()
	}, [user, readOnly])

	const close = useCallback(async () => {
		setOpen(false)
		window.dispatchEvent(new Event(TOUR_CLOSED_EVENT))
		if (user?.settings?.onboardingDone !== false) return // a replay doesn't write anything
		try {
			dispatchUserChange(await usersAPI.updateMe({ settings: { onboardingDone: true } }))
		} catch (error) {
			console.error('Could not save that the tour was seen:', error) // it will simply show again next visit
		}
	}, [user])

	const go = useCallback((by) => {
		direction.current = by
		const next = index + by
		if (next < 0) return
		if (next >= steps.length) close()
		else setIndex(next)
	}, [index, close])

	// find the step's button, wait for it to stop moving (the groups animate open), then measure it
	useEffect(() => {
		if (!open || !step) return
		const target = document.querySelector(`[data-tour="${CSS.escape(step.id)}"]`)
		let frame
		if (!target) { // not on screen: skip it in the direction we were travelling
			frame = requestAnimationFrame(() => { if (direction.current < 0 && index === 0) close(); else go(direction.current) })
			return () => cancelAnimationFrame(frame)
		}
		target.scrollIntoView({ block: 'nearest' })
		let last = ''
		let stable = 0
		let frames = 0
		const settle = () => {
			const r = target.getBoundingClientRect()
			const key = `${r.top}|${r.left}|${r.width}|${r.height}`
			stable = key === last ? stable + 1 : 0
			last = key
			frames += 1
			if (stable >= 2 || frames >= MAX_SETTLE_FRAMES) setRect(toRect(r))
			else frame = requestAnimationFrame(settle)
		}
		frame = requestAnimationFrame(settle)
		const remeasure = () => setRect(toRect(target.getBoundingClientRect()))
		window.addEventListener('resize', remeasure)
		window.addEventListener('scroll', remeasure, true)
		return () => {
			cancelAnimationFrame(frame)
			window.removeEventListener('resize', remeasure)
			window.removeEventListener('scroll', remeasure, true)
		}
	}, [open, index, step, go, close])

	useEffect(() => {
		if (!open) return
		const onKey = (event) => {
			if (event.key === 'Escape') close()
			else if (event.key === 'ArrowRight' || (event.key === 'Enter' && event.target.tagName !== 'BUTTON')) go(1)
			else if (event.key === 'ArrowLeft') go(-1)
			else return
			event.preventDefault()
		}
		window.addEventListener('keydown', onKey)
		return () => window.removeEventListener('keydown', onKey)
	}, [open, go, close])

	useEffect(() => { if (open && rect) nextButton.current?.focus() }, [open, index, rect])

	if (!open || !step) return null
	const vw = window.innerWidth
	const vh = window.innerHeight
	const spot = rect && { top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }
	const dim = 'fixed bg-black/55'
	const tip = rect && placeTooltip(rect, { width: vw, height: vh })
	const last = index === steps.length - 1

	return createPortal(
		<div className="fixed inset-0 z-[60]">
			{spot ? (
				<>
					<div className={dim} style={{ top: 0, left: 0, width: vw, height: Math.max(0, spot.top) }} />
					<div className={dim} style={{ top: spot.top + spot.height, left: 0, width: vw, height: Math.max(0, vh - spot.top - spot.height) }} />
					<div className={dim} style={{ top: spot.top, left: 0, width: Math.max(0, spot.left), height: spot.height }} />
					<div className={dim} style={{ top: spot.top, left: spot.left + spot.width, width: Math.max(0, vw - spot.left - spot.width), height: spot.height }} />
					<div className="pointer-events-none fixed rounded-xl ring-4 ring-white/80" style={spot} />
				</>
			) : <div className={`${dim} inset-0`} />}
			{tip && (
				<div
					role="dialog"
					aria-modal="true"
					aria-label={`Tour: ${step.label}`}
					className="fixed grid content-start gap-2.5 rounded-[14px] border border-line bg-white p-4.5 shadow-xl"
					style={{ top: tip.top, left: tip.left, width: TOOLTIP.width, minHeight: TOOLTIP.height - 40 }}
				>
					<p className="text-[10px] font-bold tracking-[0.12em] uppercase text-muted">Step {index + 1} of {steps.length}</p>
					<h2 className="font-display text-[17px] tracking-[-0.03em] text-ink">{step.label}</h2>
					<p className="text-[13px] leading-[1.55] text-muted">{step.tip}</p>
					<div className="mt-1.5 flex items-center gap-2">
						<button type="button" className="mr-auto text-xs text-muted underline-offset-2 hover:text-blue hover:underline" onClick={close}>Skip</button>
						{index > 0 && <button type="button" className={button.secondary} onClick={() => go(-1)}>Back</button>}
						<button type="button" ref={nextButton} className={button.primary} onClick={() => go(1)}>{last ? 'Done' : 'Next'}</button>
					</div>
				</div>
			)}
		</div>,
		document.body,
	)
}
