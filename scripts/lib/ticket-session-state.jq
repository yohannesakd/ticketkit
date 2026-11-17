def launch_profile:
  (.worker.launch_profile // .worker.preferred_launch // {
    harness: (.worker.harness // "codex"),
    model: (.worker.model // (if (.worker.harness // "codex") == "claude" then "opus" else "gpt-6-luna" end)),
    effort: (.worker.effort // "max")
  })
  + (if (.worker.permission_mode // null) == null then {} else {permission_mode: .worker.permission_mode} end);

def current_sessions:
  [(.worker.sessions // [])[]
    | select(
        (.key | type == "string")
        and (.ref | type == "object")
        and (.role | type == "string")
        and (.launch_id | type == "string")
      )];

def legacy_hints:
  [(.worker.sessions // [])[]
    | select(
        ((.key | type) != "string")
        or ((.ref | type) != "object")
        or ((.role | type) != "string")
        or ((.launch_id | type) != "string")
      )
    | {
        source: "legacy-worker-session",
        value: (if (.session_id // .id // null) == null then null else (.session_id // .id | tostring) end),
        harness: (.harness // null),
        reason_unverified: "Legacy record lacks the complete verified session-registration contract."
      }];

def migrate($lifecycle_id; $generation_id):
  . as $old
  | .schema_version = 2
  | .ticket_lifecycle_id = (.ticket_lifecycle_id // $lifecycle_id)
  | .generation_id = (.generation_id // $generation_id)
  | .worker = {
      launch_profile: ($old | launch_profile),
      sessions: ($old | current_sessions),
      legacy_session_hints: (
        (($old.worker.legacy_session_hints // []) + ($old | legacy_hints))
        | unique_by([.source, .harness, .value])
      )
    }
  | if (.worker.legacy_session_hints | length) == 0
    then del(.worker.legacy_session_hints)
    else .
    end;

def register($session):
  ([.worker.sessions[] | select(.launch_id == $session.launch_id)] | first) as $by_launch
  | ([.worker.sessions[] | select(.key == $session.key)] | first) as $by_key
  | if $by_launch != null and $by_launch == $session then .
    elif $by_key != null and $by_key == $session then .
    elif $by_launch != null then error("launch_id is already registered with different metadata")
    elif $by_key != null then error("session key is already registered with different metadata")
    else .worker.sessions += [$session]
    end;

def primary_frontier:
  [.worker.sessions[] | select(.role == "primary-worker")] as $primary
  | ([$primary[].predecessors[]?.key] | unique) as $referenced
  | [$primary[] as $session
      | select(($referenced | index($session.key)) == null)
      | $session];
