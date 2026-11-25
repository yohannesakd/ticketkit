---
name: verify-session-lock
description: "Model-check the ticket session state lock (with_state_lock in scripts/lib/state-lock.sh) with TLA+ and TLC. Use after changes to the lock, its callers, or any writer of .ticket-workspace.json, or before you rely on the lock."
---

# Verify the session state lock

This skill checks the lock that guards `.ticket-workspace.json` in a ticket root.
The check is a TLA+ model (`SessionLock.tla`) that TLC explores within fixed bounds.
A passing model does not prove the shell code. It proves the property for the model, and the model matches the code only as far as the mapping below says.

## Property

Two requirements, checked as TLC invariants:

1. **MutualExclusion.** At most one process changes `.ticket-workspace.json` at a time. A process is inside from lock acquisition until its `mv` completes.
2. **NoLostRecord.** A session record that a completed update wrote stays in the file. Later updates may add records. They must not remove one.

Supporting check: **OnlyOwnLockRemoved.** `rm -f "$lock"` never deletes a lock file that holds another process's PID.

User harm: a lost record removes a registered worker session from the history. Takeover then reads an incomplete lineage, and `prepare` can name the wrong predecessors.

## Current result

All three properties hold in every config at commit `3c343d1`.

| Config | Faults | Expected result |
| --- | --- | --- |
| `crash.cfg` | whole-command kill with no trap (group SIGKILL, power loss), stale-lock reclaim, legacy directory lock, timeout, error exit | pass |
| `parent-kill.cfg` | crash faults, plus a signal that kills only the main shell | pass |
| `group-signal.cfg` | crash faults, plus HUP, INT, or TERM to the process group while the traps are set | pass |
| `init-writer.cfg` | crash faults, with `p3` running the init launch-profile rewrite under the lock | pass |

`run.sh` also runs nine reachability probes. Each probe states that one event never happens, so each must be violated. Together they show that the passing runs reach these events:

- `crash.cfg`: a stale-lock reclaim, and two concurrent reclaims of one stale lock
- `crash.cfg`: the legacy `rmdir`, a timeout, and an acquisition after an error exit
- `crash.cfg`: two completed updates
- `parent-kill.cfg`: a holder loses its main shell, and another process later takes the lock
- `group-signal.cfg`: a signal ends a holder, and another process later takes the lock
- `init-writer.cfg`: init rewrites the state after another update committed a record

If a change makes a check fail, update the model from the code first. Then decide whether the failure is a product bug. Do not change an expectation to get a pass.

## Run

Requirements: Java 17 or later, and `tla2tools.jar` 1.7.4 (sha256 recorded in `run.sh`). The default jar path is `~/.local/share/tla/tla2tools-1.7.4.jar`. Set `TLA2TOOLS` for another path and `JAVA` for another Java binary.

```sh
.agents/skills/verify-session-lock/run.sh [OUTPUT_DIR]
```

The script copies the model into `OUTPUT_DIR` (default: a new folder under `$TMPDIR`) and runs TLC there. It writes nothing in the repository. One run takes about two minutes on an Apple silicon laptop. The largest config, `parent-kill.cfg`, explores 3,797,568 distinct states.

Exit status:

- `0`: every result matches the table, and covered source matches the confirmed commit.
- `1`: a result differs, or the jar or `/usr/bin/shlock` is not the recorded one. Read `OUTPUT_DIR/<check>/tlc.log`.
- `2`: every result matches, but covered source changed or a new file names the state file. Reconcile before you trust the result.

Evidence: each check writes `OUTPUT_DIR/<check>/tlc.log`, with the counterexample trace for a violation. Cleanup: delete `OUTPUT_DIR`.

Claude Code finds this skill through the link `.claude/skills/verify-session-lock`, which points to this folder.

## Before you trust a rerun

The model does not read the shell code. A source change does not change the result until a person updates the model.

1. Compare covered source with the confirmed commit. Include staged, unstaged, and untracked changes: `git diff 3c343d1 -- <covered files>` and `git status --short`.
2. Look for new writers of `.ticket-workspace.json` and new users of `.local/ticket-session.lock`. `run.sh` lists new files that name either path.
3. For each relevant change, follow [maintain-formal-verification-skill](../../../bundle/skills/maintain-formal-verification-skill/SKILL.md).
4. Advance the confirmed commit in this file and in `run.sh` only after the mapping is current and every check matches.

Covered files: `scripts/lib/state-lock.sh`, `scripts/ticket-session`, `scripts/lib/ticket-session-state.jq`, `scripts/init-ticket-workspace.sh`, `scripts/restore-ticket-workspace.sh`, `scripts/archive-ticket-workspace.sh`, `scripts/ticket-handoff.sh`, `scripts/lib/ticket-workspace.sh`.

