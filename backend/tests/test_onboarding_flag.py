"""Self-check for the onboarding-tour flag. Run from backend/:  uv run python tests/test_onboarding_flag.py

No database: checks the API shape of a user and the PATCH model.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from bson import ObjectId
from pydantic import ValidationError

from models.user import UserUpdate
from services import users

old_user = {"_id": ObjectId(), "settings": {"currency": "USD"}}  # made before the flag existed
assert users.public(old_user)["settings"]["onboardingDone"] is False
assert users.public(old_user)["settings"]["currency"] == "USD"

done_user = {"_id": ObjectId(), "settings": {"onboardingDone": True}}
assert users.public(done_user)["settings"]["onboardingDone"] is True

assert UserUpdate(settings={"onboardingDone": True}).model_dump(exclude_none=True) == {"settings": {"onboardingDone": True}}
try:
    UserUpdate(settings={"somethingElse": True})
    raise AssertionError("unknown settings key must be rejected")
except ValidationError:
    pass

print("onboarding flag checks passed")
