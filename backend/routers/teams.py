from datetime import datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, HTTPException, Request, Depends, Response
from pymongo.errors import OperationFailure, PyMongoError

from starlette.concurrency import run_in_threadpool

from services.mongodb import mongodb_ops
from services.redis.cache import CacheStore
from services.supabase import supabase_ops
from models.team import CreateTeamRequest, UpdateTeamRequest
from services.org_access import MEMBER, MEMBERS_COLLECTION, OWNER, allowed_team_ids, can_set_drive_folder, has_permission, role_at_least
from services.users import current_owner_id

router = APIRouter(prefix="/api")
COLLECTION_NAME = "departments"
ORG_COLLECTION = "organizations"
RECEIPTS_COLLECTION = "receipts"
CASHFLOW_COLLECTION = "cashFlow"  # the ONE collection for everything on the Cash flow page: cash in AND reimbursement records
REIMBURSEMENT_COLLECTION = CASHFLOW_COLLECTION
TYPE_CASH_IN = "Cash in"  # `type` field value, tells the two record kinds apart inside cashFlow
TYPE_REIMBURSEMENT = "Reimbursement"
CACHE_KEY_NAME = "departments"
RECEIPTS_CACHE_KEY_NAME = "receipts"
NO_TRANSACTIONS = 20  # IllegalOperation: server is not a replica set / mongos

def get_mongo(request: Request):
    return request.app.state.mongo

def get_cache_redis(request: Request):
    return request.app.state.cache

def _parse_id(raw: str, label: str = "id") -> ObjectId:
    try:
        return ObjectId(raw)
    except (InvalidId, Exception):
        raise HTTPException(status_code=400, detail=f"Invalid {label}")

def _to_out(doc: dict) -> dict:
    return {
        "id": str(doc["_id"]),
        "name": doc.get("name") or doc.get("team_name") or "",
        "orgId": str(doc["orgId"]) if isinstance(doc.get("orgId"), ObjectId) else str(doc.get("orgId", "")),
        "orgName": doc.get("orgName", ""),
        "createdAt": doc.get("createdAt"),
        "budget": doc.get("budget", 0) or 0,
        "used": doc.get("used", 0) or 0,
        "members": doc.get("members", []) or [],
        "googleDriveFolderId": doc.get("googleDriveFolderId") or doc.get("google_drive_folder_id") or None,
    }

async def _verify_org_access(mongo, org_id: ObjectId, user_id: str | None, minimum: str) -> dict:
    """The caller must belong to the organization with at least role `minimum` (member < admin < owner).
    Returns their membership {role, permissions}. Fail closed: the user comes from the session
    (services.users.current_owner_id), never from the client, and a client-sent orgId only works if it is a membership."""
    if not user_id:
        raise HTTPException(status_code=403, detail="Not authorized for this organization")
    org = await mongodb_ops.read(mongo, collection_name=ORG_COLLECTION, query={"_id": org_id})
    if org is None:
        raise HTTPException(status_code=404, detail="Organization not found")
    member = await mongodb_ops.read(mongo, collection_name=MEMBERS_COLLECTION, query={"orgId": org_id, "userId": user_id})
    if member is None and not await mongodb_ops.read(mongo, collection_name=MEMBERS_COLLECTION, query={"orgId": org_id, "role": OWNER}):
        # an organization that predates memberships (migration has not reached it): its stored owner is the owner
        if org.get("ownerId", org.get("owner_id", org.get("ownerID"))) == user_id:
            member = {"orgId": org_id, "userId": user_id, "role": OWNER, "permissions": {}}
    if member is None or not role_at_least(member.get("role"), minimum):
        raise HTTPException(status_code=403, detail="Not authorized for this organization")
    return member

