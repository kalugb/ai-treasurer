import { navGroups } from '../api/mockData'

// window events (same pattern as useSelectedOrganization / useCurrentUser)
export const TOUR_START_EVENT = 'ai-treasurer:onboarding-tour' // ask the tour to open at step 0
export const TOUR_OPENED_EVENT = 'ai-treasurer:onboarding-started' // the sidebar opens every group
export const TOUR_CLOSED_EVENT = 'ai-treasurer:onboarding-ended' // the sidebar puts its groups back

export const startTour = () => window.dispatchEvent(new Event(TOUR_START_EVENT))

// One step per sidebar item, in sidebar order. A new nav item (with a tip) becomes a new step.
export const buildSteps = (groups = navGroups) =>
	groups.flatMap((group) => group.items).filter((item) => item.tip).map(({ id, label, tip }) => ({ id, label, tip }))

// The first-visit tour opens once the profile has loaded and says it was never finished.
// Snapshot mode refuses writes, so the "seen" flag couldn't be saved there.
export const shouldAutoOpen = (user, snapshotReadOnly) =>
	!!user && user.settings?.onboardingDone === false && !snapshotReadOnly

export const TOOLTIP = { width: 300, height: 190, gap: 14, margin: 10 }

// Tooltip position for a target rect. The sidebar is on the left, so beside the target (to its right) keeps the
// other nav items visible; if that doesn't fit, below it, or above when there is no room below. Always inside the viewport.
export function placeTooltip(rect, viewport, { width, height, gap, margin } = TOOLTIP) {
	const right = rect.right + gap
	if (right + width <= viewport.width - margin) {
		const centred = rect.top + rect.height / 2 - height / 2
		return { top: Math.min(Math.max(margin, centred), Math.max(margin, viewport.height - height - margin)), left: right }
	}
	const below = rect.bottom + gap
	const top = below + height <= viewport.height - margin ? below : Math.max(margin, rect.top - gap - height)
	const left = Math.min(Math.max(margin, rect.left), Math.max(margin, viewport.width - width - margin))
	return { top, left }
}
