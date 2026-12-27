# Contributing

Use the Node.js version documented in the README and install the locked
dependencies with `npm ci`. Create a focused change and run:

```sh
npm run lint
npm run test:coverage
npx playwright install chromium
npm run test:e2e
npm run build
npm audit --audit-level=high
```

Open a pull request describing the change and its verification. Keep tests and
documentation current, and do not commit credentials or personal health data.
Report security issues privately as described in [SECURITY.md](SECURITY.md).
