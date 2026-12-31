"""Shared input semantics; deliberately separate from hashed model artifact contract."""
import json
import math
from functools import lru_cache
from importlib import resources


@lru_cache(maxsize=1)
def policy():
    return json.loads(resources.files("cardiovanta_ml.contracts").joinpath("physical_input_policy.json").read_text(encoding="utf-8"))["continuous"]


def validate(values, skip=()):
    for name, rule in policy().items():
        if name in skip:  # an input this model does not take
            continue
        value = values[name]
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError(f"{name} must be a finite number")
        try:
            finite = math.isfinite(value)
        except OverflowError:
            finite = False
        if not finite:
            raise ValueError(f"{name} must be a finite number")
        if rule["integer"] and not float(value).is_integer():
            raise ValueError(f"{name} must be a whole number of years")
        if value <= rule["min_exclusive"]:
            raise ValueError(f"{name} must be greater than {rule['min_exclusive']} {rule['unit']}")
        if value > rule["max"]:
            raise ValueError(f"{name} must be {rule['max']} {rule['unit']} or less")
