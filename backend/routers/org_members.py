"""Organization membership API: invite codes, join requests, members and roles, ownership transfer, audit log,
active organization. The rules are in services/org_access.py (who may) and services/orgs.py (what happens)."""
from fastapi import APIRouter, Depends, HTTPException, Request
from starlette.concurrency import run_in_threadpool

from models.org_members import ActiveOrgRequest, CodeRequest, MemberUpdate, TransferRequest
from routers.teams import _parse_id, _verify_org_access, get_mongo
from services import auth, orgs
from services.org_access import ADMIN, MEMBER, OWNER
from services.users import current_owner_id

router = APIRouter(prefix="/api")
code_throttle = auth.Throttle(limit=20, window=60 * 60)  # join-code tries per user; every try counts (stops code guessing)
INVALID_CODE = "Invalid or expired invite code"  # one answer for unknown, regenerated and expired codes


def _db(mongo):
    if mongo is None:
        raise HTTPException(status_code=503, detail="Database not available")
    return mongo


async def _run(fn, *args):
    """Run a blocking orgs.* function; turn its rule errors into HTTP errors."""
    try:
        return await run_in_threadpool(fn, *args)
    except orgs.OrgError as exc:
        headers = {"Retry-After": str(int(orgs.join_cooldown().total_seconds()))} if exc.status == 429 else None
        raise HTTPException(status_code=exc.status, detail=exc.detail, headers=headers)


async def _member(mongo, org_id: str, user_key: str, minimum: str):
    org_oid = _parse_id(org_id, "orgId")
    return org_oid, await _verify_org_access(_db(mongo), org_oid, user_key, minimum)


# ---- joining (any signed-in user)

@router.post("/orgs/join/preview")
async def preview_join(payload: CodeRequest, user_key: str = Depends(current_owner_id), mongo=Depends(get_mongo)):
    code_throttle.check(user_key)
    code_throttle.fail(user_key)
    info = await _run(orgs.preview, _db(mongo), payload.code)
    if info is None:
        raise HTTPException(status_code=404, detail=INVALID_CODE)
    return info


@router.post("/orgs/join", status_code=201)
async def join(payload: CodeRequest, user_key: str = Depends(current_owner_id), mongo=Depends(get_mongo)):
    code_throttle.check(user_key)
    code_throttle.fail(user_key)
    return await _run(orgs.request_join, _db(mongo), payload.code, user_key)


@router.get("/orgs/me/join-requests")
async def my_join_requests(user_key: str = Depends(current_owner_id), mongo=Depends(get_mongo)):
    return await _run(orgs.my_requests, _db(mongo), user_key)


@router.post("/users/me/active-org")
async def switch_active_org(payload: ActiveOrgRequest, user_key: str = Depends(current_owner_id), mongo=Depends(get_mongo)):
    """Switching is explicit. The server keeps the active organization; a user who is not a member of it gets 403."""
    await _run(orgs.set_active_org, _db(mongo), user_key, _parse_id(payload.orgId, "orgId"))
    return {"activeOrgId": payload.orgId}


# ---- invite code (owner, admin)

@router.get("/orgs/{org_id}/invite-code")
async def get_invite_code(org_id: str, user_key: str = Depends(current_owner_id), mongo=Depends(get_mongo)):
    org_oid, _ = await _member(mongo, org_id, user_key, ADMIN)
    return await _run(orgs.current_code, mongo, org_oid)


@router.post("/orgs/{org_id}/invite-code/regenerate")
async def regenerate_invite_code(org_id: str, user_key: str = Depends(current_owner_id), mongo=Depends(get_mongo)):
    org_oid, _ = await _member(mongo, org_id, user_key, ADMIN)
    return await _run(orgs.regenerate_code, mongo, org_oid, user_key)


# ---- join requests (owner, admin)

@router.get("/orgs/{org_id}/requests")
async def list_requests(org_id: str, user_key: str = Depends(current_owner_id), mongo=Depends(get_mongo)):
    org_oid, _ = await _member(mongo, org_id, user_key, ADMIN)
    return await _run(orgs.pending_requests, mongo, org_oid)


@router.post("/orgs/{org_id}/requests/{request_id}/approve")
async def approve_request(org_id: str, request_id: str, user_key: str = Depends(current_owner_id), mongo=Depends(get_mongo)):
    org_oid, _ = await _member(mongo, org_id, user_key, ADMIN)
    return await _run(orgs.decide_request, mongo, org_oid, _parse_id(request_id, "request id"), True, user_key)


@router.post("/orgs/{org_id}/requests/{request_id}/reject")
async def reject_request(org_id: str, request_id: str, user_key: str = Depends(current_owner_id), mongo=Depends(get_mongo)):
    org_oid, _ = await _member(mongo, org_id, user_key, ADMIN)
    return await _run(orgs.decide_request, mongo, org_oid, _parse_id(request_id, "request id"), False, user_key)


# ---- members

@router.get("/orgs/{org_id}/members")
async def list_members(org_id: str, user_key: str = Depends(current_owner_id), mongo=Depends(get_mongo)):
    org_oid, _ = await _member(mongo, org_id, user_key, ADMIN)
    return await _run(orgs.list_members, mongo, org_oid)


@router.patch("/orgs/{org_id}/members/{user_id}")
async def update_member(org_id: str, user_id: str, payload: MemberUpdate, user_key: str = Depends(current_owner_id), mongo=Depends(get_mongo)):
    org_oid, actor = await _member(mongo, org_id, user_key, ADMIN)
    return await _run(orgs.change_member, mongo, org_oid, actor, user_id, payload.role, payload.permissions)


@router.delete("/orgs/{org_id}/members/{user_id}", status_code=204)
async def remove_member(org_id: str, user_id: str, user_key: str = Depends(current_owner_id), mongo=Depends(get_mongo)):
    org_oid, actor = await _member(mongo, org_id, user_key, ADMIN)
    await _run(orgs.remove_member, mongo, org_oid, actor, user_id)


@router.post("/orgs/{org_id}/leave", status_code=204)
async def leave_organization(org_id: str, user_key: str = Depends(current_owner_id), mongo=Depends(get_mongo)):
    org_oid, _ = await _member(mongo, org_id, user_key, MEMBER)
    await _run(orgs.leave, mongo, org_oid, user_key)


@router.post("/orgs/{org_id}/transfer", status_code=204)
async def transfer_ownership(org_id: str, payload: TransferRequest, user_key: str = Depends(current_owner_id), mongo=Depends(get_mongo)):
    org_oid, _ = await _member(mongo, org_id, user_key, OWNER)
    await _run(orgs.transfer_ownership, mongo, org_oid, user_key, payload.userId)


@router.get("/orgs/{org_id}/audit")
async def audit_log(org_id: str, limit: int = 100, skip: int = 0, user_key: str = Depends(current_owner_id), mongo=Depends(get_mongo)):
    org_oid, _ = await _member(mongo, org_id, user_key, ADMIN)
    return await _run(orgs.list_audit, mongo, org_oid, max(1, min(limit, 200)), max(0, skip))
