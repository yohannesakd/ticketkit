---------------------------- MODULE SessionLock ----------------------------
(***************************************************************************)
(* The ticket session state lock, with_state_lock in                      *)
(* scripts/lib/state-lock.sh.                                              *)
(*                                                                         *)
(* Each process in Procs runs with_state_lock around one read-modify-write *)
(* of .ticket-workspace.json: migrate_locked, adopt_locked, or            *)
(* register_locked in scripts/ticket-session, or                          *)
(* write_launch_profile_locked in scripts/init-ticket-workspace.sh.       *)
(* The shlock steps follow NetBSD shlock.c 1.15, which is /usr/bin/shlock *)
(* on macOS. SKILL.md maps each action to its source.                     *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets, TLC

CONSTANTS
    Procs,            \* processes that use the lock
    InitProcs,        \* the members of Procs that run init's rewrite
    MaxAttempts,      \* shlock attempts before the timeout (source: 100)
    FaultKill,        \* the whole command dies with no trap (group SIGKILL, power loss)
    FaultParentKill,  \* a signal kills only the main shell
    FaultGroupSignal, \* HUP, INT, or TERM to the process group
    LegacyDirAtStart  \* a legacy directory lock can exist at the start

ASSUME InitProcs \subseteq Procs

MaxIno == Cardinality(Procs) * MaxAttempts
Inos   == 1..MaxIno

NoLock   == [kind |-> "none", ino |-> 0]
DirLock  == [kind |-> "dir",  ino |-> 0]
FileLock(i) == [kind |-> "file", ino |-> i]

Terminal == {"done", "timedout", "failed", "dead"}
InCS     == {"cs_read", "cs_write"}   \* inside "$@"
Holding  == {"cs_read", "cs_write", "rel"}

VARIABLES
    pc,        \* control state of each process
    mainAlive, \* the main shell ($$) is alive
    subAlive,  \* the with_state_lock subshell is alive
    attempt,   \* shlock invocations started by each process
    tmp,       \* inode of the shlock temporary file (0 = none)
    seen,      \* inode that cklock found stale (0 = none)
    tmp2,      \* inode linked under the name shlock<pid>-2 (0 = none)
    lock,      \* what is at .local/ticket-session.lock
    owner,     \* process whose PID is written into each inode
    links,     \* link count of each inode
    nextIno,   \* next inode number; inode numbers are never reused
    dirOld,    \* the legacy directory is at least 30 seconds old
    file,      \* session records in .ticket-workspace.json
    snap,      \* the state each process read
    committed, \* processes whose record-adding write (mv) completed
    events     \* ghost: events seen, for reachability probes

vars == <<pc, mainAlive, subAlive, attempt, tmp, seen, tmp2, lock, owner,
          links, nextIno, dirOld, file, snap, committed, events>>

(* state-lock.sh:29 passes the subshell's PID to shlock -p, so the lock   *)
(* is valid while the subshell lives.                                     *)
OwnerAlive(p) == subAlive[p]

TypeOK ==
    /\ pc \in [Procs -> {"lg1", "lg2", "mk", "link", "got", "ck", "lnk2",
                         "vfy", "unl", "fail", "fail_notmp", "cs_read",
                         "cs_write", "rel"} \cup Terminal]
    /\ mainAlive \in [Procs -> BOOLEAN]
    /\ subAlive \in [Procs -> BOOLEAN]
    /\ attempt \in [Procs -> 0..MaxAttempts]
    /\ tmp \in [Procs -> 0..MaxIno]
    /\ seen \in [Procs -> 0..MaxIno]
    /\ tmp2 \in [Procs -> 0..MaxIno]
    /\ lock \in {NoLock, DirLock} \cup {FileLock(i) : i \in Inos}
    /\ owner \in [Inos -> Procs \cup {"nobody"}]
    /\ links \in [Inos -> 0..(Cardinality(Procs) + 2)]
    /\ file \subseteq Procs
    /\ committed \subseteq Procs

Init ==
    /\ pc = [p \in Procs |-> "lg1"]
    /\ mainAlive = [p \in Procs |-> TRUE]
    /\ subAlive = [p \in Procs |-> TRUE]
    /\ attempt = [p \in Procs |-> 0]
    /\ tmp = [p \in Procs |-> 0]
    /\ seen = [p \in Procs |-> 0]
    /\ tmp2 = [p \in Procs |-> 0]
    /\ lock \in (IF LegacyDirAtStart THEN {NoLock, DirLock} ELSE {NoLock})
    /\ owner = [i \in Inos |-> "nobody"]
    /\ links = [i \in Inos |-> 0]
    /\ nextIno = 1
    /\ dirOld \in BOOLEAN
    /\ file = {}
    /\ snap = [p \in Procs |-> {}]
    /\ committed = {}
    /\ events = {}

Goto(p, s) == pc' = [pc EXCEPT ![p] = s]

Note(e) == events' = events \cup {e}

(* The subshell exits; its PID is no longer alive. *)
SubExits(p) == subAlive' = [subAlive EXCEPT ![p] = FALSE]

(* state-lock.sh:15  [[ -d "$lock" ]] *)
LegacyTest(p) ==
    /\ pc[p] = "lg1"
    /\ Goto(p, IF lock.kind = "dir" THEN "lg2" ELSE "mk")
    /\ UNCHANGED <<mainAlive, subAlive, attempt, tmp, seen, tmp2, lock, owner,
                   links, nextIno, dirOld, file, snap, committed, events>>

(* state-lock.sh:16-22  stat the path, then rmdir if at least 30 s old.   *)
(* stat on a vanished path fails, and errexit ends the subshell.          *)
(* rmdir fails on a lock file. stat and rmdir are one step: no process    *)
(* creates a directory at the path, so nothing can change in between.     *)
LegacyRecover(p) ==
    /\ pc[p] = "lg2"
    /\ CASE lock.kind = "dir" /\ dirOld ->
              /\ lock' = NoLock /\ Goto(p, "mk") /\ Note("legacy_rmdir")
              /\ UNCHANGED subAlive
         [] lock.kind = "none" ->
              /\ UNCHANGED <<lock, events>> /\ Goto(p, "failed") /\ SubExits(p)
         [] OTHER ->
              /\ UNCHANGED <<lock, events, subAlive>> /\ Goto(p, "mk")
    /\ UNCHANGED <<mainAlive, attempt, tmp, seen, tmp2, owner, links, nextIno,
                   dirOld, file, snap, committed>>

(* state-lock.sh:29-37 owner PID and retry loop; shlock xtmpfile writes   *)
(* the owner PID into a new temporary file. After MaxAttempts, die. No    *)
(* trap is set yet, so the lock path is not touched.                      *)
StartAttempt(p) ==
    /\ pc[p] = "mk"
    /\ IF attempt[p] < MaxAttempts
       THEN /\ attempt' = [attempt EXCEPT ![p] = @ + 1]
            /\ tmp' = [tmp EXCEPT ![p] = nextIno]
            /\ owner' = [owner EXCEPT ![nextIno] = p]
            /\ links' = [links EXCEPT ![nextIno] = 1]
            /\ nextIno' = nextIno + 1
            /\ Goto(p, "link")
            /\ UNCHANGED <<events, subAlive>>
       ELSE /\ Goto(p, "timedout") /\ Note("timeout") /\ SubExits(p)
            /\ UNCHANGED <<attempt, tmp, owner, links, nextIno>>
    /\ UNCHANGED <<mainAlive, seen, tmp2, lock, dirOld, file, snap, committed>>

(* shlock.c mklock: link(tmp, file) *)
LinkTmp(p) ==
    /\ pc[p] = "link"
    /\ IF lock.kind = "none"
       THEN /\ lock' = FileLock(tmp[p])
            /\ links' = [links EXCEPT ![tmp[p]] = @ + 1]
            /\ Goto(p, "got")
       ELSE /\ UNCHANGED <<lock, links>>
            /\ Goto(p, "ck")
    /\ UNCHANGED <<mainAlive, subAlive, attempt, tmp, seen, tmp2, owner,
                   nextIno, dirOld, file, snap, committed, events>>

(* shlock.c mklock after the loop: stat(tmp) must show st_nlink == 2,     *)
(* then unlink(tmp). Success ends shlock; state-lock.sh:41-44 set the     *)
(* traps. A signal between the two ends the subshell with no trap, as in  *)
(* Kill.                                                                  *)
Acquire(p) ==
    /\ pc[p] = "got"
    /\ links' = [links EXCEPT ![tmp[p]] = @ - 1]
    /\ tmp' = [tmp EXCEPT ![p] = 0]
    /\ Goto(p, IF links[tmp[p]] = 2 THEN "cs_read" ELSE "fail_notmp")
    /\ events' = IF links[tmp[p]] = 2
                 THEN events
                      \cup (IF "error_exit" \in events
                            THEN {"acquire_after_error"} ELSE {})
                      \cup (IF "parent_kill_holding" \in events
                            THEN {"acquire_after_parent_kill"} ELSE {})
                      \cup (IF "signal_exit" \in events
                            THEN {"acquire_after_signal"} ELSE {})
                 ELSE events
    /\ UNCHANGED <<mainAlive, subAlive, attempt, seen, tmp2, lock, owner,
                   nextIno, dirOld, file, snap, committed>>

(* shlock.c cklock: open, fstat, read the PID, kill(pid, 0).              *)
(* A missing file counts as valid. A directory has a format error and     *)
(* then fails the st_nlink == 1 check. Both end as a failed attempt.      *)
(* Checks that only lead to "goto out" (ctime, st_nlink == 1) are left    *)
(* out; this adds behaviors and keeps safety results conservative.        *)
CheckLock(p) ==
    /\ pc[p] = "ck"
    /\ IF lock.kind = "file" /\ ~OwnerAlive(owner[lock.ino])
       THEN /\ seen' = [seen EXCEPT ![p] = lock.ino] /\ Goto(p, "lnk2")
       ELSE /\ UNCHANGED seen /\ Goto(p, "fail")
    /\ UNCHANGED <<mainAlive, subAlive, attempt, tmp, tmp2, lock, owner, links,
                   nextIno, dirOld, file, snap, committed, events>>

(* shlock.c: link(file, tmp2) *)
LinkTmp2(p) ==
    /\ pc[p] = "lnk2"
    /\ IF lock.kind = "file"
       THEN /\ links' = [links EXCEPT ![lock.ino] = @ + 1]
            /\ tmp2' = [tmp2 EXCEPT ![p] = lock.ino]
            /\ Goto(p, "vfy")
       ELSE /\ UNCHANGED <<links, tmp2>> /\ Goto(p, "fail")
    /\ UNCHANGED <<mainAlive, subAlive, attempt, tmp, seen, lock, owner,
                   nextIno, dirOld, file, snap, committed, events>>

DropTmp2(p) ==
    /\ links' = [links EXCEPT ![tmp2[p]] = @ - 1]
    /\ tmp2' = [tmp2 EXCEPT ![p] = 0]

(* shlock.c: stat(file); same inode as cklock saw and st_nlink == 2.      *)
(* On failure, "goto out2" unlinks tmp2.                                  *)
VerifyLock(p) ==
    /\ pc[p] = "vfy"
    /\ IF lock.kind = "file" /\ lock.ino = seen[p] /\ links[lock.ino] = 2
       THEN /\ Goto(p, "unl") /\ UNCHANGED <<links, tmp2>>
       ELSE /\ DropTmp2(p) /\ Goto(p, "fail")
    /\ UNCHANGED <<mainAlive, subAlive, attempt, tmp, seen, lock, owner,
                   nextIno, dirOld, file, snap, committed, events>>

(* shlock.c: unlink(file) removes whatever is at the path now, then       *)
(* unlink(tmp2), then the while loop retries link(tmp, file).             *)
UnlinkStale(p) ==
    /\ pc[p] = "unl"
    /\ IF lock.kind = "file"
       THEN /\ links' = [links EXCEPT ![lock.ino] = @ - 1, ![tmp2[p]] = @ - 1]
            /\ tmp2' = [tmp2 EXCEPT ![p] = 0]
            /\ lock' = NoLock
            /\ Goto(p, "link")
            /\ Note("reclaim")
       ELSE /\ DropTmp2(p) /\ UNCHANGED <<lock, events>> /\ Goto(p, "fail")
    /\ UNCHANGED <<mainAlive, subAlive, attempt, tmp, seen, owner, nextIno,
                   dirOld, file, snap, committed>>

(* shlock.c "out": unlink(tmp), exit 1; state-lock.sh:35 sleeps.          *)
FailAttempt(p) ==
    /\ pc[p] \in {"fail", "fail_notmp"}
    /\ IF pc[p] = "fail"
       THEN /\ links' = [links EXCEPT ![tmp[p]] = @ - 1]
            /\ tmp' = [tmp EXCEPT ![p] = 0]
       ELSE UNCHANGED <<links, tmp>>
    /\ Goto(p, "mk")
    /\ UNCHANGED <<mainAlive, subAlive, attempt, seen, tmp2, lock, owner,
                   nextIno, dirOld, file, snap, committed, events>>

(* *_locked: jq reads .ticket-workspace.json into a temporary file.       *)
(* A failure (die) here ends the subshell; the EXIT trap removes the lock.*)
ReadState(p) ==
    /\ pc[p] = "cs_read"
    /\ \/ /\ snap' = [snap EXCEPT ![p] = file]
          /\ Goto(p, "cs_write")
          /\ UNCHANGED events
       \/ /\ Goto(p, "rel")
          /\ UNCHANGED snap
          /\ Note("error_exit")
    /\ UNCHANGED <<mainAlive, subAlive, attempt, tmp, seen, tmp2, lock, owner,
                   links, nextIno, dirOld, file, committed>>

(* *_locked: mv "$tmp" "$state". register_locked and adopt_locked add     *)
(* their own session record. init's write_launch_profile_locked keeps the *)
(* records it read and adds none.                                         *)
WriteState(p) ==
    /\ pc[p] = "cs_write"
    /\ IF p \in InitProcs
       THEN /\ file' = snap[p]
            /\ UNCHANGED committed
            /\ events' = IF committed # {}
                         THEN events \cup {"init_write_after_commit"}
                         ELSE events
       ELSE /\ file' = snap[p] \cup {p}
            /\ committed' = committed \cup {p}
            /\ UNCHANGED events
    /\ Goto(p, "rel")
    /\ UNCHANGED <<mainAlive, subAlive, attempt, tmp, seen, tmp2, lock, owner,
                   links, nextIno, dirOld, snap>>

(* rm -f "$lock" by process p, with extra ghost events. It records when   *)
(* the removed file holds another process's PID.                          *)
RemoveLockPath(p, extra) ==
    IF lock.kind = "file"
    THEN /\ links' = [links EXCEPT ![lock.ino] = @ - 1]
         /\ lock' = NoLock
         /\ events' = events \cup extra
                      \cup (IF owner[lock.ino] # p
                            THEN {"removed_other_lock"} ELSE {})
    ELSE /\ UNCHANGED <<links, lock>>
         /\ events' = events \cup extra

(* "$@" returns and the subshell exits. The EXIT trap at state-lock.sh:41 *)
(* runs rm -f "$lock", which removes the file at the path, whoever owns   *)
(* it.                                                                    *)
Release(p) ==
    /\ pc[p] = "rel"
    /\ RemoveLockPath(p, {})
    /\ Goto(p, "done")
    /\ SubExits(p)
    /\ UNCHANGED <<mainAlive, attempt, tmp, seen, tmp2, owner, nextIno, dirOld,
                   file, snap, committed>>

(* Fault: the main shell, the subshell, and their children die with no   *)
(* trap. The lock file, temporary files, and tmp2 links stay.             *)
Kill(p) ==
    /\ FaultKill
    /\ pc[p] \notin Terminal
    /\ Goto(p, "dead")
    /\ mainAlive' = [mainAlive EXCEPT ![p] = FALSE]
    /\ SubExits(p)
    /\ Note("kill")
    /\ UNCHANGED <<attempt, tmp, seen, tmp2, lock, owner, links, nextIno,
                   dirOld, file, snap, committed>>

(* Fault: a signal reaches only the main shell. with_state_lock is a ( )  *)
(* subshell, so it keeps running and keeps its own PID.                   *)
ParentKill(p) ==
    /\ FaultParentKill
    /\ mainAlive[p]
    /\ pc[p] \notin Terminal
    /\ mainAlive' = [mainAlive EXCEPT ![p] = FALSE]
    /\ events' = IF pc[p] \in Holding
                 THEN events \cup {"parent_kill_holding"} ELSE events
    /\ UNCHANGED <<pc, subAlive, attempt, tmp, seen, tmp2, lock, owner, links,
                   nextIno, dirOld, file, snap, committed>>

(* Fault: HUP, INT, or TERM to the process group while the traps are set. *)
(* The main shell exits. The subshell's trap (state-lock.sh:42-44) runs   *)
(* exit, so the EXIT trap removes the lock and the update stops. A signal *)
(* that arrives while jq or mv runs kills that child; a completed mv is   *)
(* WriteState followed by this action from "rel".                         *)
GroupSignal(p) ==
    /\ FaultGroupSignal
    /\ mainAlive[p]
    /\ pc[p] \in Holding
    /\ mainAlive' = [mainAlive EXCEPT ![p] = FALSE]
    /\ RemoveLockPath(p, {"signal_exit"})
    /\ Goto(p, "done")
    /\ SubExits(p)
    /\ UNCHANGED <<attempt, tmp, seen, tmp2, owner, nextIno, dirOld, file,
                   snap, committed>>

(* Time passes: a legacy directory becomes at least 30 seconds old. *)
Tick ==
    /\ ~dirOld
    /\ dirOld' = TRUE
    /\ UNCHANGED <<pc, mainAlive, subAlive, attempt, tmp, seen, tmp2, lock,
                   owner, links, nextIno, file, snap, committed, events>>

Next ==
    \/ \E p \in Procs :
          \/ LegacyTest(p) \/ LegacyRecover(p) \/ StartAttempt(p)
          \/ LinkTmp(p) \/ Acquire(p) \/ CheckLock(p) \/ LinkTmp2(p)
          \/ VerifyLock(p) \/ UnlinkStale(p) \/ FailAttempt(p)
          \/ ReadState(p) \/ WriteState(p) \/ Release(p)
          \/ Kill(p) \/ ParentKill(p) \/ GroupSignal(p)
    \/ Tick

Spec == Init /\ [][Next]_vars

(* The record writers behave the same, so TLC may treat permutations of  *)
(* them as one state. This is sound for the invariants below.             *)
Symmetry == Permutations(Procs \ InitProcs)

-----------------------------------------------------------------------------
(* Required properties *)

(* At most one process is inside its read-modify-write at a time.         *)
MutualExclusion == Cardinality({p \in Procs : pc[p] \in InCS}) <= 1

(* A session record that a completed update wrote stays in the file.      *)
NoLostRecord == committed \subseteq file

(* Supporting check: rm -f "$lock" never removes a lock file that holds   *)
(* another process's PID.                                                 *)
OnlyOwnLockRemoved == "removed_other_lock" \notin events

-----------------------------------------------------------------------------
(* Reachability probes. Each states that an event never happens. A        *)
(* violation proves the model reaches that event, so a pass of the        *)
(* required properties is not vacuous.                                    *)
ProbeReclaim        == "reclaim" \notin events
ProbeLegacyRmdir    == "legacy_rmdir" \notin events
ProbeTimeout        == "timeout" \notin events
ProbeTrapCleanup    == "acquire_after_error" \notin events
ProbeConcurrentReclaim ==
    ~(\E p, q \in Procs :
        p # q /\ pc[p] \in {"lnk2", "vfy", "unl"}
              /\ pc[q] \in {"lnk2", "vfy", "unl"} /\ seen[p] = seen[q])
ProbeTwoCommits     == Cardinality(committed) < 2
\* parent-kill.cfg: a holder loses its main shell, and another process
\* later takes the lock.
ProbeParentKillHandover == "acquire_after_parent_kill" \notin events
\* group-signal.cfg: a signal ends a holder, and another process later
\* takes the lock.
ProbeSignalHandover == "acquire_after_signal" \notin events
\* init-writer.cfg: init rewrites the state after a record was committed.
ProbeInitAfterCommit == "init_write_after_commit" \notin events
=============================================================================
