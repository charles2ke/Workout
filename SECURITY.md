# Security Policy

## Supported Versions

Use this section to tell people about which versions of your project are
currently being supported with security updates.

| Version | Supported          |
| ------- | ------------------ |
| 5.1.x   | :white_check_mark: |
| 5.0.x   | :x:                |
| 4.0.x   | :white_check_mark: |
| < 4.0   | :x:                |

## Reporting a Vulnerability

Use this section to tell people how to report a vulnerability.

Tell them where to go, how often they can expect to get an update on a
reported vulnerability, what to expect if the vulnerability is accepted or
declined, etc.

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