@router.get("/teams")
async def get_teams(orgId: str | None = None, ownerId: str = Depends(current_owner_id), mongo=Depends(get_mongo), cache: CacheStore = Depends(get_cache_redis)):
    if mongo is None:
        raise HTTPException(status_code=503, detail="Database not available")
    if not orgId:
        return []
    org_oid = _parse_id(orgId, "orgId")
    member = await _verify_org_access(mongo, org_oid, ownerId, MEMBER)
    cache_key = cache.key_builder(str(org_oid), CACHE_KEY_NAME)
    cached = await cache.get(cache_key)
    if cached is not None:
        return _visible_teams(cached, member)
    docs = await mongodb_ops.read(mongo, collection_name=COLLECTION_NAME, query={"orgId": org_oid}, read_many=True)
    # also support legacy string orgId
    if not docs:
        docs = await mongodb_ops.read(mongo, collection_name=COLLECTION_NAME, query={"orgId": orgId}, read_many=True)
    result = [_to_out(d) for d in (docs or [])]
    await cache.set(cache_key, result)  # the cache holds every team; each caller sees only the teams they may access
    return _visible_teams(result, member)

def _visible_teams(teams: list[dict], member: dict) -> list[dict]:
    allowed = allowed_team_ids(member, [t["id"] for t in teams])
    return [t for t in teams if t["id"] in allowed]

def _require_team_permission(member: dict, key: str, team_id: str | None = None):
    if not has_permission(member, key, team_id):
        raise HTTPException(status_code=403, detail="You don't have permission to do this")

def _require_folder_owner(member: dict, new_folder_id: str | None, current_folder_id: str | None = None):
    """Only the organization owner can set or change a team's Google Drive folder (Drive is the owner's connection)."""
    if new_folder_id and new_folder_id != current_folder_id and not can_set_drive_folder(member.get("role")):
        raise HTTPException(status_code=403, detail="Only the organization owner can set a team's Google Drive folder")

@router.post("/teams", status_code=201)
async def create_team(payload: CreateTeamRequest, ownerId: str = Depends(current_owner_id), mongo=Depends(get_mongo), cache: CacheStore = Depends(get_cache_redis)):
    if mongo is None:
        raise HTTPException(status_code=503, detail="Database not available")
    org_oid = _parse_id(payload.org_id, "orgId")
    member = await _verify_org_access(mongo, org_oid, ownerId, MEMBER)  # the payload's owner id is ignored
    _require_team_permission(member, "teams.write")
    _require_folder_owner(member, payload.google_drive_folder_id)
    name = payload.team_name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Team name cannot be empty")
    # unique per org
    existing = await mongodb_ops.read(mongo, collection_name=COLLECTION_NAME, query={"orgId": org_oid, "name": name}, read_many=True)
    if existing:
        raise HTTPException(status_code=409, detail="Team name already exists")
    # legacy check if old docs stored orgId as string
    if not existing:
        existing2 = await mongodb_ops.read(mongo, collection_name=COLLECTION_NAME, query={"orgId": str(org_oid), "name": name}, read_many=True)
        if existing2:
            raise HTTPException(status_code=409, detail="Team name already exists")
    # fetch orgName for denormalization
    org_doc = await mongodb_ops.read(mongo, collection_name=ORG_COLLECTION, query={"_id": org_oid})
    if org_doc is None:
        raise HTTPException(status_code=404, detail="Organization not found")
    org_name = org_doc.get("orgName", org_doc.get("org_name", ""))
    
    
    doc = {
        "name": name,
        "orgId": org_oid,
        "orgName": org_name,
        "createdAt": datetime.now(timezone.utc),
        "budget": payload.budget if payload.budget is not None else 0,
        "used": 0,
        "members": [m.model_dump() for m in (payload.members or [])],
        "googleDriveFolderId": payload.google_drive_folder_id or None,
    }
    inserted = await mongodb_ops.create(mongo, doc_to_create=doc, collection_name=COLLECTION_NAME)
    doc["_id"] = inserted
    await cache.delete(cache.key_builder(str(org_oid), CACHE_KEY_NAME))
    return _to_out(doc)

