// A short extra tip on a tutorial step, with an optional link that opens another guide (see driveNote in api/tutorial.js).
export default function TutorialNote({ note, onLink }) {
	if (!note) return null
	return (
		<p className="rounded-lg bg-blue-soft/60 px-3 py-2 text-xs leading-5 text-ink">
			{note.text}
			{note.link && <> <button className="font-bold text-blue underline underline-offset-2 focus-visible:outline-[3px] focus-visible:outline-blue-ring" type="button" onClick={() => onLink(note.link)}>{note.link.label}</button></>}
		</p>
	)
}
