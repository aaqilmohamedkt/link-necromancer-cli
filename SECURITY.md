# Security policy

## Report a vulnerability

Report it privately through GitHub: open the [Security tab](https://github.com/lucifer-135/link-necromancer-cli/security) of this repository and choose "Report a vulnerability". Please do not open a public issue or pull request for it.

Include the version or commit, the steps to reproduce it, and what an attacker could do with it.

One person maintains this project, so there is no promised response time.

## What to report

Link Necromancer reads files and web pages that an attacker may control. These are examples of security bugs:

- A request that reaches a private or internal address, directly or through a redirect.
- A scan that runs code from the scanned repository, or reads or writes a file outside it.
- Page or file content that reaches the terminal, a pull request comment or the web app without being escaped.
- A token or another secret in the output, in a log or in a request to another site.
- A proposed fix that points at a hijacked or parked domain.

Use the same private report for a link whose domain or GitHub account is free to register, when you found it in someone's public project. A public report would tell others which name to take.

An ordinary wrong verdict is not a security bug. Use the "Wrong verdict" issue form for it.

## Supported versions

Fixes go into the latest release only.
