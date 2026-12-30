// run: bun src/api/tutorial.check.js
import assert from 'node:assert/strict'
import { MAIN_STEPS, GUIDES, driveNote, computeProgress, progressSummary, guideState, goToPage, TUTORIAL_PAGES, resolveTask, taskView } from './tutorial.js'

const owner = { isOwner: true, isAdmin: true, canWriteTeams: true, canWriteReceipts: true }
const member = { isOwner: false, isAdmin: false, canWriteTeams: false, canWriteReceipts: false }
const empty = { orgCount: 0, ownedCount: 0, joinedCount: 0, teamCount: 0, driveConnected: false, foldersLinked: 0, receiptCount: 0, receiptsPartial: false, unsetCount: 0, cashInCount: 0, reimbursementCount: 0, snapshotCount: 0, pendingRequests: 0 }
const status = (facts, access) => Object.fromEntries(computeProgress(facts, access).map((p) => [p.id, p.status]))

// brand new owner: step 1 is current, every later required step waits, Drive is just optional
let s = status(empty, owner)
assert.equal(s.organization, 'current'); assert.equal(s.team, 'locked'); assert.equal(s.drive, 'optional')
assert.equal(s.receipts, 'locked'); assert.equal(s.snapshot, 'locked')

// progress moves the current step along, and the optional Drive step never gates the next one
s = status({ ...empty, orgCount: 1, ownedCount: 1, teamCount: 2 }, owner)
assert.equal(s.organization, 'done'); assert.equal(s.team, 'done'); assert.equal(s.drive, 'optional'); assert.equal(s.receipts, 'current'); assert.equal(s.amounts, 'locked')

// Drive is done only when connected AND a team has a folder id
assert.equal(status({ ...empty, driveConnected: true }, owner).drive, 'optional')
assert.equal(status({ ...empty, driveConnected: true, foldersLinked: 1 }, owner).drive, 'done')

// receipts with unset amounts keep step 5 open; all set -> done
const withReceipts = { ...empty, orgCount: 1, teamCount: 1, receiptCount: 4, unsetCount: 2 }
assert.equal(status(withReceipts, owner).amounts, 'current')
assert.equal(status({ ...withReceipts, unsetCount: 0 }, owner).amounts, 'done')

// a failed read is unknown, never "not done", and doesn't gate the steps after it
s = status({ ...empty, orgCount: 1, teamCount: null }, owner)
assert.equal(s.team, 'unknown'); assert.equal(s.receipts, 'current')
// only some teams were checked: zero receipts there proves nothing
assert.equal(status({ ...empty, orgCount: 1, teamCount: 5, receiptCount: 0, receiptsPartial: true }, owner).receipts, 'unknown')
assert.equal(status({ ...withReceipts, unsetCount: 0, receiptsPartial: true }, owner).amounts, 'unknown')

// a member who can't change teams sees "blocked" (with a reason), and what follows waits
const progress = computeProgress({ ...empty, orgCount: 1 }, member)
assert.equal(progress.find((p) => p.id === 'team').status, 'blocked')
assert.ok(progress.find((p) => p.id === 'team').reason)
assert.equal(progress.find((p) => p.id === 'receipts').status, 'locked')
// ...but a step that is already done stays done for them
assert.equal(status({ ...empty, orgCount: 1, teamCount: 1, snapshotCount: 1 }, member).snapshot, 'done')

// summary counts required steps only
assert.deepEqual(progressSummary(computeProgress(empty, owner)), { done: 0, total: 6 })
assert.deepEqual(progressSummary(computeProgress({ ...empty, orgCount: 1, driveConnected: true, foldersLinked: 1 }, owner)), { done: 1, total: 6 })

// small guides: tick, no tick, blocked, pending request note
const guide = (id) => GUIDES.find((g) => g.id === id)
assert.equal(guideState(guide('join-org'), { ...empty, joinedCount: 1 }, owner).done, true)
assert.equal(guideState(guide('join-org'), { ...empty, pendingRequests: 1 }, owner).detail !== null, true)
assert.equal(guideState(guide('invite'), empty, owner).done, undefined)
assert.ok(guideState(guide('invite'), empty, member).reason)
assert.equal(guideState(guide('connect-drive'), { ...empty, driveConnected: null }, owner).done, null)

