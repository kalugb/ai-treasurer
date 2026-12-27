"""The currencies a user can pick. Only the symbol changes: amounts are stored as plain numbers and never converted."""

CURRENCIES = {
    "MYR": ("RM", "Malaysian Ringgit"),
    "USD": ("$", "US Dollar"),
    "CAD": ("CA$", "Canadian Dollar"),
    "GBP": ("£", "Pound Sterling"),
}
DEFAULT = "MYR"


def symbol(code: str | None) -> str:
    return CURRENCIES.get(code or DEFAULT, CURRENCIES[DEFAULT])[0]


def name(code: str | None) -> str:
    return CURRENCIES.get(code or DEFAULT, CURRENCIES[DEFAULT])[1]


if __name__ == "__main__":
    assert symbol("USD") == "$" and symbol(None) == "RM" and symbol("XXX") == "RM" and name("GBP") == "Pound Sterling"
    print("currency ok")