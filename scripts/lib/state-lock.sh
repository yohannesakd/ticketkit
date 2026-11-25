# Serializes changes to a ticket's .ticket-workspace.json. ticket-session and
# init-ticket-workspace.sh source this file; the caller defines die.

# Runs "$@" while it holds the ticket's state lock. The function is a subshell,
# so its traps do not replace the caller's.
with_state_lock() (
  local root="$1"
  shift
  local lock="$root/.local/ticket-session.lock"
  mkdir -p "$root/.local"

  # Versions before schema v2 used an ownerless directory lock. Recover only an
  # empty legacy lock that has been untouched long enough that no state mutation
  # can still be using it.
  if [[ -d "$lock" ]]; then
    local legacy_modified now legacy_age
    legacy_modified="$(stat -f '%m' "$lock")"
    now="$(date +%s)"
    legacy_age=$((now - legacy_modified))
    if (( legacy_age >= 30 )) && rmdir "$lock" 2>/dev/null; then
      echo "ticket-session: recovered stale legacy state lock" >&2
    fi
  fi

  # The lock records the PID of this subshell, which does the write, not the main
  # shell's $$. shlock reclaims a lock only when its recorded PID no longer
  # exists, so a write that outlives the main shell keeps its lock.
  local owner attempt acquired=0
  owner="$(exec sh -c 'echo "$PPID"')"
  for attempt in {1..100}; do
    if shlock -p "$owner" -f "$lock" 2>/dev/null; then
      acquired=1
      break
    fi
    sleep 0.05
  done
  [[ "$acquired" == "1" ]] || die "timed out waiting for ticket session state lock"

  # A signal ends the update, and the EXIT trap then removes the lock. Without
  # the exit, the update would continue after the lock was gone.
  trap 'rm -f "$lock"' EXIT
  trap 'exit 129' HUP
  trap 'exit 130' INT
  trap 'exit 143' TERM
  "$@"
)
