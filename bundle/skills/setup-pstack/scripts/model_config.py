#!/usr/bin/env python3
"""Validate or resolve optional pstack role choices without starting model requests."""
import argparse
import json
from pathlib import Path

RUNTIMES = {"codex", "claude-code", "t3"}
ROLES = {
    "feature, refactoring", "bug-fix", "perf-issue", "hillclimb",
    "judgment and prose", "arena runners", "arena cross-judge pool",
    "swarm workers", "interrogate reviewers",
}
COMPARISONS = {"arena runners", "interrogate reviewers"}


def validate_selector(value, runtime=None):
    if value == "inherit-parent":
        return
    if isinstance(value, list):
        if not value:
            raise ValueError("A reviewer or runner panel cannot be empty.")
        for selector in value:
            if isinstance(selector, list):
                raise ValueError("Panel entries must be individual selectors.")
            validate_selector(selector, runtime)
        return
    if not isinstance(value, dict):
        raise ValueError("A role must select inheritance, a model, or a panel.")
    allowed = {"model", "providerInstanceId", "effort"}
    if set(value) - allowed:
        raise ValueError("Unknown selector fields: " + ", ".join(sorted(set(value) - allowed)))
    for field, entry in value.items():
        if not isinstance(entry, str) or not entry.strip():
            raise ValueError(f"{field} must be a nonempty string.")
    if "model" not in value:
        raise ValueError("A selector must name a model.")
    if runtime in {"codex", "claude-code"} and "providerInstanceId" in value:
        raise ValueError("A T3 provider selector cannot be dispatched by a standalone runtime.")
    if value.get("model") == "inherit-parent" and "providerInstanceId" in value:
        raise ValueError("An inherited model cannot switch providers.")


def validate_roles(roles, runtime=None):
    if not isinstance(roles, dict) or set(roles) - ROLES:
        raise ValueError("Roles must be an object containing supported pstack role names.")
    for role, selector in roles.items():
        validate_selector(selector, runtime)
        if isinstance(selector, list) and role not in COMPARISONS | {"arena cross-judge pool"}:
            raise ValueError(f"{role} selects one agent, not a panel.")


def validate(data):
    if not isinstance(data, dict) or data.get("version") != 1 or isinstance(data.get("version"), bool):
        raise ValueError("The configuration must be an object with version 1.")
    if set(data) - {"version", "roles", "runtimes"}:
        raise ValueError("Unknown configuration fields.")
    validate_roles(data.get("roles", {}))
    runtimes = data.get("runtimes", {})
    if not isinstance(runtimes, dict) or set(runtimes) - RUNTIMES:
        raise ValueError("Runtime overrides must use codex, claude-code, or t3.")
    for runtime, override in runtimes.items():
        if not isinstance(override, dict) or set(override) != {"roles"}:
            raise ValueError("Each runtime override must contain a roles object.")
        validate_roles(override["roles"], runtime)


def resolve(data, runtime, role):
    validate(data)
    selector = data.get("runtimes", {}).get(runtime, {}).get("roles", {}).get(
        role, data.get("roles", {}).get(role, ["inherit-parent"] * 2 if role in COMPARISONS else "inherit-parent"))
    validate_selector(selector, runtime)
    return selector


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("validate", "show"))
    parser.add_argument("path", nargs="?", type=Path, default=Path.home() / ".config/pstack/models.json")
    parser.add_argument("--runtime", choices=sorted(RUNTIMES))
    parser.add_argument("--role", choices=sorted(ROLES))
    args = parser.parse_args()
    try:
        if args.path.exists():
            data = json.loads(args.path.read_text(encoding="utf-8"))
        elif args.command == "show":
            data = {"version": 1, "roles": {}}
        else:
            raise ValueError(f"Configuration file does not exist: {args.path}")
        validate(data)
        if args.command == "show":
            if not args.runtime or not args.role:
                parser.error("show requires --runtime and --role")
            print(json.dumps(resolve(data, args.runtime, args.role)))
        else:
            print("Configuration syntax is valid. Runtime availability remains unverified.")
        return 0
    except (OSError, ValueError) as error:
        print(str(error))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
