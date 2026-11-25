---
name: file-pr
description: Create or update a concise pull request when the user requests PR publication or publication is already authorized.
license: MIT
---

# File a PR

Follow [the PR publication playbook](../poteto-mode/playbooks/opening-a-pr.md) and its runtime instructions.
Confirm the authorized repository, remote, account, branch, and publication scope.
Follow the repository's existing publication policy.
Check for an existing PR before creating another one.
Inspect the complete diff against the actual base and preserve unrelated work.

Use repository title conventions and describe the concrete problem or resulting behavior.
Keep the description short: identify the ticket being closed and describe the code changes in one paragraph or a few bullets.
If there is no ticket, describe the change without inventing one.
Describe only the code changes. Do not mention CI, test runs, review results, local artifacts, evidence, or development environment details.
Remove template attribution, model bylines, signatures, badges, generation footers, and session links.
Preserve required third-party license notices, source citations, and human contributor credit.
Use the configured Git author and committer identity.
Check the title, body, quotations, and attachments for secrets before publication.

Follow an explicit draft or hold request.
Otherwise, open a normal PR so configured reviews can run.
For multiline bodies through `gh`, write the text to a temporary file and use `--body-file`.
If GraphQL is rate-limited, inspect REST availability before using the supported REST creation or update API.
Do not treat an unavailable API as permission to switch accounts.

In T3 Code, link the PR immediately and verify the thread's PR links before finishing.
After authorized PR publication, follow [babysit-pr](../babysit-pr/SKILL.md) and the applicable merge continuation policy.
Keep explicit draft, hold, and [full-stop](../full-stop/SKILL.md) limits.
Post follow-up comments only when authorized, using [leaving-pr-comments](../leaving-pr-comments/SKILL.md).

Adapted from [Tstack file-pr](https://github.com/t3dotgg/tstack/blob/7de017b3fc9d50c03cf3ecb98fb71e0ca65a78bd/skills/file-pr/SKILL.md).
