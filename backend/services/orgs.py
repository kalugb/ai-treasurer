"""Organization data: indexes, the migration from the single-owner model, invite codes, join requests,
member management, ownership transfer and the audit log. All blocking pymongo calls: routers run them in a threadpool.
Who is ALLOWED to do what lives in services/org_access.py; this module applies it to the data."""
import os
import re
import secrets
from datetime import datetime, timedelta, timezone

from bson import ObjectId
from pymongo import ASCENDING, ReturnDocument
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError, OperationFailure

from services import org_access as oa
from services.org_access import ADMIN, MEMBER, MEMBERS_COLLECTION, OWNER
from services.users import USER_COLLECTION

CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0, O, 1, I, L
CODE_LENGTH = 12
_CODE_RE = re.compile(rf"^[{CODE_ALPHABET}]{{{CODE_LENGTH}}}$")
NO_TRANSACTIONS = 20  # IllegalOperation: a standalone server has no transactions


def _hours(name: str, default: int) -> int:
    try:
        return max(1, int(os.getenv(name, default)))
    except ValueError:
        return default


def code_ttl() -> timedelta:
    return timedelta(hours=_hours("INVITE_CODE_TTL_HOURS", 24))


def join_cooldown() -> timedelta:
    return timedelta(hours=_hours("JOIN_COOLDOWN_HOURS", 24))


class OrgError(Exception):
    """A rule was broken. `status` is the HTTP status the router answers with."""

    def __init__(self, status: int, detail: str, **extra):
        super().__init__(detail)
        self.status, self.detail, self.extra = status, detail, extra

ORG_COLLECTION = "organizations"
REQUESTS_COLLECTION = "joinRequests"
AUDIT_COLLECTION = "orgAudit"


def ensure_indexes(db: Database) -> None:
    members = db[MEMBERS_COLLECTION]
    members.create_index([("orgId", ASCENDING), ("userId", ASCENDING)], unique=True, name="uniq_org_user")
    # exactly one owner per organization, guaranteed by the database (also during an ownership transfer)
    members.create_index([("orgId", ASCENDING)], unique=True, name="uniq_org_owner", partialFilterExpression={"role": OWNER})
    members.create_index([("userId", ASCENDING)], name="by_user")
    # one pending request per user per organization
    db[REQUESTS_COLLECTION].create_index([("orgId", ASCENDING), ("userId", ASCENDING)], unique=True, name="uniq_pending_request",
                                         partialFilterExpression={"status": "pending"})
    db[REQUESTS_COLLECTION].create_index([("userId", ASCENDING), ("createdAt", -1)], name="by_user_time")
    db[AUDIT_COLLECTION].create_index([("orgId", ASCENDING), ("at", -1)], name="org_time")
    # invite codes are unique across organizations (sparse: an org without a code yet has no entry)
    db[ORG_COLLECTION].create_index([("inviteCode", ASCENDING)], unique=True, name="uniq_invite_code",
                                    partialFilterExpression={"inviteCode": {"$type": "string"}})


def _owner_key(org: dict) -> str | None:
    return org.get("ownerId", org.get("owner_id", org.get("ownerID")))


def add_owner(db: Database, org_oid, user_key: str) -> None:
    """A new organization's creator becomes its owner. Their first organization also becomes the active one."""
    db[MEMBERS_COLLECTION].insert_one({"orgId": org_oid, "userId": user_key, "role": OWNER, "permissions": {}, "joinedAt": datetime.now(timezone.utc)})
    db[USER_COLLECTION].update_one({"userKey": user_key, "$or": [{"activeOrgId": {"$exists": False}}, {"activeOrgId": None}]},
                                   {"$set": {"activeOrgId": str(org_oid)}})


