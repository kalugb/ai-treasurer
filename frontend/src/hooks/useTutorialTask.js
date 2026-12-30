import { useSyncExternalStore } from 'react'
import { resolveTask } from '../api/tutorial'

// The step/guide the user chose with "Go there" on the Tutorial page, followed by the floating tracker on every page.
// Kept in sessionStorage so it survives page changes and a reload. What is read back is re-checked (resolveTask), so a
// tampered value just means "no task".
const KEY = 'tutorialTask'

function read() {
	try {
		const ref = resolveTask(JSON.parse(sessionStorage.getItem(KEY)))
		return ref ? { type: ref.type, id: ref.id, open: false } : null
	} catch { return null }
}

let state = read()
const listeners = new Set()
function set(next) {
	state = next
	try { next ? sessionStorage.setItem(KEY, JSON.stringify({ type: next.type, id: next.id })) : sessionStorage.removeItem(KEY) } catch { /* storage unavailable: the tracker just won't survive a reload */ }
	listeners.forEach((fn) => fn())
}

export const startTask = (type, id) => { const ref = resolveTask({ type, id }); if (ref) set({ type: ref.type, id: ref.id, open: false }) }
export const setTrackerOpen = (open) => { if (state) set({ ...state, open }) }
export const stopTask = () => set(null)

export const useTutorialTask = () => useSyncExternalStore(
	(fn) => { listeners.add(fn); return () => listeners.delete(fn) },
	() => state,
)
