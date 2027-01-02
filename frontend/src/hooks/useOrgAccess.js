import { useEffect, useState } from 'react'
import { organizationAPI } from '../api/organization'
import { useSelectedOrganization } from './useSelectedOrganization'

// What the signed-in user may do in the selected organization. This only decides which controls to show:
// the server checks every request and answers 403 anyway.
const cache = new Map() // org id -> { role, permissions }, so a page change does not flash the controls away

export function orgAccess(entry) {
  const role = entry?.role ?? null
  const perms = entry?.permissions ?? {}
  const isOwner = role === 'owner'
  const isAdmin = role === 'owner' || role === 'admin'
  const flag = (key) => isAdmin || perms[key] === true
  const canSyncGoogleDrive = isOwner || isAdmin || perms['google_drive.sync'] === 'all' || (Array.isArray(perms['google_drive.sync']) && perms['google_drive.sync'].length > 0)
  return {
    loaded: Boolean(entry),
    role,
    isOwner,
    isAdmin,
    canWriteTeams: flag('teams.write'),
    canWriteReceipts: flag('receipts.write'),
    canSyncGoogleDrive,
  }
}

export function useOrgAccess() {
  const organization = useSelectedOrganization()
  const orgId = organization?.id ?? null
  const [entry, setEntry] = useState(() => (orgId ? cache.get(orgId) : null))

  useEffect(() => {
    if (!orgId) return undefined
    let cancelled = false
    organizationAPI.getOrganization()
      .then((list) => {
        for (const org of list ?? []) cache.set(org.id, { role: org.role, permissions: org.permissions })
        if (!cancelled) setEntry(cache.get(orgId) ?? null)
      })
      .catch(() => { if (!cancelled) setEntry(cache.get(orgId) ?? null) })
    return () => { cancelled = true }
  }, [orgId])

  return orgAccess(orgId ? entry ?? cache.get(orgId) : null)
}

export function clearOrgAccessCache() {
  cache.clear()
}
