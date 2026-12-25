# Verdicts and reason codes

Every checked link gets a **verdict** — the headline result — and a **reason code** explaining how that verdict was reached. Reason codes are stable identifiers: they appear in JSON and SARIF output and are safe to match on in scripts. This page lists every verdict and every reason code in `ReasonCode` (`packages/core/src/verdicts.ts`), grouped by the verdict each code belongs to (`REASON_CODE_VERDICT`).

Verdicts have a precedence order, highest first: `vampire` > `ghost` > `zombie` > `wanderer` > `alive` > `unknown`. When several signals apply, the highest-precedence verdict wins.

## Verdicts

| Verdict | SARIF level | Meaning | What to do |
| --- | --- | --- | --- |
| `vampire` | error | The link now leads somewhere hostile or unrelated: the domain is available, re-registered, parked, or the page itself was hijacked. Readers should not be sent there. | Remove or replace the link promptly; restore the original from an archive if you still need it. |
| `ghost` | warning | The link is gone: the page or host no longer exists. | Restore from an archive, replace it, or remove it. |
| `zombie` | warning | The link answers, but what it serves is no longer the recorded page. | Review the new content; update or replace the link if it no longer fits. |
| `wanderer` | note | The link permanently moved, but still leads to the content. | Update the link to the final URL when convenient. |
| `alive` | none | The link still works. | Nothing. |
| `unknown` | none | The check was inconclusive; the site blocked the checker or the request failed transiently. | Re-run the check, or verify manually in a browser. |

## Reason codes

### vampire

| Code | Meaning |
| --- | --- |
| `domain-available` | The domain is available to register, so anyone could claim it and serve anything from your link. |
| `domain-reregistered` | The domain was registered again after the link was recorded, so it may have a new owner. |
| `parked` | The domain now serves a parking page instead of the original content. |
| `hostile-redirect` | The link redirects to a hostile or unrelated destination. |
| `page-hijacked` | The live page is spam (gambling, adult, pharmacy, payday loans) that its archived copy was not. Reported with confidence 0.9. |
| `namespace-available` | A GitHub owner name in the link no longer exists, so someone could register it. Always unverified, with fixed confidence 0.6, and the weakest vampire signal. |

Within `vampire`, reason priority is `domain-available`, then `parked`, `hostile-redirect`, `page-hijacked`, `domain-reregistered`, and finally `namespace-available`.

### ghost

| Code | Meaning |
| --- | --- |
| `http-404` | The server returned HTTP 404 (not found). |
| `http-410` | The server returned HTTP 410 (gone). |
| `dns-nxdomain` | The hostname does not resolve (NXDOMAIN). |
| `connection-refused` | The connection was refused. |

### zombie

| Code | Meaning |
| --- | --- |
| `soft-404` | The page returned success but its content says the page was not found. |
| `redirect-to-root` | A deep link now redirects to the site root, a common sign the original page is gone. |
| `content-drift` | The fetched content differs from the recorded content. |
| `fragment-missing` | The page exists, but the fragment (`#section`) the link points at is gone. |

### wanderer

| Code | Meaning |
| --- | --- |
| `permanent-redirect` | A permanent redirect leads to the content's new location. |
| `https-upgrade` | The link upgrades from http to https. |

### alive

| Code | Meaning |
| --- | --- |
| `ok` | The link works as recorded. |

### unknown

| Code | Meaning |
| --- | --- |
| `http-403` | The server returned HTTP 403 (forbidden), often bot protection; the link may still work for readers. |
| `http-429` | The server returned HTTP 429 (rate limited). |
| `http-999` | The server returned the non-standard HTTP 999, used by some sites to block automated requests. |
| `http-5xx` | The server returned a 5xx error. |
| `timeout` | The request timed out. |
| `tls-error` | The TLS handshake or certificate validation failed. |
| `skipped` | The link was not checked. |

## Reading a result

A result combines one verdict with its reason code. For example, `vampire` with `parked` means the domain now shows a parking page, so the repair should point readers at an archived snapshot or remove the link. `unknown` with `http-403` is not proof the link is dead — it only means the checker could not see the page, so verify it manually before changing anything.