To explain a result as a chart and numbered failure paths, use the [statechart](../../../bundle/skills/statechart/SKILL.md) skill on `SessionLock.tla` with `explain.cfg` and `SessionLock.map.mjs`. Do not render PNG files; that step installs packages. `explain.cfg` uses two processes and one attempt, so its graph has 3,740 states.

## Source mapping

Line numbers refer to commit 3c343d1. `state-lock.sh` means `scripts/lib/state-lock.sh`.

| Model action | Source |
| --- | --- |
| `LegacyTest`, `LegacyRecover` | `state-lock.sh:15-23`: `[[ -d "$lock" ]]`, `stat`, `rmdir` when the directory is at least 30 s old. A vanished path makes `stat` fail, and errexit ends the command. |
| `StartAttempt` | `state-lock.sh:29-37`: `owner` is the subshell's PID; retry loop and timeout `die`. shlock `xtmpfile` writes the owner PID into a new temporary file. |
| `OwnerAlive` | `state-lock.sh:29,31`: `shlock -p "$owner"`. The lock is valid while the `with_state_lock` subshell lives. |
| `LinkTmp`, `Acquire` | shlock `mklock`: `link(tmp, file)`, then `stat(tmp)` must show two links. `state-lock.sh:41-44` then set the traps. |
| `CheckLock` | shlock `cklock`: read the PID, `kill(pid, 0)`. A missing file counts as valid. A directory fails the attempt. |
| `LinkTmp2`, `VerifyLock`, `UnlinkStale` | shlock stale removal: `link(file, tmp-2)`, check the inode and a link count of 2, `unlink(file)`, `unlink(tmp-2)`, retry the link. |
| `FailAttempt` | shlock `out`: `unlink(tmp)`, exit 1. `state-lock.sh:35` sleeps. |
| `ReadState` | `jq ... > "$tmp"` in `migrate_locked` (`scripts/ticket-session:82`), `adopt_locked` (:146), `register_locked` (:342), and `write_launch_profile_locked` (`scripts/init-ticket-workspace.sh:403`). Its error branch is `die`, which runs the EXIT trap. |
| `WriteState` | `mv "$tmp" "$state"` (`scripts/ticket-session:100, :161, :370`) or `mv "$workspace_state_tmp" "$workspace_state"` (`scripts/init-ticket-workspace.sh:429`). The init rewrite keeps the records it read and adds none. Its `cmp -s` at :426 skips an unchanged write. |
| `Release` | `"$@"` returns and the subshell exits. The EXIT trap at `state-lock.sh:41` runs `rm -f "$lock"`, which removes the file at the path, whoever owns it. |
| `Kill` | The main shell, the subshell, and their children die together: SIGKILL to the process group, power loss, or reboot. No trap runs. The lock file and shlock temporary files stay. |
| `ParentKill` | A signal to the main shell PID only. The `( )` subshell keeps running and keeps the lock, because the lock names its PID. |
| `GroupSignal` | HUP, INT, or TERM to the process group after the traps are set. The main shell exits. The subshell's trap (`state-lock.sh:42-44`) runs `exit`, the EXIT trap removes the lock, and the update stops. A signal during `jq` or `mv` kills that child first. A signal before the traps are set ends the subshell as in `Kill`. |

Callers that take the lock: `scripts/ticket-session` `command_migrate --apply` (:116), `command_adopt` (:193, :230), `command_prepare` (:251), `command_register` (:490), and `scripts/init-ticket-workspace.sh:441`. Other scripts reach the lock through `ticket-session`: `init-ticket-workspace.sh:434`, `ticket-handoff.sh:214, :238, :475`.

Writers checked and not modeled:

- `init-ticket-workspace.sh:378-398` creates the file only when it does not exist. Locked commands fail before the file exists.
- `restore-ticket-workspace.sh` writes the state only through `init-ticket-workspace.sh` on a new root. It only reads the archived and new state.
- `archive-ticket-workspace.sh`, `prepare-ticket-workspace.sh`, `ticket-handoff.sh`, `scripts/lib/ticket-workspace.sh`, and `runtime/src` (`close-workspace.mjs`, `factory.mjs`, `registry.mjs`) only read the state.
- `ui/scripts/real-server-check.cjs` and `runtime/test/*.mjs` write the state file only for test fixtures.

## Bounds

- Three processes (`p1`, `p2`, `p3`). In `init-writer.cfg`, `p3` runs the init rewrite.
- `MaxAttempts = 2` shlock attempts per process. The source uses 100 attempts, 0.05 s apart. Two attempts are enough to reach a retry and a timeout.
- Six inode numbers (three processes times two attempts).
- TLC treats permutations of the record writers as one state (`SYMMETRY Symmetry`). They behave the same, so this is sound for the invariants.
- Distinct states: `crash.cfg` 580,688; `parent-kill.cfg` 3,797,568; `group-signal.cfg` 906,816; `init-writer.cfg` 1,513,485.
- Each config adds one fault class to the crash faults. `run.sh` does not check fault combinations.
- `GroupSignal` needs a live main shell, so no config sends a group signal after a parent-only kill.
- One-off result on 2026-11-25: `init-writer.cfg` with all faults, and `GroupSignal` guarded by `subAlive[p]`, passed. It explored 13,589,170 distinct states in 187 s. It is not in `run.sh` because of its cost.

