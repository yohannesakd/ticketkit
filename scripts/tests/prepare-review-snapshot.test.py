#!/usr/bin/env python3
"""Tests for scripts/prepare-review-snapshot."""

import json
from pathlib import Path
import subprocess
import tempfile
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "prepare-review-snapshot"


def git(cwd: Path, *args: str) -> None:
    subprocess.run(["git", "-C", str(cwd), *args], check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)


def repository(path: Path, base: str) -> None:
    path.mkdir()
    git(path, "init", "-b", base)
    git(path, "config", "user.email", "test@example.com")
    git(path, "config", "user.name", "Test")


def snapshot(ticket: Path, out: Path, *args: str) -> subprocess.CompletedProcess:
    return subprocess.run([str(SCRIPT), str(ticket), "r1", "--out", str(out), *args],
                          check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)


class PrepareReviewSnapshotTest(unittest.TestCase):
    def test_snapshot_isolates_chatter_and_captures_committed_dirty_and_untracked(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ("AGENTS.md", "review-workflow.md", "security-audit.md"):
                (root / name).write_text(f"rendered {name}\n", encoding="utf-8")
            ticket = root / "TEST-1"
            (ticket / "docs").mkdir(parents=True)
            (ticket / ".ai" / "review-archive" / "old-round").mkdir(parents=True)
            (ticket / ".ticket-workspace.json").write_text(json.dumps(
                {"base_ref": "main", "remote": "upstream", "repos": [{"name": "app", "target": "code"}]}), encoding="utf-8")

            (ticket / "ticket.md").write_text("Ticket scope body\n", encoding="utf-8")
            (ticket / "docs" / "implementation-plan.md").write_text("Plan body\n", encoding="utf-8")
            (ticket / "docs" / "qa-plan.md").write_text("QA body\n", encoding="utf-8")
            (ticket / "docs" / "discussion.md").write_text("WORKER CHATTER\n", encoding="utf-8")
            (ticket / ".ai" / "review-archive" / "old-round" / "report.md").write_text("OLD REVIEW FIGHT\n", encoding="utf-8")

            code = ticket / "code"
            repository(code, "main")
            (code / "keep.txt").write_text("v1\n", encoding="utf-8")
            (code / "drop.txt").write_text("bye\n", encoding="utf-8")
            (code / ".gitignore").write_text("node_modules/\n", encoding="utf-8")
            git(code, "add", ".")
            git(code, "commit", "-m", "base")
            git(code, "checkout", "-b", "feature")
            (code / "keep.txt").write_text("v2-committed\n", encoding="utf-8")
            git(code, "commit", "-am", "change")

            # Uncommitted edit, deletion, untracked file and ignored folder.
            (code / "keep.txt").write_text("v3-dirty\n", encoding="utf-8")
            (code / "drop.txt").unlink()
            (code / "new.txt").write_text("brand new\n", encoding="utf-8")
            (code / "node_modules").mkdir()
            (code / "node_modules" / "junk.js").write_text("ignore me\n", encoding="utf-8")
            # A Git folder that the workspace record does not name stays out.
            repository(ticket / "scratch", "main")

            out = root / "snap"
            res = snapshot(ticket, out, "--security")
            self.assertEqual(Path(res.stdout.strip()), out.resolve())

            spec = (out / "spec.md").read_text(encoding="utf-8")
            for text in ("Ticket scope body", "Plan body", "QA body"):
                self.assertIn(text, spec)
            self.assertNotIn("WORKER CHATTER", spec)
            self.assertNotIn("OLD REVIEW FIGHT", spec)

            for name in ("AGENTS.md", "review-workflow.md", "security-audit.md"):
                self.assertEqual((out / "guidance" / name).read_text(encoding="utf-8"), f"rendered {name}\n")
            self.assertTrue((out / "reports").is_dir())
            self.assertFalse((out / "scratch").exists())

            self.assertEqual((out / "code" / "keep.txt").read_text(encoding="utf-8"), "v3-dirty\n")
            self.assertEqual((out / "code" / "new.txt").read_text(encoding="utf-8"), "brand new\n")
            self.assertFalse((out / "code" / "drop.txt").exists())
            self.assertFalse((out / "code" / ".git").exists())
            self.assertFalse((out / "code" / "node_modules").exists())

            # The recorded remote has no ref here, so the local base branch is the base.
            diff = (out / "code.diff").read_text(encoding="utf-8")
            for text in ("v3-dirty", "brand new", "drop.txt"):
                self.assertIn(text, diff)
            self.assertNotIn("-v2-committed", diff)
            self.assertIn("base=main(", (out / "MANIFEST.txt").read_text(encoding="utf-8"))

    def test_discussion_plan_fallback_when_implementation_plan_missing(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            ticket = root / "TEST-2"
            (ticket / "docs").mkdir(parents=True)
            (ticket / "ticket.md").write_text("Ticket text\n", encoding="utf-8")
            (ticket / "docs" / "discussion.md").write_text(
                "# Ticket discussion\n\n"
                "## Current progress\n\nPROGRESS CHATTER\n\n"
                "## Intended behavior\n\nUser clicks Save and sees a confirmation.\n\n"
                "## Technical plan\n\nUpdate the save handler.\n\n"
                "## Decisions and open questions\n\nDEBATE CHATTER\n",
                encoding="utf-8",
            )

            out = root / "snap"
            snapshot(ticket, out)
            spec = (out / "spec.md").read_text(encoding="utf-8")
            self.assertIn("User clicks Save and sees a confirmation.", spec)
            self.assertIn("Update the save handler.", spec)
            self.assertNotIn("PROGRESS CHATTER", spec)
            self.assertNotIn("DEBATE CHATTER", spec)

    def test_ticket_id_resolves_under_the_configured_workspace_root(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "workspace"
            (root / "TEST-3").mkdir(parents=True)
            (root / "TEST-3" / "ticket.md").write_text("Ticket by ID\n", encoding="utf-8")
            (root / "review-workflow.md").write_text("rendered review-workflow.md\n", encoding="utf-8")
            (root / "ticketkit.json").write_text(json.dumps({"repos": [{"name": "app", "source": "app"}]}), encoding="utf-8")

            # The nearest config above the working folder names the workspace root.
            out = Path(tmp) / "snap-cwd"
            subprocess.run([str(SCRIPT), "TEST-3", "r1", "--out", str(out)], cwd=root / "TEST-3",
                           check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            self.assertIn("Ticket by ID", (out / "spec.md").read_text(encoding="utf-8"))
            self.assertTrue((out / "guidance" / "review-workflow.md").is_file())

            # --config works from any folder.
            out = Path(tmp) / "snap-config"
            subprocess.run([str(SCRIPT), "TEST-3", "r1", "--out", str(out), "--config", str(root / "ticketkit.json")],
                           cwd=tmp, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            self.assertIn("Ticket by ID", (out / "spec.md").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
