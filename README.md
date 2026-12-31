# 7-Day Longevity & Strength Program

[![Sponsor](https://img.shields.io/badge/Sponsor-charles2ke-ea4aaa?logo=githubsponsors)](https://github.com/sponsors/charles2ke)

[![CI/CD Status](https://github.com/charles2ke/workout/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/charles2ke/workout/actions/workflows/deploy.yml)
[![Mobile Build](https://github.com/charles2ke/workout/actions/workflows/build-mobile.yml/badge.svg?event=release)](https://github.com/charles2ke/workout/actions/workflows/build-mobile.yml)
[![GitHub Pages](https://img.shields.io/website?label=GitHub%20Pages&url=https%3A%2F%2Fcharles2ke.github.io%2Fworkout%2F)](https://charles2ke.github.io/workout/)

A lightweight, dependency-free weekly workout planner. No frameworks, no bundler — just HTML, CSS, and vanilla JavaScript served as a static site via GitHub Pages, and packaged for Android, iOS/iPadOS, and watchOS on every release, with Garmin watches included when `CIQ_SDK_URL` is configured.

## Live Site

[https://charles2ke.github.io/workout/](https://charles2ke.github.io/workout/)

## Pages

- **Workout Program** (`workout.html`) — the 7-day training plan
- **Progress** (`progress.html`) — charts, personal records, training calendar, past-session editor and body measurements
- **My Fitness** (`fitness.html`) — health dashboard that connects to the Google Health and Garmin APIs (or imports their export files)
- **Settings** (`settings.html`) — display options, weight unit, backup and CSV import/export

## Features

### Workout program

- **7-day program** — structured daily workouts covering upper body push/pull, lower body, active recovery, hypertrophy, posterior chain, full-body conditioning, and rest
- **Exercise cards** — each card shows sets/reps, difficulty, coaching notes, and an animated inline SVG illustration of the movement
- **Workout videos** — choose a movement under **Video demos** on any exercise card to watch without leaving the plan. YouTube loads only when you open a demo and requires an internet connection; the exercise illustrations remain available offline.
- **Editable program** — **Edit this day's program** swaps, adds, removes and reorders exercises and changes sets, target, rest and superset/circuit grouping. Swap suggestions list the same muscle group first and can be limited to the equipment you have. **Restore original program** brings the 7-day plan back in one action
- **Custom exercises** — add your own movements; they stay in the library (and keep their history) after restoring the original program
- **Plate & warm-up calculator** — plates per side and a warm-up ramp for a target weight and bar, offline
- **Rest timer** — a configurable countdown at the top of the page, plus a per-exercise timer on every card that starts the exercise's own rest interval after each round and counts the rounds down to the last one, with an audio notification tone when rest is complete
- **Editable profile** — inline fields for name, age, ethnicity, height, and weight, persisted in `localStorage`
- **Sets & reps counters** — the sets and reps logged for an exercise are stepped up or down with − / + buttons instead of typing
- **Set details** — optionally log each set with its type (working, warm-up, drop, failure), reps, weight and RPE. Warm-ups never count towards totals or records
- **kg or lb** — chosen on the settings page and applied to logging, progression, charts, measurements and the profile. Weights are always stored in kilograms, so switching never alters the history
- **Display toggles** — on the settings page: show/hide exercise notes and difficulty labels, and turn exercise animations on/off (animations are also disabled automatically when the system prefers reduced motion)
- **Workout logging** — tick each exercise done and record the sets, reps and weight you actually performed; every day's session is stored in `localStorage` under the local calendar date
- **Progression** — each card shows "Last time: 3×8 @ 20 kg" from your most recent logged session of that exercise, so there is always a number to beat, plus a suggestion for next time: add weight after reaching the top of the rep range in every set, or deload after falling short twice in a row
- **Progress & history** — a per-day "Today: 2 of 6 exercises" line, a current-streak counter, a rolling history of recent sessions, and a "Clear today's log" reset
- **Installable / offline** — a web app manifest with 192×192 and 512×512 raster icons plus a cache-first service worker app shell, so the program works in a gym with no signal and can be installed to the home screen
- **Copy to clipboard** — one-click copy of exercise details for sharing
- **Keyboard navigation** — full arrow-key support on the day tabs (ARIA tablist pattern)
- **Accessibility** — skip link, ARIA roles, live regions, and focus-visible styles throughout
- **Responsive** — mobile-first layout with a print stylesheet

### Progress

- **Charts and personal records** — estimated 1RM (Epley), heaviest weight, volume and total reps per exercise, calculated from the existing log every time, so they stay right after a correction
- **Calendar and session editor** — pick any past day to correct, add or remove exercises, or delete the session
- **Body measurements** — weight and body-fat trend
- **Reminders** — downloads a calendar file (`.ics`) with a weekly alert per training day for your own calendar app

### Backup, export and import

On the settings page, all processed in the browser:

- **JSON backup** — profile, workout log, program, custom exercises, measurements, settings and imported fitness data in one file. Restoring replaces what is on the device. Provider sign-ins and API settings are deliberately left out, and the file is not encrypted
- **CSV** — the workout history for a spreadsheet, one row per set (or per exercise when only totals were logged), with the program day and weights in both kg and lb. Importing accepts this app's own CSV and files in the Strong and Hevy column layouts; entries you already logged are kept, and unknown exercises become custom ones. Files without a program day use the calendar weekday

Apple Health, progress photos and syncing between devices are not supported.

### My Fitness

- **Live API connections** — "Connect API" runs an OAuth 2.0 Authorization Code + PKCE flow straight from the browser and "Sync now" pulls the last 7 days from the provider:
  - **Google Health** — the Google Fit REST API (`dataset:aggregate`) for steps, active calories, resting heart rate, and sleep
  - **Garmin** — the Garmin Health Wellness API (`dailies`, `sleeps`, `userMetrics`) for daily summaries, sleep, and VO2 max
- **API settings** — each source has an "API settings" panel for your OAuth client ID, Garmin also accepts an optional client secret for token authentication, and both sources include optional token endpoint and API base overrides so you can point at your own CORS-enabled proxy when a provider blocks direct browser calls
- **File import** — a Google Health Connect / Google Fit or Garmin Connect export (JSON or CSV) can still be imported without any API setup
- **Sample data** — one-click sample data per source to preview the dashboard
- **Summary metrics** — days tracked, average steps, average resting heart rate, average sleep, total active calories, and latest VO2 max
- **Training load** — sessions logged on the workout page appear as their own source in the daily records table, with "Workouts logged" and "Exercises done" summary cards, so strength work sits next to steps, sleep and VO2 max
- **Daily records table** — merged, newest-first view of the 30 most recent days across both sources
- **Browser storage** — there is no backend: data is fetched or parsed in the browser, and tokens, settings and records live in `localStorage`. These are accessible to scripts on the origin and users of the browser profile. Requests use provider endpoints by default, or your configured token/API override endpoints

### Connecting a provider

1. Register an OAuth client with the provider ([Google Cloud console](https://console.cloud.google.com/apis/credentials) for the Fitness API, the [Garmin developer portal](https://developer.garmin.com/gc-developer-program/health-api/) for the Health API) and add the URL of `fitness.html` as an allowed redirect URI.
2. Open **My Fitness → API settings** for that source and paste the OAuth client ID. A Garmin client secret entered here is stored in the browser and cannot be kept confidential. Use a public client or a properly secured backend if confidential client authentication is required.
3. Click **Connect API**, approve the consent screen, and the dashboard syncs automatically on return.
4. Click **Sync now** at any time to refresh; **Disconnect** clears the stored records and tokens.

Tokens are refreshed automatically while a refresh token is available. Only use
trusted HTTPS endpoint overrides: token endpoints receive credentials and API
endpoints receive access tokens. Avoid shared browser profiles for health data.

## Tech Stack

| Layer | Tool |
|---|---|
| UI | Vanilla HTML / CSS / JavaScript (ES2020) |
| Lint | [ESLint](https://eslint.org/) (flat config) + [HTMLHint](https://htmlhint.com/) |
| Unit tests | [Jest](https://jestjs.io/) + jsdom |
| E2E tests | [Playwright](https://playwright.dev/) (Chromium) |
| Native shells | [Capacitor 9](https://capacitorjs.com/) (Android, iOS/iPadOS), SwiftUI (watchOS), Monkey C (Garmin Connect IQ) |
| Hosting | GitHub Pages |
| CI/CD | GitHub Actions |

## Project Structure

```
index.html         redirects to workout.html
workout.html, workout.js  7-day training program (UI)
fitness.html, fitness.js  health dashboard (UI)
progress.html, progress.js  charts, calendar, session editor, measurements (UI)
settings.html, settings.js  display settings, units, backup, CSV (UI)
common.js          storage, date-key and DOM helpers shared by both pages
workout-log.js     workout log: entries, progression, streak, history (pure)
program.js         the 7-day plan, exercise library and program edits (pure)
program-editor.js  the "Edit this day's program" panel (UI)
training-core.js   statistics, records, suggestions, calculators, calendar (pure)
log-ui.js          sets/reps/weight/RPE controls shared by program and progress pages (UI)
backup.js          JSON backup and CSV export/import
fitness-core.js    parsing, CSV/JSON import, provider adapters, summaries (pure)
styles.css         shared styles; workout.css / fitness.css are page-specific
manifest.webmanifest, icon.svg, icon-192.png, icon-512.png  PWA icons and metadata
sw.js, sw-register.js  offline app-shell service worker
eslint.config.js, jest.config.js, playwright.config.js  tooling
scripts/           build-dist.mjs, Android/iOS build helpers
tests/e2e/         Playwright specs
garmin/            Connect IQ app (Monkey C)
watchos/           watchOS companion app (SwiftUI + XcodeGen)
.github/workflows/ CI, release and mobile build pipelines
```

## Getting Started

### Prerequisites

- Node.js 24+ (CI uses Node 26)

### Install dependencies

```bash
npm ci
```

### Run locally

```bash
npm run serve
```

Then open `http://localhost:8080` in your browser. The app redirects from `index.html` to `workout.html` automatically.

### Build the static site

```bash
npm run build
```

Copies the web assets into `dist/`. The CI, release and mobile build pipelines all use this
script, so `dist/` is the single source of truth for what gets packaged and shipped.

## Linting

```bash
npm run lint        # ESLint + HTMLHint
npm run lint:js     # ESLint only
npm run lint:html   # HTMLHint only
```

## Testing

### Unit tests (Jest)

```bash
npm test
```

### Unit tests with coverage

```bash
npm run test:coverage
```

`jest.config.js` enforces 100% line, branch, function and statement coverage for every page script and
shared module (all but the service worker files), so anything extracted into a new
module must be added there too.

### End-to-end tests (Playwright)

```bash
npx playwright install chromium --with-deps   # first time only
npm run test:e2e
```

Playwright screenshots are saved to `playwright-screenshots/` and uploaded as a CI artifact on every push and pull request.

## CI / CD

Every push to `main` and every pull request runs `.github/workflows/deploy.yml`:

1. **Lint** — audits npm dependencies for high/critical advisories, then runs ESLint and HTMLHint
2. **Unit & E2E Tests** — Jest with coverage, then Playwright, uploading the screenshots and HTML report as artifacts (push and pull request). Both steps are blocking: a failing test stops the deploy.
3. **Build** — builds the static site on pushes and pull requests
4. **Post Playwright screenshots** — pull requests only: comments on the pull request with a link to the screenshot artifact when permissions allow
5. **Deploy to GitHub Pages** — pushes to `main` only, after lint, tests and build pass
6. **Package Site** — pushes to `main` only: runs `npm run build` and uploads `dist/` zipped as the `workout-site` artifact

Two other workflows complete the pipeline:

- **Auto-create Pull Request** (`auto-pr.yml`) — opens a draft PR for any pushed branch that doesn't already have one
- **Release** (`release.yml`) — on a `v*` tag, re-runs the tests, builds the site zip and publishes a GitHub Release with generated release notes

Dependabot (`.github/dependabot.yml`) opens weekly grouped update PRs for the npm dependencies and
the GitHub Actions used by these workflows.

## Deployment and operations

The browser loads static assets from GitHub Pages; the service worker caches the
app shell for offline use. Fitness imports are processed locally; provider sync
calls the configured external endpoints directly. There is no application
server, central user database, or server-side authentication/authorization.
Provider OAuth grants access to the user's provider data; it does not protect
the app's local storage from other scripts or browser-profile users.

`npm run build` produces `dist/` without environment variables or embedded
credentials. For a separate staging environment, host a separate copy on a
separate HTTPS origin and register its own OAuth redirect URI; browser storage
is origin-scoped. Production is deployed from `main` to GitHub Pages. Native
signing and Garmin SDK secrets are documented in the mobile workflow header
and belong in GitHub Actions secrets, not in the repository.

For a release, update the version in `package.json` and lockfile, merge the
change, then tag the tested commit `v<version>` and push the tag. The release
workflow generates release notes from merged changes and uploads a site zip.
The copied site assets and service-worker cache version are deterministic for
the same inputs; the zip archive and native packages are not guaranteed
bit-for-bit reproducible.

### Readiness scope and remaining work

| Checklist area | Status |
|---|---|
| Dependencies, CI and coverage | Lockfile, `npm ci`, weekly Dependabot, high/critical npm audit gate, build, lint and tests are configured. Audit and CI results must still be checked for each change. |
| Secrets and scanning | CI signing values use Actions secrets. CodeQL has run through GitHub code scanning; verify repository alert and secret-scanning settings and inspect full history separately. A clean working-tree scan does not establish a clean history. |
| Authentication, validation | Provider OAuth and import parsing run in the browser. Review provider permissions, endpoint overrides, input validation and browser-storage risks before deployment with sensitive data. |
| Observability | Server logs, metrics, health endpoints and server error tracking are N/A: this repository has no application server. Hosting availability monitoring and privacy-preserving client error reporting are operator decisions and are not configured here. |
| Environments | Local development and GitHub Pages production are supported; a separate staging deployment is not configured. |
| Reliability | Server graceful shutdown is N/A for a static site. Provider requests currently have no application-level timeout or retry policy; load and hosting capacity must be assessed for the deployment. |
| Native releases | Mobile builds have platform-specific signing and availability limitations described below; they are not equivalent to a verified production store release. |

## Native Apps

Pull requests and manual runs execute `validate-mobile.yml`: it builds the current
Capacitor Android and iOS shells, installs them on an emulator/simulator, and
checks that they launch and remain running briefly. This is a startup smoke
check, not verification of web content, device features, signing, or physical
devices. Check the workflow results for the specific commit before accepting an
upgrade; the current dependencies are Capacitor 9.

Publishing a GitHub Release triggers `build-mobile.yml`. The Android and iOS/iPadOS shells wrap the
same `dist/` output; the watchOS and Garmin apps are built from their own native sources:
the iOS/watchOS job requires the GitHub-hosted `xcode-27` runner for Capacitor 9.

| Platform | Output | Notes |
|---|---|---|
| Android / Android Auto | `.apk` (+ `.aab` when the release bundle builds) | Capacitor shell; a debug APK is always produced and uploaded/attached — signing with the Android signing secrets is attempted but the unsigned debug APK is still the file uploaded and attached to the release; the AAB is a best-effort `bundleRelease` and is not signed by the workflow |
| iOS / iPadOS | `.ipa` | Capacitor shell; a simulator build always runs, an IPA is archived and attached to the release when the Apple signing secrets are set |
| watchOS | Simulator build only | SwiftUI app in `watchos/`, project generated with XcodeGen; no artifact is uploaded |
| Garmin Connect IQ | `.prg` per device | Monkey C app in `garmin/`; the job runs but skips its build steps unless `CIQ_SDK_URL` is configured, and the `.prg` files are attached to the release only when `GARMIN_DEV_KEY_B64` is also set |

All signing credentials are optional GitHub Actions secrets — the workflow header in
`.github/workflows/build-mobile.yml` documents each one.

## License

[MIT](LICENSE)
