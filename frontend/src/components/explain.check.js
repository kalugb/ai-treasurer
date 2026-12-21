// Run from frontend/:  bun src/components/explain.check.js
import assert from 'node:assert/strict'
import { hasHelp, unmetRequirements, unmetSteps, syncHelp } from './explain.js'

// the badge needs a disabled button AND something to say
assert.equal(hasHelp({ disabled: true, why: 'because' }), true)
assert.equal(hasHelp({ disabled: true, requirements: [{ met: false, label: 'x', fix: 'y' }] }), true)
assert.equal(hasHelp({ disabled: true }), false) // disabled, nothing to say: plain disabled button
assert.equal(hasHelp({ disabled: true, requirements: [] }), false)
assert.equal(hasHelp({ disabled: false, why: 'because' }), false) // enabled: never
assert.equal(hasHelp({ why: 'because' }), false)

// unmet items keep their fix text
const reqs = [{ met: true, label: 'a', fix: 'fix a' }, { met: false, label: 'b', fix: 'fix b' }]
assert.deepEqual(unmetRequirements(reqs).map((r) => r.fix), ['fix b'])
assert.deepEqual(unmetRequirements(), [])

// Sync Google Drive
const unmet = (help) => help.requirements.filter((r) => !r.met).map((r) => r.label)
assert.deepEqual(unmet(syncHelp({ connected: false, loading: false, folderId: '' })), ['Google Drive connected', 'Team has a Drive folder ID'])
assert.deepEqual(unmet(syncHelp({ connected: true, loading: false, folderId: '' })), ['Team has a Drive folder ID'])
assert.deepEqual(unmet(syncHelp({ connected: false, loading: false, folderId: 'abc' })), ['Google Drive connected'])
assert.deepEqual(unmet(syncHelp({ connected: false, loading: true, folderId: '' })), ['Team has a Drive folder ID']) // still loading: not called unmet
assert.equal(syncHelp({ connected: true, loading: false, folderId: 'abc' }), null) // nothing blocks it: no badge
assert.equal(syncHelp({ connected: false, loading: false, folderId: '', syncing: true }), null) // "Syncing…" explains itself
assert.equal(syncHelp({ connected: true, loading: false, folderId: '' }).requirements.find((r) => !r.met).fix, 'Add the folder ID in Team Management.')

// step-by-step: only unmet items with steps; a met item shows none
const both = syncHelp({ connected: false, loading: false, folderId: '' }).requirements
assert.deepEqual(unmetSteps(both).map((r) => r.label), ['Google Drive connected', 'Team has a Drive folder ID'])
assert.ok(unmetSteps(both).every((r) => r.steps.length >= 3))
assert.deepEqual(unmetSteps(syncHelp({ connected: true, loading: false, folderId: '' }).requirements).map((r) => r.label), ['Team has a Drive folder ID'])
assert.deepEqual(unmetSteps([{ met: false, label: 'x', fix: 'y' }]), []) // no steps given: falls back to `what`
assert.deepEqual(unmetSteps(), [])

console.log('explain checks passed')
