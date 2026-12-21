// Inline marks next to a form label: does the field have to be filled before the form can submit?
// Labels only; the validation itself lives in each form.
// Labels are `grid`, so put the text and the mark in ONE span or the mark lands on its own row:
//   <label className={field}><span>Name {fieldRequired}</span><input … /></label>
export const fieldRequired = <span className="ml-1 text-[10px] font-bold tracking-wide text-red-600">Required</span>
export const fieldOptional = <span className="ml-1 text-[10px] font-normal text-muted">(optional)</span>
// for an optional field the feature works much better with (the team's Google Drive folder ID)
export const fieldRecommended = <span className="ml-1 text-[10px] font-normal text-blue">Optional but recommended</span>