@router.put("/teams/{team_id}")
async def update_team(team_id: str, payload: UpdateTeamRequest, orgId: str | None = None, ownerId: str = Depends(current_owner_id), mongo=Depends(get_mongo), cache: CacheStore = Depends(get_cache_redis)):
    if mongo is None:
        raise HTTPException(status_code=503, detail="Database not available")
    team_oid = _parse_id(team_id, "team id")
    existing = await mongodb_ops.read(mongo, collection_name=COLLECTION_NAME, query={"_id": team_oid})
    if existing is None:
        raise HTTPException(status_code=404, detail="Team not found")
    # orgId safety: team belongs to which org
    team_org_id = existing.get("orgId")
    team_org_str = str(team_org_id) if isinstance(team_org_id, ObjectId) else str(team_org_id)
    # if caller passes orgId, ensure matches
    if orgId and str(_parse_id(orgId, "orgId")) != team_org_str and orgId != team_org_str:
        raise HTTPException(status_code=403, detail="Team does not belong to this organization")
    member = await _verify_org_access(mongo, team_org_id if isinstance(team_org_id, ObjectId) else _parse_id(team_org_str, "orgId"), ownerId, MEMBER)
    _require_team_permission(member, "teams.write", team_id)
    _require_folder_owner(member, payload.google_drive_folder_id, existing.get("googleDriveFolderId"))
    update_data: dict = {}
    if payload.team_name is not None:
        new_name = payload.team_name.strip()
        if not new_name:
            raise HTTPException(status_code=400, detail="Team name cannot be empty")
        # dup check within same org
        dup = await mongodb_ops.read(mongo, collection_name=COLLECTION_NAME, query={"orgId": team_org_id, "name": new_name, "_id": {"$ne": team_oid}}, read_many=True)
        if dup:
            raise HTTPException(status_code=409, detail="Team name already exists")
        update_data["name"] = new_name
    if payload.budget is not None:
        if payload.budget < 0:
            raise HTTPException(status_code=400, detail="Budget cannot be negative")
        update_data["budget"] = float(payload.budget)
    if payload.members is not None:
        update_data["members"] = [m.model_dump() if hasattr(m, "model_dump") else m for m in payload.members]
    if payload.google_drive_folder_id is not None:
        update_data["googleDriveFolderId"] = payload.google_drive_folder_id
    if not update_data:
        raise HTTPException(status_code=400, detail="No fields to update")
    await mongodb_ops.update(mongo, query={"_id": team_oid}, collection_name=COLLECTION_NAME, update_data=update_data)
    await cache.delete(cache.key_builder(team_org_str, CACHE_KEY_NAME))
    updated = await mongodb_ops.read(mongo, collection_name=COLLECTION_NAME, query={"_id": team_oid})
    return _to_out(updated)

async def _team_for_delete(mongo, team_id: str, orgId: str | None, ownerId: str | None):
    """Load a team and run the org/owner checks shared by delete and its impact preview."""
    if mongo is None:
        raise HTTPException(status_code=503, detail="Database not available")
    team_oid = _parse_id(team_id, "team id")
    existing = await mongodb_ops.read(mongo, collection_name=COLLECTION_NAME, query={"_id": team_oid})
    if existing is None:
        raise HTTPException(status_code=404, detail="Team not found")
    team_org_id = existing.get("orgId")
    team_org_str = str(team_org_id) if isinstance(team_org_id, ObjectId) else str(team_org_id)
    if orgId and str(_parse_id(orgId, "orgId")) != team_org_str and orgId != team_org_str:
        raise HTTPException(status_code=403, detail="Team does not belong to this organization")
    member = await _verify_org_access(mongo, team_org_id if isinstance(team_org_id, ObjectId) else _parse_id(team_org_str, "orgId"), ownerId, MEMBER)
    _require_team_permission(member, "teams.write", team_id)
    return team_oid, team_org_str


async def _delete_impact(mongo, team_oid: ObjectId) -> dict:
    receipts = await mongodb_ops.read(mongo, collection_name=RECEIPTS_COLLECTION, query={"departmentID": team_oid}, read_many=True)
    records = await mongodb_ops.read(mongo, collection_name=REIMBURSEMENT_COLLECTION, query={"teamInvolvedId": team_oid}, read_many=True)
    paid = [r.get("amount") or 0.0 for r in records or [] if r.get("status") == "Reimbursed"]
    return {
        "receipts": len(receipts or []),
        "records": len(records or []),
        "reimbursedRecords": len(paid),
        "reimbursedAmount": round(sum(paid), 2),
        "_receiptDocs": receipts or [],
    }


