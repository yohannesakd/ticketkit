#!/usr/bin/env python3
"""The prose check must fail on each tell it guards and pass on clean text."""

from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "check-ticket-prose"

CASES = {
    "dash": "The policy — announced late — changed.",
    "not-x-but-y": "It's not just a cache, but a contract.",
    "chatbot-residue": "Great question! Here is the plan.",
    "staged-opener": "Let's dive into the migration.",
    "stock-word": "This is a pivotal change.",
    "emoji": "Launch \U0001F680 planned.",
}


def run(text):
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "discussion.md"
        path.write_text(text, encoding="utf-8")
        return subprocess.run([str(SCRIPT), str(path)], capture_output=True, text=True)


class ProseCheckTests(unittest.TestCase):
    def test_each_tell_fails(self):
        for rule, text in CASES.items():
            with self.subTest(rule=rule):
                result = run(text + "\n")
                self.assertEqual(result.returncode, 1, result.stdout)
                self.assertIn(rule, result.stdout)

    def test_clean_text_passes(self):
        self.assertEqual(run("The API returns the saved row.\n").returncode, 0)

    def test_code_and_quotes_are_skipped(self):
        text = "Run `a -- b` now.\n\n```\nx — y\n```\n\n> He said — quote.\n"
        self.assertEqual(run(text).returncode, 0)


if __name__ == "__main__":
    unittest.main()
