// Chart labels for SessionLock (reduced explain config: two commands, one attempt each).
export const readerActions = [];

const NAMES = { p1: "A", p2: "B" };
const WAIT = new Set(["lg1", "lg2", "mk", "link", "got", "ck", "lnk2", "vfy", "unl", "fail", "fail_notmp"]);

function phase(v, p) {
	const pc = v.pc[p];
	let text;
	if (WAIT.has(pc)) text = "waiting";
	else if (pc === "cs_read") text = "in lock";
	else if (pc === "cs_write") text = "read state";
	else if (pc === "rel") text = "about to remove lock";
	else if (pc === "timedout") text = "timed out";
	else text = "finished";
	if (!v.mainAlive[p] && pc !== "done" && pc !== "timedout") text += " (main shell gone)";
	return `${NAMES[p]} ${text}`;
}

function lockText(v) {
	if (v.lock.kind === "none") return "no lock file";
	if (v.lock.kind === "dir") return "legacy lock";
	return `lock file of ${NAMES[v.owner[v.lock.ino]]}`;
}

function records(v) {
	const saved = v.file.map((p) => NAMES[p]).sort().join(", ");
	return saved ? `saved ${saved}` : "no records";
}

export function state(v, facts) {
	return `${phase(v, "p1")}; ${phase(v, "p2")}; ${lockText(v)}; ${records(v)}`;
}

const STEPS = {
	Acquire: "takes lock",
	CheckLock: "checks lock owner",
	FailAttempt: "retries",
	GroupSignal: "HUP, INT, or TERM ends it",
	LegacyRecover: "removes old legacy lock",
	LegacyTest: "starts command",
	LinkTmp: "creates lock file",
	LinkTmp2: "pins stale lock",
	ParentKill: "main shell killed",
	ReadState: "reads state",
	Release: "removes lock file",
	StartAttempt: "starts shlock",
	UnlinkStale: "deletes stale lock",
	VerifyLock: "verifies stale lock",
	WriteState: "writes state",
	Kill: "process killed",
	Tick: "30 s pass",
};
export function step(action, before, after) {
	const who = ["p1", "p2"].find((p) => before.pc[p] !== after.pc[p] || before.mainAlive[p] !== after.mainAlive[p]);
	let name = STEPS[action] ?? action;
	if (action === "ReadState" && who && after.pc[who] === "rel") name = "fails and exits";
	return who ? `${NAMES[who]} ${name}` : name;
}

export function cause(v, facts, invariant) {
	if (invariant === "MutualExclusion") return "two commands change the session state at once";
	if (invariant === "NoLostRecord") return "a session that a finished command saved is gone";
	if (invariant === "OnlyOwnLockRemoved") return "a command deleted a lock that another command holds";
	return null;
}