def migrate_owners(db: Database) -> dict:
    """Every organization gets an owner membership for its current ownerId, and every owner an active organization.
    Safe to run on every start: it only adds what is missing and never changes an existing row."""
    now = datetime.now(timezone.utc)
    added = 0
    for org in db[ORG_COLLECTION].find({}, {"ownerId": 1, "owner_id": 1, "ownerID": 1}):
        owner = _owner_key(org)
        if not owner or db[MEMBERS_COLLECTION].find_one({"orgId": org["_id"], "role": OWNER}, {"_id": 1}):
            continue  # nobody to make owner, or it already has one (e.g. after a transfer)
        res = db[MEMBERS_COLLECTION].update_one(
            {"orgId": org["_id"], "userId": owner},
            {"$setOnInsert": {"role": OWNER, "permissions": {}, "joinedAt": now}},
            upsert=True,
        )
        if res.upserted_id is not None:
            added += 1
    activated = 0
    for row in db[MEMBERS_COLLECTION].find({"role": OWNER}, {"orgId": 1, "userId": 1}):
        res = db[USER_COLLECTION].update_one(
            {"userKey": row["userId"], "$or": [{"activeOrgId": {"$exists": False}}, {"activeOrgId": None}]},
            {"$set": {"activeOrgId": str(row["orgId"])}},
        )
        activated += res.modified_count
    return {"ownersAdded": added, "activeSet": activated}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt: datetime | None) -> datetime | None:
    return dt if dt is None or dt.tzinfo else dt.replace(tzinfo=timezone.utc)  # Mongo returns naive UTC


# ---- audit log (append-only: nothing here updates or deletes a row)

def audit(db: Database, org_oid: ObjectId, actor: str, action: str, target: str | None = None, before=None, after=None, session=None) -> None:
    db[AUDIT_COLLECTION].insert_one({"orgId": org_oid, "actorId": actor, "action": action, "targetUserId": target,
                                     "before": before, "after": after, "at": _now()}, session=session)


def list_audit(db: Database, org_oid: ObjectId, limit: int = 100, skip: int = 0) -> list[dict]:
    rows = list(db[AUDIT_COLLECTION].find({"orgId": org_oid}).sort("at", -1).skip(skip).limit(min(limit, 200)))
    user_ids = {r["actorId"] for r in rows} | {r["targetUserId"] for r in rows if r.get("targetUserId")}
    users = {u["userKey"]: u for u in db[USER_COLLECTION].find({"userKey": {"$in": list(user_ids)}})} if user_ids else {}

    def name(user_id):
        user = users.get(user_id) or {}
        return user.get("displayName") or user.get("username") or ""

    return [{"id": str(r["_id"]), "actorId": r["actorId"], "actorName": name(r["actorId"]), "action": r["action"],
             "targetUserId": r.get("targetUserId"), "targetName": name(r["targetUserId"]) if r.get("targetUserId") else None,
             "before": r.get("before"), "after": r.get("after"), "at": r["at"]} for r in rows]


# ---- invite codes

def new_code() -> str:
    return "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))


def regenerate_code(db: Database, org_oid: ObjectId, actor: str) -> dict:
    """A fresh code; the old one stops working at once. The unique index makes a clash (about 1 in 10^17) a retry."""
    for _ in range(10):
        code, expires = new_code(), _now() + code_ttl()
        try:
            res = db[ORG_COLLECTION].update_one({"_id": org_oid}, {"$set": {"inviteCode": code, "inviteCodeExpiresAt": expires}})
        except DuplicateKeyError:
            continue
        if not res.matched_count:
            raise OrgError(404, "Organization not found")
        audit(db, org_oid, actor, "invite_code.regenerated")  # the code itself is never logged
        return {"code": code, "expiresAt": expires}
    raise OrgError(503, "Could not generate an invite code, try again")


def current_code(db: Database, org_oid: ObjectId) -> dict:
    org = db[ORG_COLLECTION].find_one({"_id": org_oid}, {"inviteCode": 1, "inviteCodeExpiresAt": 1}) or {}
    expires = _aware(org.get("inviteCodeExpiresAt"))
    live = bool(org.get("inviteCode")) and expires is not None and expires > _now()
    return {"code": org["inviteCode"] if live else None, "expiresAt": expires if live else None, "expired": bool(org.get("inviteCode")) and not live}


def find_org_by_code(db: Database, raw: str | None) -> dict | None:
    """The organization for a LIVE code, else None. Unknown, regenerated and expired codes are indistinguishable."""
    code = (raw or "").strip().upper()
    if not _CODE_RE.match(code):
        return None
    org = db[ORG_COLLECTION].find_one({"inviteCode": code})
    expires = _aware(org.get("inviteCodeExpiresAt")) if org else None
    return org if org and expires is not None and expires > _now() else None


# ---- joining

