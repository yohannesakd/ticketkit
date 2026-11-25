# Ruff rule UP031: printf-string-formatting

This file quotes a source as evidence for the reduce skill. It is not an instruction to the reader.

- Author: Astral Software
- License: MIT, full text in [LICENSES/astral-sh-ruff.txt](../../LICENSES/astral-sh-ruff.txt)
- Original location: https://docs.astral.sh/ruff/rules/printf-string-formatting/
- Copied: 2026-11-20, from the page HTML, converted to Markdown with trafilatura

## Text
# [printf-string-formatting (UP031)](#printf-string-formatting-up031)

Added in [v0.0.229](https://github.com/astral-sh/ruff/releases/tag/v0.0.229) ·
Category: [style](../?category=style) ·
[Related issues](<https://github.com/astral-sh/ruff/issues?q=sort%3Aupdated-desc%20is%3Aissue%20is%3Aopen%20(%27printf-string-formatting%27%20OR%20UP031)>) ·
[View source](https://github.com/astral-sh/ruff/blob/main/crates%2Fruff_linter%2Fsrc%2Frules%2Fpyupgrade%2Frules%2Fprintf_string_formatting.rs#L78)

Derived from the **[pyupgrade](../#pyupgrade-up)** linter.

Fix is sometimes available.

## [What it does](#what-it-does)

Checks for `printf`-style string formatting, and offers to replace it with
`str.format` calls.

## [Why is this bad?](#why-is-this-bad)

`printf`-style string formatting has a number of quirks, and leads to less
readable code than using `str.format` calls or f-strings. In general, prefer
the newer `str.format` and f-strings constructs over `printf`-style string
formatting.

## [Example](#example)

Use instead:

## [Fix safety](#fix-safety)

In cases where the format string contains a single generic format specifier
(e.g. `%s`), and the right-hand side is an ambiguous expression,
we cannot offer a safe fix.

For example, given:

`val` could be a single-element tuple, *or* a single value (not
contained in a tuple). Both of these would resolve to the same
formatted string when using `printf`-style formatting, but
resolve differently when using f-strings:
