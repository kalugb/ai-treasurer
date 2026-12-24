import { request } from './client'

// Organization membership: invite codes, join requests, members, roles, transfer, audit, active organization.
// The server decides who may do what; these calls just carry the request.
export const orgsAPI = {
    previewJoin: (code) => request('/api/orgs/join/preview', { method: 'POST', data: { code } }),
    join: (code) => request('/api/orgs/join', { method: 'POST', data: { code } }),
    myRequests: () => request('/api/orgs/me/join-requests', { method: 'GET' }),
    setActive: (orgId) => request('/api/users/me/active-org', { method: 'POST', data: { orgId } }),
    inviteCode: (orgId) => request(`/api/orgs/${orgId}/invite-code`, { method: 'GET' }),
    regenerateCode: (orgId) => request(`/api/orgs/${orgId}/invite-code/regenerate`, { method: 'POST' }),
    requests: (orgId) => request(`/api/orgs/${orgId}/requests`, { method: 'GET' }),
    decide: (orgId, requestId, approve) => request(`/api/orgs/${orgId}/requests/${requestId}/${approve ? 'approve' : 'reject'}`, { method: 'POST' }),
    members: (orgId) => request(`/api/orgs/${orgId}/members`, { method: 'GET' }),
    updateMember: (orgId, userId, body) => request(`/api/orgs/${orgId}/members/${encodeURIComponent(userId)}`, { method: 'PATCH', data: body }),
    removeMember: (orgId, userId) => request(`/api/orgs/${orgId}/members/${encodeURIComponent(userId)}`, { method: 'DELETE' }),
    leave: (orgId) => request(`/api/orgs/${orgId}/leave`, { method: 'POST' }),
    transfer: (orgId, userId) => request(`/api/orgs/${orgId}/transfer`, { method: 'POST', data: { userId } }),
    audit: (orgId) => request(`/api/orgs/${orgId}/audit`, { method: 'GET' }),
}
