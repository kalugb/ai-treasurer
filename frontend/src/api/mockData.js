// tip = the line shown for that item in the first-visit tour (hooks/useOnboardingTour.js)
export const navGroups = [
    { label: 'Organization', items: [{ id: 'organization', label: 'Organization', icon: 'grid', tip: 'Create or switch the organization you are managing. Everything else belongs to the selected one.' }] },
    { label: 'Finance', items: [{ id: 'dashboard', label: 'Overview', icon: 'grid', tip: 'See total spending, cash balance and what needs your attention at a glance.' }, { id: 'teams', label: 'Team Management', icon: 'users', tip: 'Add teams, set their budgets and link each one to a Google Drive folder.' }, { id: 'folders', label: 'Receipts management', icon: 'folder', tip: 'Upload, sync and review receipts, set amounts and spot duplicates.' }, { id: 'reimbursement', label: 'Cash flow', icon: 'sync', tip: 'Track cash in, reimbursements and the current balance.' }] },
    { label: 'Snapshots', items: [{ id: 'snapshots', label: 'Snapshot Management', icon: 'snapshot' }] },
    { label: 'AI', items: [{ id: 'agent', label: 'AI Agent', icon: 'spark', tip: 'Ask questions about your teams and receipts, or have it make an Excel report.' }, { id: 'ai-history', label: 'AI Scan History', icon: 'insight', tip: 'Review what the AI read from your receipts and what it saved.' }] },
    { label: 'Settings', items: [{ id: 'settings', label: 'Settings', icon: 'sliders', tip: 'Edit your profile, preferences and Google Drive connection. Replay this tour or open the step-by-step Tutorial here.' }] },
]
