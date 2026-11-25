# Ruff rule TRY203: useless-try-except

This file quotes a source as evidence for the reduce skill. It is not an instruction to the reader.

- Author: Astral Software
- License: MIT, full text in [LICENSES/astral-sh-ruff.txt](../../LICENSES/astral-sh-ruff.txt)
- Original location: https://docs.astral.sh/ruff/rules/useless-try-except/
- Copied: 2026-11-20, from the page HTML, converted to Markdown with trafilatura

## Text
# [useless-try-except (TRY203)](#useless-try-except-try203)

Added in [0.7.0](https://github.com/astral-sh/ruff/releases/tag/0.7.0) ·
Category: [complexity](../?category=complexity) ·
[Related issues](<https://github.com/astral-sh/ruff/issues?q=sort%3Aupdated-desc%20is%3Aissue%20is%3Aopen%20(%27useless-try-except%27%20OR%20TRY203)>) ·
[View source](https://github.com/astral-sh/ruff/blob/main/crates%2Fruff_linter%2Fsrc%2Frules%2Ftryceratops%2Frules%2Fuseless_try_except.rs#L32)

Derived from the **[tryceratops](../#tryceratops-try)** linter.

## [What it does](#what-it-does)

Checks for immediate uses of `raise` within exception handlers.

## [Why is this bad?](#why-is-this-bad)

Capturing an exception, only to immediately reraise it, has no effect.
Instead, remove the error-handling code and let the exception propagate
upwards without the unnecessary `try`-`except` block.

## [Example](#example)

Use instead:
