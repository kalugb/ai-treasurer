from pydantic import BaseModel, ConfigDict, Field


class CodeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str = Field(min_length=1, max_length=40)


class MemberUpdate(BaseModel):
    """Change a role (owner only) and/or some permissions (only the keys sent are changed)."""
    model_config = ConfigDict(extra="forbid")
    role: str | None = Field(default=None, max_length=10)
    permissions: dict | None = None


class TransferRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    userId: str = Field(min_length=1, max_length=100)


class ActiveOrgRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    orgId: str = Field(min_length=1, max_length=40)
