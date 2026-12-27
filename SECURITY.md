# Security Policy

## Supported Versions

Security fixes are applied to the current `main` branch. Older releases are not
maintained separately.

## Reporting a Vulnerability

Please use [GitHub's private vulnerability reporting](https://github.com/charles2ke/Workout/security/advisories/new)
if available. If it is unavailable, contact the repository owner privately
through GitHub before disclosing details publicly. Include affected versions,
reproduction steps, impact, and suggested mitigation where possible. Do not
include real credentials or health data. Maintainers will assess the report,
coordinate a fix and disclosure, and communicate progress through the report.

## Repository security acceptance

An authorized repository administrator must verify secret scanning, push
protection, and code scanning in GitHub's security settings and review their
alerts. A checkout or a passing workflow alone cannot establish those settings
or the absence of alerts.

For a full-history secrets review, scan all reachable branches and tags with an
approved, up-to-date secrets scanner using a complete repository history. Record
the scanner and version, date, refs and commit range covered, results, and
remediation. A shallow checkout is insufficient; fetch missing history and
refs before scanning. GitHub-side retained or deleted content may not be
available in a clone, so review GitHub's scanning coverage separately. Treat
any exposed credential as compromised and revoke or rotate it; removing it from
the repository does not invalidate it.

The app is a public browser client: tokens, health records, API settings and any
entered client secret are stored in browser local storage and accessible to
scripts running on that origin and to users of the browser profile. A client
secret entered here cannot be kept confidential. Use a public OAuth client or a
properly secured backend where a confidential client is required. Only configure
trusted HTTPS provider or proxy endpoints; they receive credentials or tokens.
