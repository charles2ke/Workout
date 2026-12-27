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

The app is a public browser client: tokens, health records, API settings and any
entered client secret are stored in browser local storage and accessible to
scripts running on that origin and to users of the browser profile. A client
secret entered here cannot be kept confidential. Use a public OAuth client or a
properly secured backend where a confidential client is required. Only configure
trusted HTTPS provider or proxy endpoints; they receive credentials or tokens.
