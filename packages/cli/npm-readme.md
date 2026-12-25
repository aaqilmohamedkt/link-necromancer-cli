<!-- scripts/pack-cli.mjs copies this file into the npm package as README.md. Links must be absolute: npm does not resolve relative ones. -->

# Link Necromancer

[![CI](https://github.com/lucifer-135/link-necromancer-cli/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/lucifer-135/link-necromancer-cli/actions/workflows/ci.yml)

Links die quietly. Link Necromancer shows what the page said when you linked it, and brings it back.

![The same address at two dates. On the left, the archived copy from 11 August 2018: an article about preparing for system design interviews. On the right, the page on 3 December 2026: an advertisement for betting sites.](https://raw.githubusercontent.com/lucifer-135/link-necromancer-cli/main/docs/images/then-and-now.png)

*A popular interview guide on GitHub linked to this article in 2017. The line in the guide never changed, and the same address now advertises betting sites.*

A link can still answer 200 after its domain was sold or its page was replaced. The `necro` command finds those links in your files, prints the evidence, and looks for an archived copy to use as the fix. It also reports links that are gone and links that moved.

## Quick start

You need Node 24 or later. Run this in the folder you want to check:

```sh
npx link-necromancer scan
```

For a file that holds the link in the picture, the report is:

```text
Link Necromancer: 1 link problem: 1 vampire.

VAMPIRE (1): someone else may control the domain
  VAMPIRE   guide.md:3:58
            http://blog.gainlo.co/index.php/2015/10/22/8-things-you-need-to-know-before-system-design-interviews/
       now  It redirects to https://gainlo.co/ and now shows gambling content
            that the archived copy did not have; someone else has taken the page
            over. (page-hijacked, 0.90)
       fix  not searched; run necro fix --dry-run to look for one
```

To see the fixes as a diff, without changing any file:

```sh
npx link-necromancer fix --dry-run
```

## Install

`npx` needs no installation. To have the shorter `necro` command everywhere:

```sh
npm install --global link-necromancer
necro scan
```

It installs no other packages and runs no install scripts.

## Commands

| Command | What it does |
| --- | --- |
| `necro scan` | Checks the links in your files and prints a report. |
| `necro fix` | Looks for fixes and writes the confident ones into your files. With `--dry-run` it prints them as a diff and writes nothing. |
| `necro check <url>` | Checks one link and prints all the evidence. |
| `necro baseline` | Records the problems you have now, so that later scans show only new ones. |
| `necro lock` | Writes `links.lock`, a record of each linked page: its title, a fingerprint and a Wayback snapshot. Later scans compare the page with it. |

Every command except `check` takes the files and folders to read, for example `necro scan docs`. Without any, it takes the current folder and reads Markdown, MDX and HTML files, `package.json`, and GitHub Actions workflows. In a git repository it takes the date of each link from `git blame`.

### Examples

Check one link against the page it showed on the day you added it:

```sh
npx link-necromancer check https://example.com/page --linked-at 2021-06-01
```

Check only the lines that changed since `origin/main`, and fail on dead links too:

```sh
npx link-necromancer scan --changed-since origin/main --fail-on ghost
```

Write a SARIF report for GitHub code scanning. The other formats are `pretty`, `json` and `markdown`:

```sh
npx link-necromancer scan --format sarif --output links.sarif
```

## What it reports

| Verdict | Meaning |
| --- | --- |
| **vampire** | The domain can be bought, changed owner after you added the link, is parked, or redirects to an unrelated or hostile site. |
| **ghost** | The page is gone: 404, 410, or the name does not resolve. |
| **zombie** | The page answers 200 but is an error page, lands on the home page, has changed since you added the link, or has lost the `#fragment`. |
| **wanderer** | The page moved permanently on the same domain, or from http to https. |
| **unknown** | The site blocked the check or did not answer. It is never counted as dead. |

Links that run code, such as an install script piped to a shell, are labelled `Runs code` and listed first. `necro fix` never changes them. [Verdicts and reason codes](https://github.com/lucifer-135/link-necromancer-cli/blob/main/docs/verdicts.md) explains every result and what to do about it.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Pass. |
| `1` | A finding met the failure threshold. The default threshold is `vampire`; change it with `--fail-on`. |
| `2` | An error, such as bad usage or an invalid config file. |

## Settings

`necro` reads `necromancer.config.json` from the current folder when it exists. Every key is optional:

```json
{
  "exclude": ["**/node_modules/**", "CHANGELOG.md"],
  "ignoreUrls": ["https://example.com/*"],
  "failOn": "ghost"
}
```

The environment variable `GITHUB_TOKEN` is optional. It is used for the GitHub API lookups that find renamed repositories and moved files.

## Limits

- A site that blocks automated requests (403, 429, 999, 5xx or a timeout) gives `unknown`, so its links are not judged.
- Change since the link was added is measured only when the Wayback Machine has a capture from around that date, or when your repository has a `links.lock` entry for the link.
- Requests to one host are paced on purpose, so a scan with many links to the same site takes several minutes.

## More

- [Every command, flag and config key](https://github.com/lucifer-135/link-necromancer-cli/blob/main/packages/cli/README.md)
- [GitHub Action](https://github.com/lucifer-135/link-necromancer-cli/blob/main/packages/action/README.md), which checks the links in each pull request
- [Web app](https://link-necromancer-iota.vercel.app), which scans a public GitHub repository without installing anything
- [Changelog](https://github.com/lucifer-135/link-necromancer-cli/blob/main/CHANGELOG.md)
- [Report a bug or a wrong verdict](https://github.com/lucifer-135/link-necromancer-cli/issues)

## Licence

Apache-2.0. The licences of the bundled libraries are in `THIRD_PARTY_LICENSES.txt`.
