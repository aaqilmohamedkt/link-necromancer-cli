<!-- scripts/pack-cli.mjs copies this file into the npm package as README.md. Its npx commands work only once the package is on npm. Links must be absolute: npm does not resolve relative ones. -->

# Link Necromancer

Links die quietly. Link Necromancer shows what the page said when you linked it, and brings it back.

A link in a README can still answer 200 after its domain was sold, or after the page was replaced by an advertisement. `necro` finds the links in your files that were hijacked or now show something else, prints the evidence, and looks for an archived copy to use as the fix. It also reports links that are gone and links that moved.

## Install

You need Node 24 or later. To run it once, without installing it:

```sh
npx link-necromancer scan
```

To install the `necro` command:

```sh
npm install --global link-necromancer
necro scan
```

It installs no other packages and runs no install scripts.

## Common commands

Check every link in the current folder:

```sh
npx link-necromancer scan
```

Check one link against the page it showed on the day you added it:

```sh
npx link-necromancer check https://example.com/page --linked-at 2021-06-01
```

Print the fixes as a diff. Without `--dry-run`, the command writes the confident ones into your files:

```sh
npx link-necromancer fix --dry-run
```

By default `scan` reads Markdown, MDX and HTML files, `package.json`, and GitHub Actions workflows. Inside a git repository it takes the date of each link from `git blame`.

## What it reports

| Verdict | Meaning |
| --- | --- |
| vampire | The domain can be bought, changed owner after you added the link, is parked, or redirects to an unrelated or hostile site. |
| ghost | The page is gone: 404, 410, or the name does not resolve. |
| zombie | The page answers 200 but is an error page, lands on the home page, has changed since you added the link, or has lost the `#fragment`. |
| wanderer | The page moved permanently on the same domain, or from http to https. |
| unknown | The site blocked the check or did not answer. It is never counted as dead. |

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Pass. |
| `1` | A finding met the failure threshold. The default threshold is `vampire`; change it with `--fail-on`. |
| `2` | An error, such as bad usage or an invalid config file. |

## Limits

- A site that blocks automated requests (403, 429, 999, 5xx or a timeout) gives `unknown`, so its links are not judged.
- Change since the link was added is measured only when the Wayback Machine has a capture from around that date, or when your repository has a `links.lock` entry for the link.
- Requests to one host are paced on purpose, so a scan with many links to the same site takes several minutes.

## Full documentation

- [Every command, flag and config key](https://github.com/lucifer-135/link-necromancer-cli/blob/main/packages/cli/README.md)
- [The project, the GitHub Action and the web app](https://github.com/lucifer-135/link-necromancer-cli#readme)
- [Report a bug or a wrong verdict](https://github.com/lucifer-135/link-necromancer-cli/issues)

Apache-2.0. The licences of the bundled libraries are in `THIRD_PARTY_LICENSES.txt`.
