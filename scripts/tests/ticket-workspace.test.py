#!/usr/bin/env python3
"""Exercise workspace commands with local Git repositories and stub dependencies."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


TOOLING = Path(__file__).resolve().parents[2]
SCRIPTS = TOOLING / "scripts"


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="ticketkit-workspace-test-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.coordinator = self.root / "workspaces"
        self.coordinator.mkdir()
        self.source = self.root / "source"
        self.source.mkdir()
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.npm_log = self.root / "npm.log"
        self.env = dict(os.environ, TICKETKIT_CONFIG=str(self.coordinator / "ticketkit.json"),
                        PATH=f"{self.bin}:{os.environ['PATH']}",
                        GIT_AUTHOR_NAME="Workspace test", GIT_COMMITTER_NAME="Workspace test",
                        GIT_AUTHOR_EMAIL="fixture@example.test", GIT_COMMITTER_EMAIL="fixture@example.test",
                        FIXTURE_NPM_LOG=str(self.npm_log))
        self.stub("npm", '''if [[ "$1" == "--version" ]]; then echo 1.0.0; exit; fi
[[ "$1" == "ci" ]] || exit 1
echo install >> "$FIXTURE_NPM_LOG"
mkdir -p node_modules/.bin
printf '#!/bin/sh\\nexit 0\\n' > node_modules/.bin/nuxt
chmod +x node_modules/.bin/nuxt''')
        self.stub("dotnet", '''case "$1" in
  restore) ;;
  build) mkdir -p Server/bin/Debug/net9.0; touch Server/bin/Debug/net9.0/Server.dll ;;
  *) exit 1 ;;
esac''')
        self.stub("lsof", '''case "${FIXTURE_LSOF:-clear}" in
  fail) exit 1 ;;
  active) printf 'p123\\nn%s\\n' "$FIXTURE_CWD" ;;
  clear) printf 'p1\\nn/\\n' ;;
esac''')
        self.git(self.source, "init", "-b", "staging")
        (self.source / ".gitignore").write_text(".env\nnode_modules/\nbin/\nobj/\n")
        (self.source / "package.json").write_text('{"name":"fixture"}\n')
        (self.source / "package-lock.json").write_text('{"lockfileVersion":3}\n')
        (self.source / "Server").mkdir()
        (self.source / "Server/Server.csproj").write_text("<Project />\n")
        self.git(self.source, "add", ".")
        self.git(self.source, "commit", "-m", "fixture base")
        self.git(self.source, "remote", "add", "upstream", str(self.source))
        (self.source / ".env").write_text("FIXTURE_ONLY=1\n")
        self.config = dict(
            workspace=dict(base_ref="staging", remote="upstream", branch_pattern="fixture/test-{repo_short}"),
            repos=[dict(name="frontend", short="fe", source=str(self.source), secret_files=[".env"], requires=["backend"],
                        prepare=dict(commands=["npm"], files=["package.json", "package-lock.json"],
                                     inputs=["package.json", "package-lock.json"], toolchain=[["npm", "--version"]],
                                     steps=[["npm", "ci"]], ready=["node_modules/.bin/nuxt"])),
                   dict(name="backend", short="be", source=str(self.source),
                        prepare=dict(commands=["dotnet"], files=["Server/Server.csproj"],
                                     steps=[["dotnet", "restore"], ["dotnet", "build"]],
                                     ready=["Server/bin/Debug/net*/Server.dll"]))])
        self.write_config(self.coordinator)
        self.manifest = dict(ticket_id="TEST-1", title="Workspace fixture", folder_name="TEST-1")
        self.input = self.root / "input.json"
        self.ticket = self.coordinator / "TEST-1"
        self.write_manifest()

    def stub(self, name, body):
        file = self.bin / name
        file.write_text("#!/usr/bin/env bash\nset -euo pipefail\n" + body + "\n")
        file.chmod(0o755)

    def command(self, args, *, env=None, success=True, cwd=None):
        result = subprocess.run([str(arg) for arg in args], env=env or self.env, cwd=cwd or self.root,
                                text=True, capture_output=True, timeout=60)
        if success:
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        else:
            self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
        return result

    def git(self, root, *args):
        return self.command(["git", "-C", root, *args]).stdout.strip()

    def script(self, name, *args, **kwargs):
        return self.command([SCRIPTS / name, *args], **kwargs)

    def write_manifest(self):
        self.input.write_text(json.dumps(self.manifest))

    def write_config(self, root, render=True):
        (root / "ticketkit.json").write_text(json.dumps(self.config))
        if render:
            self.command([TOOLING / "runtime/bin/ticketkit", "render", "--config", root / "ticketkit.json"])

    def resolved_manifest(self):
        """The provisioning manifest init records: ticket facts plus the configured repositories."""
        manifest = json.loads(self.command([TOOLING / "runtime/bin/ticketkit", "manifest", "resolve", self.input]).stdout)
        self.assertEqual([(repo["name"], repo["target"], repo["branch"], repo["copy"]) for repo in manifest["repos"]],
                         [("frontend", "frontend", "fixture/test-fe", [".env"]), ("backend", "backend", "fixture/test-be", [])])
        return manifest

    def bootstrap(self):
        self.script("init-ticket-workspace.sh", self.input)

    def test_invalid_targets_fail_before_provisioning(self):
        for target, message in [("../outside", "repos[0].target must match"), ("backend", "repos[1].target repeats target backend")]:
            with self.subTest(target=target):
                self.config["repos"][0]["target"] = target
                self.write_config(self.coordinator, render=False)
                result = self.script("init-ticket-workspace.sh", self.input, success=False)
                self.assertIn(message, result.stderr)
                self.assertFalse(self.ticket.exists())
        del self.config["repos"][0]["target"]
        self.write_config(self.coordinator)
        self.manifest["repos"] = ["frontend"]
        self.write_manifest()
        result = self.script("init-ticket-workspace.sh", self.input, success=False)
        self.assertIn("requires a declared backend", result.stderr)

    def test_guidance_drift_blocks_provisioning(self):
        # A setting changed after the last render must not reach a new ticket unnoticed.
        self.config["guidance"] = dict(fields=dict(project_name="Changed"))
        self.write_config(self.coordinator, render=False)
        result = self.script("init-ticket-workspace.sh", self.input, success=False)
        self.assertIn(f"changed {self.coordinator / 'AGENTS.md'}", result.stderr)
        self.assertIn("run ticketkit render", result.stderr)
        self.assertFalse(self.ticket.exists())
        self.command([TOOLING / "runtime/bin/ticketkit", "render", "--config", self.coordinator / "ticketkit.json"])
        self.assertIn("# Changed ticket worker guidance", (self.coordinator / "AGENTS.md").read_text())
        self.bootstrap()

    def test_bootstrap_prepare_archive_restore(self):
        resolved = self.resolved_manifest()
        self.bootstrap()
        # Harnesses stop at the ticket repository, so it links the workspace skills and does not commit them.
        for link in (".agents/skills", ".claude/skills"):
            self.assertEqual(os.readlink(self.ticket / link), str(self.coordinator / ".agents/skills"))
        self.assertTrue((self.ticket / ".claude/skills/poteto-mode/SKILL.md").is_file())
        self.assertEqual(self.git(self.ticket, "ls-files", ".agents", ".claude"), "")
        ticket_record = self.ticket / "ticket.md"
        self.assertIn("- Planning: `user`", ticket_record.read_text())
        self.assertIn("- Delivery: `continuous`", ticket_record.read_text())
        self.assertIn("- Updates: `progress`", ticket_record.read_text())
        # A later user choice belongs to the ticket, not the original bootstrap input.
        ticket_record.write_text(ticket_record.read_text().replace("- Planning: `user`", "- Planning: `agent`"))
        self.assertEqual(json.loads((self.ticket / "bootstrap-manifest.json").read_text()), resolved)
        self.assertEqual(self.npm_log.read_text().splitlines(), ["install"])
        frontend = self.ticket / "frontend"
        (frontend / "feature.txt").write_text("application-only change\n")
        self.git(frontend, "add", "feature.txt")
        self.git(frontend, "commit", "-m", "application change")
        self.script("prepare-ticket-workspace.sh", self.ticket)
        self.assertEqual(self.npm_log.read_text().splitlines(), ["install"])
        (frontend / "package-lock.json").write_text('{"lockfileVersion":3,"version":"2"}\n')
        self.script("prepare-ticket-workspace.sh", self.ticket)
        self.assertEqual(self.npm_log.read_text().splitlines(), ["install", "install"])
        self.git(frontend, "add", "package-lock.json")
        self.git(frontend, "commit", "-m", "dependency change")

        self.script("archive-ticket-workspace.sh", "--dry-run", self.ticket)
        self.script("archive-ticket-workspace.sh", self.ticket)
        archive, = (self.coordinator / "archive").iterdir()
        self.assertEqual(json.loads((archive / "bootstrap-manifest.json").read_text()), resolved)
        self.git(self.ticket, "bundle", "verify", str(archive / "ticket-history.bundle"))
        self.assertTrue(frontend.exists(), "snapshot archive must preserve live worktrees")

        # Restore into another fixture coordinator without deleting the live fixture.
        restored_root = self.root / "restored"
        archived_copy = restored_root / "archive" / archive.name
        shutil.copytree(archive, archived_copy)
        self.write_config(restored_root)
        env = dict(self.env, TICKETKIT_CONFIG=str(restored_root / "ticketkit.json"))
        self.script("restore-ticket-workspace.sh", archived_copy, env=env)
        restored = restored_root / "TEST-1"
        state = json.loads((restored / ".ticket-workspace.json").read_text())
        restored_manifest = json.loads((restored / "bootstrap-manifest.json").read_text())
        self.assertEqual(restored_manifest["repos"], state["repos"])
        self.assertTrue(state["repos"][0]["branch"].startswith("fixture/test-fe-reopen-"), state["repos"][0]["branch"])
        self.assertEqual(self.git(restored / "frontend", "rev-parse", "HEAD"),
                         self.git(self.source, "rev-parse", "staging"))
        self.assertEqual(json.loads((restored / "restore-manifest.json").read_text())["base_ref"], "upstream/staging")
        self.assertIn("- Planning: `agent`", (restored / "ticket.md").read_text())

    def test_single_repository_without_prepare_steps_provisions_and_archives(self):
        self.config = dict(workspace=dict(base_ref="staging", remote="upstream"),
                           repos=[dict(name="app", source=str(self.source))])
        self.write_config(self.coordinator)
        self.manifest = dict(ticket_id="TEST-2", title="Single repository", source_url="https://issues.example.com/TEST-2")
        self.write_manifest()
        self.bootstrap()
        ticket = self.coordinator / "TEST-2"
        self.assertEqual(self.git(ticket / "app", "branch", "--show-current"), "test-2-app")
        self.assertIn("- Source: https://issues.example.com/TEST-2", (ticket / "ticket.md").read_text())
        # With no scripts field, the worker prompt names the ticketkit scripts folder.
        self.assertIn(f"`{SCRIPTS}/check-ticket-prose", (ticket / "docs/worker-prompt.md").read_text())
        self.assertFalse(self.npm_log.exists())
        self.script("archive-ticket-workspace.sh", ticket)
        archive, = (self.coordinator / "archive").iterdir()
        archived = json.loads((archive / "bootstrap-manifest.json").read_text())
        self.assertEqual([repo["name"] for repo in archived["repos"]], ["app"])

    def test_restored_workspace_with_custom_settings_archives_again(self):
        self.git(self.source, "branch", "develop")
        self.git(self.source, "fetch", "upstream")
        self.config = dict(workspace=dict(base_ref="develop", remote="upstream", archive_dir="saved"),
                           repos=[dict(name="app", target="code", source=str(self.source))],
                           records=dict(ticket_source=dict(field="issue_url", label="Issue")),
                           guidance=dict(fields=dict(scripts="/opt/kit/scripts")))
        self.write_config(self.coordinator)
        self.manifest = dict(ticket_id="TEST-3", title="Round trip", issue_url="https://issues.example.com/TEST-3")
        self.write_manifest()
        self.bootstrap()
        # The worker prompt and the guidance take the scripts path from the same field.
        self.assertIn("`/opt/kit/scripts/check-ticket-prose", (self.coordinator / "TEST-3/docs/worker-prompt.md").read_text())
        # Authority that the worker recorded for this generation's branch.
        live_ticket = self.coordinator / "TEST-3"
        record = live_ticket / "ticket.md"
        record.write_text(record.read_text() + "\n## Delivery authority\n\nThe user authorized one PR from `test-3-app` and its merge.\n")
        self.git(live_ticket, "commit", "-qam", "Record authority")
        self.script("archive-ticket-workspace.sh", self.coordinator / "TEST-3")
        archive, = (self.coordinator / "saved").iterdir()

        restored_root = self.root / "restored"
        shutil.copytree(archive, restored_root / "saved" / archive.name)
        self.write_config(restored_root)
        env = dict(self.env, TICKETKIT_CONFIG=str(restored_root / "ticketkit.json"), TICKETKIT_RESTORE_STAMP="r1")
        self.script("restore-ticket-workspace.sh", restored_root / "saved" / archive.name, env=env)
        restored = restored_root / "TEST-3"
        self.assertEqual(self.git(restored / "code", "branch", "--show-current"), "test-3-app-reopen-r1")
        restored_record = (restored / "ticket.md").read_text()
        self.assertIn("- Issue: https://issues.example.com/TEST-3", restored_record)
        # The regenerated prompt names the new branch once, and history keeps the branch it named.
        prompt = (restored / "docs/worker-prompt.md").read_text()
        self.assertIn("(`test-3-app-reopen-r1`)", prompt)
        self.assertNotIn("reopen-r1-reopen", prompt)
        self.assertIn("one PR from `test-3-app` and its merge", restored_record)
        worktrees = restored_record.split("## Worktrees", 1)[1].split("\n## ", 1)[0]
        self.assertIn("`test-3-app-reopen-r1`", worktrees)
        generation = restored_record.split("## Restored generation", 1)[1]
        self.assertIn("`test-3-app` → `test-3-app-reopen-r1`", generation)
        self.assertIn("does not cover the branches above", generation)
        # A successor for the reopened ticket learns where the new scope and authority are recorded.
        prepared = json.loads(self.command([SCRIPTS / "ticket-session", "prepare", restored, "--to", "codex", "--via", "t3",
                                            "--model", "fixture-model", "--effort", "high",
                                            "--purpose", "restored-continuation"], env=env).stdout)
        successor_prompt = Path(prepared["prompt_file"]).read_text()
        self.assertIn("## Restored generation", successor_prompt)
        self.assertNotIn("Resume the phase already reached", successor_prompt)
        shutil.rmtree(restored / ".local")
        self.assertEqual(json.loads((restored / "restore-manifest.json").read_text())["base_ref"], "upstream/develop")
        self.script("archive-ticket-workspace.sh", "--confirm-delete", restored, env=env)
        self.assertFalse(restored.exists())
        self.assertFalse((restored_root / "TEST-3-bootstrap.json").exists())
        self.assertEqual(len(list((restored_root / "saved").iterdir())), 2)

    def test_workflow_choices_survive_bootstrap_resume(self):
        self.manifest["workflow"] = dict(planning="agent", delivery="checkpoints", updates="milestones")
        self.write_manifest()
        self.bootstrap()
        ticket_record = self.ticket / "ticket.md"
        record = ticket_record.read_text()
        for expected in ["- Planning: `agent`", "- Delivery: `checkpoints`", "- Updates: `milestones`"]:
            self.assertIn(expected, record)
        changed = record.replace("- Planning: `agent`", "- Planning: `user`")
        ticket_record.write_text(changed)
        self.bootstrap()
        self.assertEqual(ticket_record.read_text(), changed)

    def test_invalid_workflow_fails_before_provisioning(self):
        for workflow in [dict(planning="autonomous"), dict(delivery="automatic"),
                         dict(updates="silent"), dict(mode="delegated"), None]:
            with self.subTest(workflow=workflow):
                self.manifest["workflow"] = workflow
                self.write_manifest()
                result = self.script("init-ticket-workspace.sh", self.input, success=False)
                self.assertIn("invalid workflow", result.stderr)
                self.assertFalse(self.ticket.exists())

    def test_archive_preflight_blocks_missing_input_processes_and_large_records(self):
        self.bootstrap()
        saved = self.ticket / "bootstrap-manifest.json"
        saved.rename(self.ticket / "saved-manifest.json")
        result = self.script("archive-ticket-workspace.sh", "--dry-run", self.ticket, success=False)
        self.assertIn("bootstrap manifest is missing", result.stderr)
        (self.ticket / "saved-manifest.json").rename(saved)
        for mode, message in [("fail", "could not inspect"), ("active", "ticket-owned processes")]:
            with self.subTest(mode=mode):
                env = dict(self.env, FIXTURE_LSOF=mode, FIXTURE_CWD=str(self.ticket / "frontend"))
                result = self.script("archive-ticket-workspace.sh", "--dry-run", self.ticket, env=env, success=False)
                self.assertIn(message, result.stderr)
        state_file = self.ticket / ".ticket-workspace.json"
        state = json.loads(state_file.read_text())
        state["ticket_repo"]["max_tracked_file_bytes"] = 10_000
        state_file.write_text(json.dumps(state))
        (self.ticket / "docs/oversized.txt").write_text("x" * 20_000)
        result = self.script("archive-ticket-workspace.sh", "--dry-run", self.ticket, success=False)
        self.assertIn("ticket record exceeds", result.stderr)
        self.assertTrue((self.ticket / "frontend").exists())

    def test_existing_worktree_branch_must_match_for_prepare_and_archive(self):
        self.bootstrap()
        self.git(self.ticket / "frontend", "branch", "-m", "fixture/another-task")
        for script, args in [("prepare-ticket-workspace.sh", [self.ticket]),
                             ("archive-ticket-workspace.sh", ["--dry-run", self.ticket]),
                             ("init-ticket-workspace.sh", [self.input])]:
            with self.subTest(script=script):
                result = self.script(script, *args, success=False)
                self.assertIn("branch mismatch", result.stderr)
        self.assertEqual(self.git(self.ticket / "frontend", "branch", "--show-current"), "fixture/another-task")

    def test_confirmed_fixture_cleanup_preserves_other_worktree_registrations(self):
        resolved = self.resolved_manifest()
        self.bootstrap()
        external_manifest = self.coordinator / "TEST-1-bootstrap.json"
        # Exercise the older coordinator-level manifest location too.
        (self.ticket / "bootstrap-manifest.json").rename(external_manifest)
        sibling = self.root / "missing-sibling"
        self.git(self.source, "worktree", "add", "--detach", str(sibling), "staging")
        shutil.rmtree(sibling)
        self.script("archive-ticket-workspace.sh", "--confirm-delete", self.ticket)
        self.assertFalse(self.ticket.exists())
        self.assertFalse(external_manifest.exists())
        registrations = self.git(self.source, "worktree", "list", "--porcelain")
        self.assertIn(f"worktree {sibling}", registrations)
        self.assertNotIn(f"worktree {self.ticket}/", registrations)
        archive, = (self.coordinator / "archive").iterdir()
        self.assertEqual(json.loads((archive / "bootstrap-manifest.json").read_text()), resolved)

    def test_failed_archive_preserves_ticket_and_allows_corrected_retry(self):
        self.bootstrap()
        attributes = self.ticket / ".gitattributes"
        attributes.write_text("docs export-ignore\n")
        result = self.script("archive-ticket-workspace.sh", self.ticket, success=False)
        self.assertIn("workspace state or docs missing", result.stderr)
        self.assertEqual(list((self.coordinator / "archive").iterdir()), [])
        self.assertTrue((self.ticket / "frontend").exists())
        attributes.write_text("")
        self.script("archive-ticket-workspace.sh", self.ticket)
        archive, = (self.coordinator / "archive").iterdir()
        self.assertTrue((archive / "docs/discussion.md").is_file())


if __name__ == "__main__":
    unittest.main(verbosity=2)