## Assumptions and exclusions

- `register_locked` and `adopt_locked` add their own session record. `register` only appends, and `migrate` keeps every complete record (`scripts/lib/ticket-session-state.jq`).
- `migrate_locked` is a locked update that adds no record, like the init rewrite. `init-writer.cfg` checks this shape through `p3`.
- Inode numbers are not reused within a run. APFS assigns increasing object IDs. Inode reuse would weaken the shlock inode check.
- PIDs are not reused while a stale lock exists. PID reuse makes a stale lock look valid, which delays progress but keeps safety.
- No process from an older ticketkit version holds the legacy directory lock. The 30-second rule assumes that such a holder finishes within 30 seconds.
- The model leaves out shlock checks that only fail the attempt (ctime and the first link-count check). This adds behaviors, so safety results stay conservative.
- `stat` and `rmdir` in the legacy recovery are one step. Only a legacy holder creates a directory at the path.
- A child of the subshell dies with it. Not modeled: SIGKILL to the subshell PID alone while its `mv` child runs. The child could then complete its rename after another process reclaimed the lock. Only a person who reads the PID from the lock file and kills that PID would do this.
- The model checks safety only. It does not check progress. Known progress gaps: a reused PID, or a `shlock<pid>-2` link left by a crash inside shlock, can block the lock until a person removes it.
- `archive-ticket-workspace.sh` moves the whole ticket root. A command that runs during the move is outside the model.
- The writer search matched the literal names `.ticket-workspace.json` and `ticket-session.lock`, and the `state_path` helper. A tool that copies or replaces the whole ticket root without naming the file would not appear.

## Findings history

At `35e2ca6`, the model found three ways to lose a record. Commit `3c343d1` fixes all three, and the reconciled model passes:

1. Parent-only kill. The lock recorded the main shell's `$$`, so another command reclaimed it while the subshell still wrote. The lock now records the subshell's PID.
2. Group signal. The trap removed the lock and did not exit, so the update continued without the lock. The HUP, INT, and TERM traps now exit.
3. Unlocked init rewrite. `init-ticket-workspace.sh` rewrote the state without the lock. It now runs `write_launch_profile_locked` under `with_state_lock`.

Scratch replays with the real `scripts/lib/state-lock.sh` at `3c343d1` confirmed each fault behavior:

- Parent-only kill: both records stayed. The pre-fix lock lost one.
- TERM or HUP to the group during the critical section: the write stopped and the lock was removed. Before the fix, the write continued with no lock.
- SIGINT to the group during the critical section: the write stopped, the lock was removed, and the main shell exited with status 130.

The repository does not keep the 35e2ca6 model or the replays. They were in a session scratch folder only.

## Failure detection

Recorded on 2026-11-25 against `3c343d1`. Each broken variant was made in a scratch copy, then the matching model change was made by hand from the broken source:

| Broken source | Model change | Result |
| --- | --- | --- |
| A: `shlock -p "$$"` in `state-lock.sh:31` | `OwnerAlive` reads the main shell's liveness | `parent-kill.cfg` violates MutualExclusion. NoLostRecord alone and OnlyOwnLockRemoved alone also fail. |
| B: `trap 'rm -f "$lock"' EXIT HUP INT TERM`, with no `exit` | `GroupSignal` removes the lock and the update continues | `group-signal.cfg` violates MutualExclusion. NoLostRecord alone also fails. |
| C: init calls `write_launch_profile_locked` without `with_state_lock` | init enters the critical section without the lock and removes nothing | `init-writer.cfg` violates MutualExclusion. NoLostRecord alone also fails. |
| V1: no timeout `die` at `state-lock.sh:37` | the timeout branch enters the critical section | `crash.cfg` violates MutualExclusion. |
| V2: `command_adopt` builds the new state before the lock | the read moves before lock acquisition | `crash.cfg` violates NoLostRecord. |

After the variants, the unchanged model gave the same results as before.

## Tool versions and identity

- TLC from `tla2tools.jar` 1.7.4, sha256 `936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88`.
- OpenJDK 17.0.20.
- `/usr/bin/shlock` on macOS 26.5.2 (build 25F84): NetBSD `shlock.c` 1.15 with the inode and link-count checks. `run.sh` checks for these strings.
- GNU bash 5.3.9 (the scripts use `#!/usr/bin/env bash`). The trap and subshell behavior was observed with this version.

Last confirmed source commit: `3c343d1`. The previous record was `35e2ca6`; the model was reconciled with the diff between them.