@router.get("/teams/{team_id}/delete-impact")
async def team_delete_impact(team_id: str, orgId: str | None = None, ownerId: str = Depends(current_owner_id), mongo=Depends(get_mongo)):
    """What deleting this team would permanently destroy (shown in the confirmation dialog)."""
    team_oid, _ = await _team_for_delete(mongo, team_id, orgId, ownerId)
    impact = await _delete_impact(mongo, team_oid)
    impact.pop("_receiptDocs")
    return impact


def _delete_team_data(mongo, team_oid: ObjectId) -> None:
    """Receipts, reimbursement records and the team go in ONE transaction: all deleted, or none."""
    def txn(session):
        mongo[RECEIPTS_COLLECTION].delete_many({"departmentID": team_oid}, session=session)
        mongo[REIMBURSEMENT_COLLECTION].delete_many({"teamInvolvedId": team_oid}, session=session)
        mongo[COLLECTION_NAME].delete_one({"_id": team_oid}, session=session)

    try:
        with mongo.client.start_session() as session:
            session.with_transaction(txn)
    except OperationFailure as exc:
        if exc.code != NO_TRANSACTIONS:
            raise
        # shortcut: a standalone server (no replica set) has no transactions; snapshot, delete, and restore
        # on failure. Not crash-safe like a real transaction: run MongoDB as a replica set (Atlas always is).
        _delete_team_data_compensating(mongo, team_oid)


def _delete_team_data_compensating(mongo, team_oid: ObjectId) -> None:
    steps = [
        (RECEIPTS_COLLECTION, {"departmentID": team_oid}),
        (REIMBURSEMENT_COLLECTION, {"teamInvolvedId": team_oid}),
        (COLLECTION_NAME, {"_id": team_oid}),
    ]
    snapshot = [(name, list(mongo[name].find(query))) for name, query in steps]
    try:
        for name, query in steps:
            mongo[name].delete_many(query)
    except Exception:
        for name, docs in snapshot:
            for doc in docs:
                mongo[name].replace_one({"_id": doc["_id"]}, doc, upsert=True)
        raise


@router.delete("/teams/{team_id}", status_code=204)
async def delete_team(team_id: str, orgId: str | None = None, ownerId: str = Depends(current_owner_id), confirmRecords: bool = False, mongo=Depends(get_mongo), cache: CacheStore = Depends(get_cache_redis)):
    team_oid, team_org_str = await _team_for_delete(mongo, team_id, orgId, ownerId)
    impact = await _delete_impact(mongo, team_oid)
    if impact["records"] and not confirmRecords:
        raise HTTPException(status_code=409, detail=f"This team has {impact['records']} reimbursement record(s) that would be deleted forever. Confirm to delete them.")
    try:
        await run_in_threadpool(_delete_team_data, mongo, team_oid)
    except PyMongoError:
        # includes servers without transaction support: refuse rather than delete part of the data
        raise HTTPException(status_code=500, detail="Could not delete the team. Nothing was deleted.")
    # committed: now clean up what a DB transaction can't cover (storage files, caches). Best-effort:
    # a stray file is harmless, and the team data is already gone.
    for receipt in impact["_receiptDocs"]:
        storage_path = receipt.get("storagePath")
        if storage_path:
            try:
                await run_in_threadpool(supabase_ops.delete_receipt, storage_path)
            except Exception:
                pass
            await cache.delete(cache.key_builder(str(receipt["_id"]), f"thumb:{storage_path}"))
    await cache.delete(cache.key_builder(str(team_oid), RECEIPTS_CACHE_KEY_NAME))
    await cache.delete(cache.key_builder(team_org_str, CACHE_KEY_NAME))
    return Response(status_code=204)