def _owner_name(db: Database, org_oid: ObjectId) -> str:
    owner = db[MEMBERS_COLLECTION].find_one({"orgId": org_oid, "role": OWNER})
    user = db[USER_COLLECTION].find_one({"userKey": owner["userId"]}) if owner else None
    return (user or {}).get("displayName") or (user or {}).get("username") or ""


def preview(db: Database, code: str | None) -> dict | None:
    """What a code holder may see before asking to join: name, how many members, the owner's name. Nothing else."""
    org = find_org_by_code(db, code)
    if org is None:
        return None
    return {"orgName": org.get("orgName", org.get("org_name", "")), "memberCount": db[MEMBERS_COLLECTION].count_documents({"orgId": org["_id"]}),
            "ownerName": _owner_name(db, org["_id"])}


def request_join(db: Database, code: str | None, user_key: str) -> dict:
    org = find_org_by_code(db, code)
    if org is None:
        raise OrgError(404, "Invalid or expired invite code")
    org_oid = org["_id"]
    if db[MEMBERS_COLLECTION].find_one({"orgId": org_oid, "userId": user_key}, {"_id": 1}):
        raise OrgError(409, "You are already a member of this organization")
    last = db[REQUESTS_COLLECTION].find_one({"orgId": org_oid, "userId": user_key, "status": "rejected"}, sort=[("decidedAt", -1)])
    until = _aware(last.get("cooldownUntil")) if last else None
    if until and until > _now():
        raise OrgError(429, "Your last request was declined. You can ask again later.", cooldownUntil=until.isoformat())
    doc = {"orgId": org_oid, "userId": user_key, "status": "pending", "createdAt": _now()}
    try:
        doc["_id"] = db[REQUESTS_COLLECTION].insert_one(doc).inserted_id
    except DuplicateKeyError:  # asking twice is not an error: the first request stays
        doc = db[REQUESTS_COLLECTION].find_one({"orgId": org_oid, "userId": user_key, "status": "pending"})
    return _request_out(doc, org.get("orgName", ""))


def _request_out(doc: dict, org_name: str = "", user: dict | None = None) -> dict:
    out = {"id": str(doc["_id"]), "orgId": str(doc["orgId"]), "orgName": org_name, "status": doc["status"], "createdAt": doc["createdAt"],
           "decidedAt": doc.get("decidedAt"), "cooldownUntil": doc.get("cooldownUntil")}
    if user is not None:
        out.update({"userId": doc["userId"], "username": user.get("username"), "displayName": user.get("displayName") or user.get("username") or ""})
    return out


def my_requests(db: Database, user_key: str) -> list[dict]:
    rows = list(db[REQUESTS_COLLECTION].find({"userId": user_key}).sort("createdAt", -1).limit(50))
    names = {o["_id"]: o.get("orgName", "") for o in db[ORG_COLLECTION].find({"_id": {"$in": [r["orgId"] for r in rows]}}, {"orgName": 1})}
    return [_request_out(r, names.get(r["orgId"], "")) for r in rows]


def pending_requests(db: Database, org_oid: ObjectId) -> list[dict]:
    rows = list(db[REQUESTS_COLLECTION].find({"orgId": org_oid, "status": "pending"}).sort("createdAt", 1))
    users = {u["userKey"]: u for u in db[USER_COLLECTION].find({"userKey": {"$in": [r["userId"] for r in rows]}})}
    return [_request_out(r, user=users.get(r["userId"], {})) for r in rows]


def decide_request(db: Database, org_oid: ObjectId, request_id: ObjectId, approve: bool, actor: str) -> dict:
    """Approve (the user becomes a member with every permission off) or reject (starts the cooldown). Once only."""
    now = _now()
    fields = {"status": "approved" if approve else "rejected", "decidedBy": actor, "decidedAt": now}
    if not approve:
        fields["cooldownUntil"] = now + join_cooldown()
    req = db[REQUESTS_COLLECTION].find_one_and_update({"_id": request_id, "orgId": org_oid, "status": "pending"}, {"$set": fields}, return_document=ReturnDocument.AFTER)
    if req is None:
        raise OrgError(404, "Request not found or already decided")
    if approve:
        try:
            db[MEMBERS_COLLECTION].insert_one({"orgId": org_oid, "userId": req["userId"], "role": MEMBER, "permissions": {}, "joinedAt": now})
        except DuplicateKeyError:
            pass  # became a member some other way meanwhile
        db[USER_COLLECTION].update_one({"userKey": req["userId"], "$or": [{"activeOrgId": {"$exists": False}}, {"activeOrgId": None}]}, {"$set": {"activeOrgId": str(org_oid)}})
    audit(db, org_oid, actor, "join_request.approved" if approve else "join_request.rejected", req["userId"])
    return _request_out(req)


