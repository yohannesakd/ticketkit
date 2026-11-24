#!/usr/bin/env python3
"""Check the default rendered guidance and exercise link failures in a disposable workspace."""

import json
from pathlib import Path
import subprocess
import tempfile
import unittest


KIT = Path(__file__).resolve().parents[2]
CHECK = KIT / "scripts/check-guidance-links"
CLI = KIT / "runtime/bin/ticketkit"


class GuidanceLinksTests(unittest.TestCase):
    def test_rendered_guidance_and_failures(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            config = root / "ticketkit.json"
            config.write_text(json.dumps({"repos": [{"name": "app", "source": "."}]}))
            subprocess.run(["node", CLI, "render", "--config", config], check=True, capture_output=True)
            check = lambda: subprocess.run([CHECK, "--config", config], capture_output=True, text=True)
            self.assertEqual(check().returncode, 0, check().stderr)

            index = root / "AGENTS.md"
            original = index.read_text()
            for change, finding in (
                (lambda: index.write_text(original + "\n[Plan](missing.md)\n"), "missing target missing.md"),
                (lambda: index.write_text(original + "\n[Plan](guidance/phase-3-plan.md#no-such-heading)\n"),
                 "missing anchor guidance/phase-3-plan.md#no-such-heading"),
                (lambda: (root / "guidance/extra.md").write_text("# Extra\n"), "unreferenced guidance/extra.md"),
            ):
                with self.subTest(finding=finding):
                    change()
                    result = check()
                    self.assertEqual(result.returncode, 1)
                    self.assertIn(finding, result.stderr)
                    index.write_text(original)
                    (root / "guidance/extra.md").unlink(missing_ok=True)


if __name__ == "__main__":
    unittest.main()
