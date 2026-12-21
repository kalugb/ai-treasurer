import { useEffect, useId, useRef, useState } from 'react'
import Icon from './Icon'
import { hasHelp, unmetSteps } from './explain'

const HIDE_DELAY_MS = 150 // long enough to move the pointer from the badge onto the panel

// A button that, while disabled, grows a "?" badge explaining why and what to do.
//   why          one sentence on the disabled state
//   what         what the user should do to unlock it
//   requirements [{ met, label, fix }] checklist for buttons with several conditions
//   label        the button's name, for the badge's accessible label
// Everything else (className, onClick, title...) goes to the button. The badge is a sibling of the button, not a child:
// a disabled button swallows pointer events and a button inside a button is invalid HTML.
export default function ExplainButton({ why, what, requirements, label = 'this action', disabled, children, ...buttonProps }) {
	const [open, setOpen] = useState(false)
	const timer = useRef(null)
	const panelId = useId()
	const help = hasHelp({ disabled, why, requirements })
	const stepGroups = unmetSteps(requirements) // unmet items with instructions: "What to do" lists their steps instead of `what`

	useEffect(() => () => clearTimeout(timer.current), [])
	const show = () => { clearTimeout(timer.current); setOpen(true) }
	const hideSoon = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), HIDE_DELAY_MS) }
	const toggle = (event) => {
		event.preventDefault() // never reaches the button (or a form) behind it
		event.stopPropagation()
		clearTimeout(timer.current)
		setOpen((value) => !value)
	}

	return (
		<span className="relative inline-flex" onKeyDown={(event) => { if (event.key === 'Escape' && open) { setOpen(false); event.stopPropagation() } }}>
			<button type="button" disabled={disabled} {...buttonProps}>{children}</button>
			{help && (
				<>
					<button
						type="button"
						className="absolute -top-1.5 -right-1.5 z-10 grid size-4.5 place-items-center rounded-full bg-blue text-[10px] leading-none font-bold text-white shadow-sm focus-visible:outline-[3px] focus-visible:outline-blue-ring focus-visible:outline-offset-2"
						aria-label={`Why is ${label} unavailable?`}
						aria-expanded={open}
						aria-describedby={open ? panelId : undefined}
						onMouseEnter={show} onMouseLeave={hideSoon} onFocus={show} onBlur={hideSoon} onClick={toggle}
					>?</button>
					{open && (
						<div className="absolute top-full right-0 z-40 pt-2" onMouseEnter={show} onMouseLeave={hideSoon}>
							<div id={panelId} role="note" className="grid w-75 max-w-[calc(100vw-2rem)] gap-3 rounded-xl border border-line bg-white p-3.5 text-left text-xs leading-[1.5] font-normal whitespace-normal text-ink shadow-xl">
								{why && <section><h3 className="mb-1 text-[10px] font-bold tracking-[0.12em] uppercase text-muted">Why it's unavailable</h3><p>{why}</p></section>}
								{requirements?.length > 0 && (
									<section>
										<h3 className="mb-1 text-[10px] font-bold tracking-[0.12em] uppercase text-muted">Requirements</h3>
										<ul className="grid gap-1.5">
											{requirements.map((item) => (
												<li key={item.label} className="flex items-start gap-2">
													<span className={`mt-0.5 shrink-0 ${item.met ? 'text-emerald-700' : 'text-red-700'}`}><Icon name={item.met ? 'check' : 'close'} size={12} /></span>
													<span><span className="font-bold">{item.label}</span>{!item.met && item.fix && !item.steps?.length && <span className="block text-muted">{item.fix}</span>}</span>
												</li>
											))}
										</ul>
									</section>
								)}
								{(stepGroups.length > 0 || what) && (
									<section>
										<h3 className="mb-1 text-[10px] font-bold tracking-[0.12em] uppercase text-muted">What to do</h3>
										{stepGroups.length > 0 ? (
											<div className="grid gap-2.5">
												{stepGroups.map((item) => (
													<div key={item.label}>
														<p className="font-bold">{item.label}</p>
														<ol className="mt-1 grid list-decimal gap-1 pl-4 marker:font-bold marker:text-blue">{item.steps.map((step) => <li key={step}>{step}</li>)}</ol>
													</div>
												))}
											</div>
										) : <p>{what}</p>}
									</section>
								)}
							</div>
						</div>
					)}
				</>
			)}
		</span>
	)
}