# ---- members

_ROLE_ORDER = {OWNER: 0, ADMIN: 1, MEMBER: 2}


def list_members(db: Database, org_oid: ObjectId) -> list[dict]:
    rows = list(db[MEMBERS_COLLECTION].find({"orgId": org_oid}))
    users = {u["userKey"]: u for u in db[USER_COLLECTION].find({"userKey": {"$in": [r["userId"] for r in rows]}})}
    out = [{"userId": r["userId"], "username": users.get(r["userId"], {}).get("username"),
            "displayName": users.get(r["userId"], {}).get("displayName") or users.get(r["userId"], {}).get("username") or "",
            "role": r["role"], "permissions": oa.clean_permissions(r.get("permissions")), "joinedAt": r.get("joinedAt")} for r in rows]
    return sorted(out, key=lambda m: (_ROLE_ORDER.get(m["role"], 9), m["displayName"].lower()))


def _target(db: Database, org_oid: ObjectId, user_id: str) -> dict:
    row = db[MEMBERS_COLLECTION].find_one({"orgId": org_oid, "userId": user_id})
    if row is None:
        raise OrgError(404, "Member not found")
    return row


def _fix_active_org(db: Database, user_key: str, left_org: ObjectId) -> None:
    """A user who lost an organization must not keep it as the active one: move to another they belong to, or none."""
    other = db[MEMBERS_COLLECTION].find_one({"userId": user_key, "orgId": {"$ne": left_org}}, sort=[("joinedAt", 1)])
    db[USER_COLLECTION].update_one({"userKey": user_key, "activeOrgId": str(left_org)}, {"$set": {"activeOrgId": str(other["orgId"]) if other else None}})


def change_member(db: Database, org_oid: ObjectId, actor: dict, target_id: str, role: str | None = None, permissions: dict | None = None) -> dict:
    """Change a member's role (owner only, member <-> admin) and/or permissions (owner, or an admin for members)."""
    target = _target(db, org_oid, target_id)
    if target["userId"] == actor["userId"]:
        raise OrgError(403, "You cannot change your own role or permissions")
    if role is not None:
        if role not in (ADMIN, MEMBER) or not oa.can_change_role(actor["role"], target["role"], role):
            raise OrgError(403, "You don't have permission to do this")
    if permissions:
        for key, value in permissions.items():
            if not oa.can_grant(actor["role"], target["role"], key):
                raise OrgError(403, "You don't have permission to do this")
            if not oa.valid_permission(key, value):
                raise OrgError(400, f"Invalid value for {key}")
        _check_teams_belong(db, org_oid, permissions.get("teams.access"))
    if role is None and not permissions:
        raise OrgError(400, "Nothing to change")
    before, after = {}, {}
    update: dict = {}
    if role is not None and role != target["role"]:
        before["role"], after["role"] = target["role"], role
        update["role"] = role
        update["permissions"] = {}  # an admin holds everything; a demoted admin starts from the defaults
    if permissions and "permissions" not in update:
        current = oa.clean_permissions(target.get("permissions"))
        changed = {k: v for k, v in permissions.items() if current[k] != v}
        if changed:
            before["permissions"] = {k: current[k] for k in changed}
            after["permissions"] = changed
            update["permissions"] = {**current, **changed}
    if update:
        db[MEMBERS_COLLECTION].update_one({"orgId": org_oid, "userId": target_id, "role": target["role"]}, {"$set": update})
        audit(db, org_oid, actor["userId"], "member.role_changed" if "role" in after else "member.permissions_changed", target_id, before, after)
    return next(m for m in list_members(db, org_oid) if m["userId"] == target_id)


