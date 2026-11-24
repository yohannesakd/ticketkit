// Ticket worker handoff bridge.
//
// Muxy's own socket accepts `open-tab` from any local caller, but a startup
// command needs runtime consent, and consent can only be attributed to an
// installed extension. This background script is that extension: the manager's
// ticket-handoff.sh writes a request file inside the active worktree, and this
// turns it into a terminal tab that runs the prepared worker launcher.
//
// The consent prompt appears the first time a command runs. Choose
// "Allow & remember" and later handoffs open without a prompt.

const REQUEST_SUFFIX = "/muxy-ticketkit-handoff/requests/request.json";
const MAX_REQUEST_AGE_MS = 60000;
const handled = new Set();

function resultPathFor(requestPath) {
  return requestPath.replace(/request\.json$/, "result.json");
}

async function writeResult(requestPath, payload) {
  try {
    await muxy.files.write(resultPathFor(requestPath), JSON.stringify(payload));
  } catch (err) {
    console.error("[ticketkit-handoff] could not write result:", String(err));
  }
}

async function handleRequest(requestPath) {
  let request;
  try {
    request = JSON.parse(await muxy.files.read(requestPath));
  } catch (err) {
    return; // a partial write; the next file.changed event carries the rest
  }

  const id = request && request.id;
  if (typeof id !== "string" || handled.has(id)) return;
  handled.add(id);

  const age = Date.now() - Number(request.createdAt);
  if (!Number.isFinite(age) || age > MAX_REQUEST_AGE_MS) {
    await writeResult(requestPath, { id, ok: false, error: "request expired" });
    return;
  }
  if (typeof request.directory !== "string" || typeof request.command !== "string") {
    await writeResult(requestPath, { id, ok: false, error: "request needs a directory and a command" });
    return;
  }

  try {
    const tab = await muxy.tabs.open({
      kind: "terminal",
      directory: request.directory,
      command: request.command,
    });
    await writeResult(requestPath, { id, ok: true, tab: tab || null });
  } catch (err) {
    await writeResult(requestPath, { id, ok: false, error: String((err && err.message) || err) });
  }
}

muxy.events.subscribe("file.changed", (payload) => {
  const path = payload && payload.path;
  if (typeof path === "string" && path.endsWith(REQUEST_SUFFIX)) {
    handleRequest(path);
  }
});

console.log("[ticketkit-handoff] watching for worker handoff requests");
