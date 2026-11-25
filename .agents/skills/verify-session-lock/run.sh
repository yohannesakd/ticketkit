#!/usr/bin/env bash
# Rerun the session state lock model and compare each result with its
# recorded expectation. See SKILL.md for the property and the mapping.
#
# Usage: run.sh [OUTPUT_DIR]
# Environment: TLA2TOOLS (path to tla2tools.jar 1.7.4), JAVA (java binary).
# Exit status:
#   0  every result matches its expectation and covered source is unchanged
#   1  a result differs from its expectation, or a tool or input check failed
#   2  every result matches, but covered source differs from the recorded commit
set -euo pipefail

SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
JAR="${TLA2TOOLS:-$HOME/.local/share/tla/tla2tools-1.7.4.jar}"
JAVA="${JAVA:-java}"
OUT="${1:-$(mktemp -d "${TMPDIR:-/tmp}/verify-session-lock.XXXXXX")}"

CONFIRMED_COMMIT=3c343d1
JAR_SHA256=936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88
COVERED=(
  scripts/lib/state-lock.sh
  scripts/ticket-session
  scripts/lib/ticket-session-state.jq
  scripts/init-ticket-workspace.sh
  scripts/restore-ticket-workspace.sh
  scripts/archive-ticket-workspace.sh
  scripts/ticket-handoff.sh
  scripts/lib/ticket-workspace.sh
)
# Files that named the state file or the lock at CONFIRMED_COMMIT.
KNOWN_REFERRERS="bundle/skills/session-takeover/SKILL.md
runtime/README.md
runtime/src/close-workspace.mjs
runtime/src/factory.mjs
runtime/src/registry.mjs
runtime/test/close-workspace.test.mjs
runtime/test/safety.test.mjs
scripts/archive-ticket-workspace.sh
scripts/init-ticket-workspace.sh
scripts/lib/state-lock.sh
scripts/lib/ticket-workspace.sh
scripts/prepare-ticket-workspace.sh
scripts/restore-ticket-workspace.sh
scripts/tests/ticket-workspace.test.py
scripts/ticket-handoff.sh
scripts/ticket-session
skills/ticket-manager/references/takeover.md
skills/ticket-runtime/SKILL.md
ui/scripts/real-server-check.cjs"

# config|invariants (empty = use the file)|expected result
CHECKS="crash||pass
parent-kill||pass
group-signal||pass
init-writer||pass
crash|ProbeReclaim|violates ProbeReclaim
crash|ProbeLegacyRmdir|violates ProbeLegacyRmdir
crash|ProbeTimeout|violates ProbeTimeout
crash|ProbeTrapCleanup|violates ProbeTrapCleanup
crash|ProbeConcurrentReclaim|violates ProbeConcurrentReclaim
crash|ProbeTwoCommits|violates ProbeTwoCommits
parent-kill|ProbeParentKillHandover|violates ProbeParentKillHandover
group-signal|ProbeSignalHandover|violates ProbeSignalHandover
init-writer|ProbeInitAfterCommit|violates ProbeInitAfterCommit"

status=0
mkdir -p "$OUT"
echo "output: $OUT"

# Tool and environment identity.
[[ -f "$JAR" ]] || { echo "FAIL tla2tools.jar not found: $JAR" >&2; exit 1; }
actual_sha="$(shasum -a 256 "$JAR" | awk '{print $1}')"
if [[ "$actual_sha" != "$JAR_SHA256" ]]; then
  echo "FAIL tla2tools.jar sha256 $actual_sha is not the recorded 1.7.4 jar" >&2
  exit 1
fi
echo "java: $("$JAVA" -version 2>&1 | head -1)"
echo "bash: $(bash --version | head -1)"
if strings /usr/bin/shlock 2>/dev/null | grep -q 'lock inode changed'; then
  echo "shlock: NetBSD 1.15 stale-lock checks present"
else
  echo "FAIL /usr/bin/shlock lacks the inode check that the model assumes" >&2
  status=1
fi

# Source drift against the last confirmed commit.
drift=0
if ! git -C "$REPO" cat-file -e "$CONFIRMED_COMMIT^{commit}" 2>/dev/null; then
  echo "DRIFT confirmed commit $CONFIRMED_COMMIT is not in this repository"
  drift=1
elif ! git -C "$REPO" diff --quiet "$CONFIRMED_COMMIT" -- "${COVERED[@]}"; then
  echo "DRIFT covered files differ from $CONFIRMED_COMMIT:"
  git -C "$REPO" diff --stat "$CONFIRMED_COMMIT" -- "${COVERED[@]}"
  drift=1
fi
current_referrers="$(git -C "$REPO" grep -l --untracked -F \
  -e '.ticket-workspace.json' -e 'ticket-session.lock' -- . ':!.agents/skills/verify-session-lock' | sort || true)"
new_referrers="$(comm -13 <(printf '%s\n' "$KNOWN_REFERRERS" | sort) <(printf '%s\n' "$current_referrers"))"
if [[ -n "$new_referrers" ]]; then
  echo "DRIFT new files name the state file or lock; check them for writers:"
  printf '  %s\n' $new_referrers
  drift=1
fi

# Model runs. Each run uses a copy, so TLC writes nothing in the repository.
while IFS='|' read -r config invariants expected; do
  name="$config${invariants:+-$invariants}"
  dir="$OUT/$name"
  mkdir -p "$dir"
  cp "$SKILL_DIR/SessionLock.tla" "$dir/"
  if [[ -n "$invariants" ]]; then
    awk -v inv="$invariants" '
      /^INVARIANTS/ { print; print "    " inv; skip = 1; next }
      skip && /^    / { next }
      { skip = 0; print }' "$SKILL_DIR/$config.cfg" > "$dir/run.cfg"
  else
    cp "$SKILL_DIR/$config.cfg" "$dir/run.cfg"
  fi
  set +e
  (cd "$dir" && "$JAVA" -XX:+UseParallelGC -cp "$JAR" tlc2.TLC \
    -deadlock -workers 1 -metadir "$dir/meta" -config run.cfg SessionLock.tla) > "$dir/tlc.log" 2>&1
  code=$?
  set -e
  if [[ "$code" == 0 ]] && grep -q 'No error has been found' "$dir/tlc.log"; then
    result="pass"
  elif [[ "$code" == 12 ]] && violated="$(sed -n 's/^Error: Invariant \(.*\) is violated\.$/\1/p' "$dir/tlc.log" | head -1)" && [[ -n "$violated" ]]; then
    result="violates $violated"
  else
    result="error (TLC exit $code)"
  fi
  states="$(grep -E '^[0-9]+ states generated' "$dir/tlc.log" | tail -1 | sed -E 's/.*generated, ([0-9]+) distinct.*/\1 distinct states/' || true)"
  if [[ "$result" == "$expected" ]]; then mark="ok"; else mark="MISMATCH"; status=1; fi
  printf '%-8s %-38s %-34s %s\n' "$mark" "$name" "$result" "$states"
done <<< "$CHECKS"

if [[ "$status" != 0 ]]; then
  echo "RESULT: mismatch; read the tlc.log files under $OUT"
  exit 1
fi
if [[ "$drift" != 0 ]]; then
  echo "RESULT: results match, but covered source changed; reconcile before you trust them"
  exit 2
fi
echo "RESULT: all results match their recorded expectations"
