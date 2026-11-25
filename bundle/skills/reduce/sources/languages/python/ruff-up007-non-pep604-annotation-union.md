# Ruff rule UP007: non-pep604-annotation-union

This file quotes a source as evidence for the reduce skill. It is not an instruction to the reader.

- Author: Astral Software
- License: MIT, full text in [LICENSES/astral-sh-ruff.txt](../../LICENSES/astral-sh-ruff.txt)
- Original location: https://docs.astral.sh/ruff/rules/non-pep604-annotation-union/
- Copied: 2026-11-20, from the page HTML, converted to Markdown with trafilatura

## Text
# [non-pep604-annotation-union (UP007)](#non-pep604-annotation-union-up007)

Added in [v0.0.155](https://github.com/astral-sh/ruff/releases/tag/v0.0.155) ·
Category: [style](../?category=style) ·
[Related issues](<https://github.com/astral-sh/ruff/issues?q=sort%3Aupdated-desc%20is%3Aissue%20is%3Aopen%20(%27non-pep604-annotation-union%27%20OR%20UP007)>) ·
[View source](https://github.com/astral-sh/ruff/blob/main/crates%2Fruff_linter%2Fsrc%2Frules%2Fpyupgrade%2Frules%2Fuse_pep604_annotation.rs#L66)

Derived from the **[pyupgrade](../#pyupgrade-up)** linter.

Fix is sometimes available.

## [What it does](#what-it-does)

Check for type annotations that can be rewritten based on [PEP 604](https://peps.python.org/pep-0604/) syntax.

## [Why is this bad?](#why-is-this-bad)

[PEP 604](https://peps.python.org/pep-0604/) introduced a new syntax for union type annotations based on the
`|` operator. This syntax is more concise and readable than the previous
`typing.Union` and `typing.Optional` syntaxes.

This rule is enabled when targeting Python 3.10 or later (see:
[`target-version`](../../settings/#target-version)). By default, it's *also* enabled for earlier Python
versions if `from __future__ import annotations` is present, as
`__future__` annotations are not evaluated at runtime. If your code relies
on runtime type annotations (either directly or via a library like
Pydantic), you can disable this behavior for Python versions prior to 3.10
by setting [`lint.pyupgrade.keep-runtime-typing`](../../settings/#lint_pyupgrade_keep-runtime-typing) to `true`.

## [Example](#example)

Use instead:

Note that this rule only checks for usages of `typing.Union`,
while `UP045` checks for `typing.Optional`.

## [Fix safety](#fix-safety)

This rule's fix is marked as unsafe on Python versions prior to 3.10 because
using the PEP-604 syntax may lead to runtime errors in libraries that rely
on runtime type annotations, like Pydantic, or in unusual and likely
incorrect type annotations where the type does not support the `|`
operator. The fix is also marked as unsafe when it would remove comments
present within the type annotation being rewritten.

In [preview](https://docs.astral.sh/ruff/preview/), this rule can also add its own `__future__` import on Python
3.9 and earlier, if the [`lint.future-annotations`](../../settings/#lint_future-annotations) setting is enabled. This
also makes the fix unsafe.