// every guide and step has text, and every "Go there" target is on the allow-list
for (const item of [...MAIN_STEPS, ...GUIDES]) { assert.ok(item.title && TUTORIAL_PAGES.has(item.page), item.id); assert.ok((item.steps ?? item.how).length >= 2, item.id) }
const opened = []
goToPage((p) => opened.push(p), 'teams'); goToPage((p) => opened.push(p), 'javascript:alert(1)'); goToPage((p) => opened.push(p), '../x')
assert.deepEqual(opened, ['teams'])

// tracked task: a stored ref is only trusted when it names a real step/guide
assert.equal(resolveTask({ type: 'step', id: 'team' }).title, 'Add a team with a budget')
assert.equal(resolveTask({ type: 'guide', id: 'snapshot' }).page, 'snapshots')
for (const bad of [null, 'x', {}, { type: 'step', id: 'nope' }, { type: 'guide', id: 'team' }, { type: '__proto__', id: 'team' }, { type: 'step', id: { toString: 1 } }]) assert.equal(resolveTask(bad), null)
const orgOnly = { ...empty, orgCount: 1, ownedCount: 1 }
let v = taskView({ type: 'step', id: 'team' }, orgOnly, owner)
assert.equal(v.state, 'open'); assert.deepEqual(v.summary, { done: 1, total: 6 }); assert.equal(v.next, null) // it IS the current step
v = taskView({ type: 'step', id: 'team' }, { ...orgOnly, teamCount: 1 }, owner)
assert.equal(v.state, 'done'); assert.equal(v.next.id, 'receipts') // done -> offer the next step
v = taskView({ type: 'step', id: 'snapshot' }, orgOnly, owner)
assert.equal(v.state, 'waiting'); assert.equal(v.waitingFor, 'Add a team with a budget')
assert.equal(taskView({ type: 'step', id: 'team' }, { ...orgOnly, teamCount: null }, owner).state, 'unknown')
assert.equal(taskView({ type: 'step', id: 'team' }, orgOnly, member).state, 'blocked')
assert.equal(taskView({ type: 'guide', id: 'join-org' }, { ...empty, joinedCount: 1 }, owner).state, 'done')
assert.equal(taskView({ type: 'guide', id: 'invite' }, empty, owner).state, 'open') // no tick: never "done", just steps
assert.equal(taskView({ type: 'guide', id: 'invite' }, empty, member).state, 'blocked')
assert.equal(taskView({ type: 'step', id: 'team' }, null, owner), null) // no facts yet
// receipt step explains Drive sync: connected -> folder id help, not connected -> how to connect, unknown -> nothing
const noteOf = (driveConnected) => computeProgress({ ...empty, orgCount: 1, teamCount: 1, driveConnected }, owner).find((p) => p.id === 'receipts').note
assert.match(noteOf(false).text, /haven't connected Google Drive/); assert.deepEqual([noteOf(false).link.type, noteOf(false).link.id], ['guide', 'connect-drive'])
assert.match(noteOf(true).text, /Sync Google Drive/); assert.equal(noteOf(true).link.id, 'connect-drive')
assert.equal(noteOf(null), null); assert.equal(driveNote({ driveConnected: undefined }), null)
assert.ok(GUIDES.find((g) => g.id === 'add-receipt').note) // the link target always resolves to a real guide
assert.ok(resolveTask(noteOf(false).link))
assert.match(taskView({ type: 'step', id: 'receipts' }, { ...empty, orgCount: 1, teamCount: 1, driveConnected: false }, owner).note.text, /connect/)
assert.equal(computeProgress(empty, owner).find((p) => p.id === 'team').note, null) // other steps have no note
console.log('tutorial check OK')