def _check_teams_belong(db: Database, org_oid: ObjectId, access) -> None:
    if not isinstance(access, list) or not access:
        return
    try:
        ids = [ObjectId(a) for a in access]
    except Exception:
        raise OrgError(400, "Invalid team id")
    found = db["departments"].count_documents({"_id": {"$in": ids}, "orgId": {"$in": [org_oid, str(org_oid)]}})
    if found != len(set(ids)):
        raise OrgError(400, "A team in the list does not belong to this organization")


def remove_member(db: Database, org_oid: ObjectId, actor: dict, target_id: str) -> None:
    target = _target(db, org_oid, target_id)
    if target["userId"] == actor["userId"]:
        raise OrgError(403, "Use Leave to leave the organization")
    if not oa.can_modify_member(actor["role"], target["role"]):
        raise OrgError(403, "You don't have permission to do this")
    db[MEMBERS_COLLECTION].delete_one({"orgId": org_oid, "userId": target_id, "role": target["role"]})
    _fix_active_org(db, target_id, org_oid)
    audit(db, org_oid, actor["userId"], "member.removed", target_id, {"role": target["role"], "permissions": oa.clean_permissions(target.get("permissions"))}, None)


def leave(db: Database, org_oid: ObjectId, user_key: str) -> None:
    me = _target(db, org_oid, user_key)
    if not oa.can_leave(me["role"]):
        raise OrgError(403, "The owner must transfer ownership before leaving")
    db[MEMBERS_COLLECTION].delete_one({"orgId": org_oid, "userId": user_key, "role": me["role"]})
    _fix_active_org(db, user_key, org_oid)
    audit(db, org_oid, user_key, "member.left", user_key, {"role": me["role"]}, None)


# ---- ownership transfer

def transfer_ownership(db: Database, org_oid: ObjectId, actor_key: str, new_owner_id: str) -> None:
    """The owner hands the organization to an admin or a member and becomes an admin. There is never a moment with two owners
    (the database refuses it); in a transaction there is never a moment with none either."""
    target = _target(db, org_oid, new_owner_id)
    if actor_key == new_owner_id:
        raise OrgError(400, "You already own this organization")
    members = db[MEMBERS_COLLECTION]

    def swap(session=None):
        old = members.update_one({"orgId": org_oid, "userId": actor_key, "role": OWNER}, {"$set": {"role": ADMIN, "permissions": {}}}, session=session)
        if not old.modified_count:
            raise OrgError(403, "Only the owner can transfer ownership")
        new = members.update_one({"orgId": org_oid, "userId": new_owner_id, "role": target["role"]}, {"$set": {"role": OWNER, "permissions": {}}}, session=session)
        if not new.modified_count:
            raise OrgError(409, "That member changed while transferring, try again")
        db[ORG_COLLECTION].update_one({"_id": org_oid}, {"$set": {"ownerId": new_owner_id}}, session=session)
        audit(db, org_oid, actor_key, "ownership.transferred", new_owner_id, {"owner": actor_key, "newOwnerRole": target["role"]}, {"owner": new_owner_id, "formerOwnerRole": ADMIN}, session=session)

    try:
        with db.client.start_session() as session:
            session.with_transaction(lambda s: swap(s))
    except OperationFailure as exc:
        if exc.code != NO_TRANSACTIONS:
            raise
        # shortcut: a standalone server has no transactions, so the demote and the promote are two writes; if the second fails
        # the old owner is restored. A process killed in between leaves no owner until the transfer is run again.
        try:
            swap()
        except OrgError:
            raise
        except Exception:
            members.update_one({"orgId": org_oid, "userId": actor_key}, {"$set": {"role": OWNER}})
            raise
    _ensure_owner_mirror(db, org_oid)


def _ensure_owner_mirror(db: Database, org_oid: ObjectId) -> None:
    owner = db[MEMBERS_COLLECTION].find_one({"orgId": org_oid, "role": OWNER})
    if owner:
        db[ORG_COLLECTION].update_one({"_id": org_oid}, {"$set": {"ownerId": owner["userId"]}})


# ---- active organization

def set_active_org(db: Database, user_key: str, org_oid: ObjectId) -> None:
    if not db[MEMBERS_COLLECTION].find_one({"orgId": org_oid, "userId": user_key}, {"_id": 1}):
        raise OrgError(403, "Not authorized for this organization")
    db[USER_COLLECTION].update_one({"userKey": user_key}, {"$set": {"activeOrgId": str(org_oid)}})
