// Run from frontend/:  bun src/hooks/onboardingTour.check.js
import assert from 'node:assert/strict'
import { buildSteps, shouldAutoOpen, placeTooltip, TOOLTIP } from './useOnboardingTour.js'

// steps follow the sidebar order, one per nav item, each with text
const steps = buildSteps()
assert.deepEqual(steps.map((s) => s.id), ['organization', 'dashboard', 'teams', 'folders', 'reimbursement', 'agent', 'ai-history', 'settings'])
assert.ok(steps.every((s) => s.label && s.tip))
// a nav item without a tip is not a step; a new item with one is
assert.deepEqual(buildSteps([{ items: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B', tip: 'tb' }] }]), [{ id: 'b', label: 'B', tip: 'tb' }])

// auto-open: only a loaded user who has not finished the tour, and never in snapshot mode
assert.equal(shouldAutoOpen({ settings: { onboardingDone: false } }, false), true)
assert.equal(shouldAutoOpen({ settings: { onboardingDone: true } }, false), false)
assert.equal(shouldAutoOpen(null, false), false)
assert.equal(shouldAutoOpen({ settings: { onboardingDone: false } }, true), false)
assert.equal(shouldAutoOpen({ settings: {} }, false), false) // unknown flag: don't guess

// tooltip: beside the target, centred on it
const view = { width: 1280, height: 800 }
const target = { top: 300, bottom: 340, left: 14, right: 200, width: 186, height: 40 }
const beside = placeTooltip(target, view)
assert.equal(beside.left, 200 + TOOLTIP.gap)
assert.equal(beside.top, 320 - TOOLTIP.height / 2)
// near the top/bottom edge it stays inside the viewport
assert.equal(placeTooltip({ ...target, top: 0, bottom: 40 }, view).top, TOOLTIP.margin)
assert.equal(placeTooltip({ ...target, top: 780, bottom: 820 }, view).top, 800 - TOOLTIP.height - TOOLTIP.margin)
// no room on the right (narrow screen): below the target, flipping above when there is no room below, clamped sideways
const narrow = { width: 320, height: 800 }
const below = placeTooltip(target, narrow)
assert.equal(below.top, 340 + TOOLTIP.gap)
assert.equal(below.left, TOOLTIP.margin) // 320px is too narrow for the card: pinned to the margin
const lowTarget = { top: 740, bottom: 780, left: 300, right: 330, width: 30, height: 40 }
const above = placeTooltip(lowTarget, narrow)
assert.equal(above.top, 740 - TOOLTIP.gap - TOOLTIP.height)
assert.equal(above.left, 320 - TOOLTIP.width - TOOLTIP.margin)

console.log('onboarding tour checks passed')
