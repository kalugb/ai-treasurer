"""Who may do what inside an organization. The rules are pure functions (no database) so they can be tested
role by role; the database helpers at the bottom only load a membership.

Roles: owner > admin > member. Owner and admin hold every permission implicitly. A member holds only
the permissions stored on their membership row.
"""
from bson import ObjectId

OWNER, ADMIN, MEMBER = "owner", "admin", "member"
ROLES = (OWNER, ADMIN, MEMBER)
_RANK = {MEMBER: 0, ADMIN: 1, OWNER: 2}

MEMBERS_COLLECTION = "orgMembers"

# New permission = one more entry here (and a check where it is used). No schema change: the map is stored as is.
PERMISSION_DEFAULTS: dict = {
    "teams.access": [],  # "all" or a list of team ids
    "teams.write": False,
    "receipts.write": False,
    "google_drive.sync": [],  # "all" or a list of team ids; [] means no teams
}
_BOOL_KEYS = {"teams.write", "receipts.write"}
# Not stored: whoever can open a team can read its receipts. Owner and admin pass this too.
DERIVED_KEYS = {"receipts.read"}


def role_at_least(role: str | None, minimum: str) -> bool:
    return role in _RANK and _RANK[role] >= _RANK[minimum]


def is_privileged(role: str | None) -> bool:
    return role_at_least(role, ADMIN)


def valid_permission(key: str, value) -> bool:
    """True when `key` is a known permission and `value` has the right shape for it."""
    if key not in PERMISSION_DEFAULTS:
        return False
    if key in _BOOL_KEYS:
        return isinstance(value, bool)
    if key == "teams.access":
        return value == "all" or (isinstance(value, list) and all(isinstance(v, str) for v in value))
    if key == "google_drive.sync":
        return value == "all" or (isinstance(value, list) and all(isinstance(v, str) for v in value))
    return False


def clean_permissions(raw: dict | None) -> dict:
    """A member's full permission map: stored values over the defaults (unknown stored keys are dropped)."""
    stored = raw or {}
    return {k: (stored[k] if k in stored and valid_permission(k, stored[k]) else (list(d) if isinstance(d, list) else d))
            for k, d in PERMISSION_DEFAULTS.items()}


def allowed_team_ids(member: dict | None, all_team_ids: list[str]) -> set[str]:
    """Team ids the member may open. Owner and admin: every team."""
    if not member:
        return set()
    if is_privileged(member.get("role")):
        return set(all_team_ids)
    access = clean_permissions(member.get("permissions"))["teams.access"]
    return set(all_team_ids) if access == "all" else set(access) & set(all_team_ids)


def has_permission(member: dict | None, key: str, team_id: str | None = None) -> bool:
    """Does this membership allow `key`? For team-scoped keys pass the team id."""
    if not member or member.get("role") not in _RANK:
        return False
    if is_privileged(member["role"]):
        return key in PERMISSION_DEFAULTS or key in DERIVED_KEYS
    perms = clean_permissions(member.get("permissions"))
    if key == "teams.access":
        return perms["teams.access"] == "all" or (team_id is not None and team_id in perms["teams.access"])
    if key == "teams.write":
        return perms["teams.write"] is True and (team_id is None or has_permission(member, "teams.access", team_id))
    if key == "receipts.write":
        return perms["receipts.write"] is True and (team_id is None or has_permission(member, "teams.access", team_id))
    if key == "receipts.read":  # receipts follow team access: no team access, no receipts
        return has_permission(member, "teams.access", team_id) if team_id is not None else bool(perms["teams.access"])
    # google_drive.sync: owner and admin always have it; members need explicit grant.
    if key == "google_drive.sync":
        if is_privileged(member["role"]):
            return True
        # For members, check the stored permissions (not cleaned via PERMISSION_DEFAULTS,
        # because the default "all" would give everyone sync access).
        stored = member.get("permissions") or {}
        sync_perm = stored.get("google_drive.sync")
        if sync_perm is None:
            return False
        if sync_perm == "all":
            return True
        if isinstance(sync_perm, list) and team_id is not None:
            return team_id in sync_perm
        return False
    return False


def can_modify_member(actor_role: str | None, target_role: str | None) -> bool:
    """May `actor_role` change permissions of / remove a person with `target_role`? Owner: anyone but themselves
    is checked by the caller. Admin: members only (never an admin or the owner). Member: nobody."""
    if actor_role == OWNER:
        return target_role in (ADMIN, MEMBER)
    if actor_role == ADMIN:
        return target_role == MEMBER
    return False


def can_change_role(actor_role: str | None, target_role: str | None, new_role: str | None) -> bool:
    """Promote/demote: owner only, between member and admin. Nobody becomes owner this way (use a transfer)."""
    return actor_role == OWNER and {target_role, new_role} == {ADMIN, MEMBER}


def can_grant(actor_role: str | None, target_role: str | None, key: str) -> bool:
    """May the actor set `key` on the target? The target must be a member the actor can modify;
    permissions are never granted to admins (they hold them all)."""
    return target_role == MEMBER and can_modify_member(actor_role, target_role) and key in PERMISSION_DEFAULTS


def can_manage_requests(role: str | None) -> bool:
    return is_privileged(role)


def can_set_drive_folder(role: str | None) -> bool:
    return role == OWNER


def can_delete_org(role: str | None) -> bool:
    return role == OWNER


def can_leave(role: str | None) -> bool:
    return role in (ADMIN, MEMBER)  # the owner transfers ownership first


def get_membership(db, org_oid: ObjectId, user_key: str | None) -> dict | None:
    if db is None or not user_key:
        return None
    return db[MEMBERS_COLLECTION].find_one({"orgId": org_oid, "userId": user_key})
