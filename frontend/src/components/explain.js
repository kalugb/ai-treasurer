// Pure helpers behind ExplainButton (kept out of the .jsx so they can be checked with plain bun).

// The "?" badge only appears on a disabled button that has something to say.
export const hasHelp = ({ disabled, why, requirements }) => Boolean(disabled && (why || requirements?.length))

export const unmetRequirements = (requirements = []) => requirements.filter((item) => !item.met)

// The unmet items that come with step-by-step instructions (shown under "What to do").
export const unmetSteps = (requirements = []) => unmetRequirements(requirements).filter((item) => item.steps?.length)

// Why "Sync Google Drive" can't run, as { why, what, requirements }, or null when nothing blocks it.
// A sync in progress explains itself ("Syncing…"), and while the Drive status is still loading it isn't called unmet.
export function syncHelp({ connected, loading, folderId, syncing }) {
	if (syncing) return null
	const requirements = [
		{
			met: Boolean(connected || loading), label: 'Google Drive connected', fix: 'Connect it in Settings.',
			steps: [
				'Click Settings in the sidebar.',
				'Find the Google card and click Connect Google.',
				'Sign in with the Google account that owns your receipts folder and allow access.',
				'You land back in Settings. Return to Receipts management.',
			],
		},
		{
			met: Boolean(folderId), label: 'Team has a Drive folder ID', fix: 'Add the folder ID in Team Management.',
			steps: [
				'Open the folder in Google Drive and look at the address bar: drive.google.com/drive/folders/FOLDER_ID.',
				'Copy the FOLDER_ID, the code after /folders/.',
				'Click Team Management in the sidebar and press Edit on this team.',
				'Paste it into Google Drive folder ID and click Save changes.',
			],
		},
	]
	if (!unmetRequirements(requirements).length) return null
	return { why: "Sync can't run yet.", what: 'Fix the unmet items below.', requirements }
}
