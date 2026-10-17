# Thank-you Page Attribution

[![Validate pages](https://github.com/dio3212/thankyoupage/actions/workflows/validate.yml/badge.svg)](https://github.com/dio3212/thankyoupage/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A zero-build, dependency-free set of post-purchase pages used in production by
[Dio Academy](https://dioacademy.tw), an independent education business in
Taiwan.

The project addresses a common gap for small course businesses: the hosted
checkout owns the payment flow, while the merchant still needs reliable
purchase attribution, customer-source feedback, and safe browser/server event
deduplication.

## What it does

- Serves separate online-course and in-person-course confirmation pages.
- Sends Meta Purchase events only when a real `tradeNo` is present.
- Uses the order number as `eventID` so browser events can be deduplicated
  against server-side Conversions API events.
- Prevents repeat browser events after refresh with `localStorage`.
- Sends a non-ecommerce GA4 event `purchase_backup_observed` carrying the order
  number. It is deliberately not a native `purchase`: this page lives on another
  domain (different client ID), where `transaction_id` de-duplication is not
  guaranteed. Reports reconcile it against the payment source of truth.
- Captures three required answers: first discovery, purchase influence, and the
  link used to enter the course page this time. Each includes an uncertainty
  option. Q2/Q3 are selection-only, without free-text inputs. Q1/Q2 retain their original destinations; Q3 needs the staged receiver
  extension in [backend/README.md](backend/README.md) deployed first.
- Each question is sent in parallel with independent retry and per-order
  confirmation flags. Existing two-question completions can still answer Q3.
- Button submits use a CORS `fetch` and only report success when the Apps Script
  endpoint answers `{"ok":true}`; network errors, timeouts (20 s), non-2xx, non-JSON
  replies and `ok:false` show a retry prompt. Leaving the page (`pagehide`) falls
  back to `sendBeacon`, which only hands the payload to the browser, so it never
  writes the "already sent" flag. A timed-out submit that the server actually
  stored can be retried, producing a second row for the same order; downstream
  readers should keep the latest row per order.
- Prefers `navigator.sendBeacon`, with `fetch` and `keepalive` as a fallback.
- Filters unresolved checkout placeholders before data is submitted.
- Runs as static HTML on GitHub Pages, with no build step or runtime dependency.

## Data flow

```text
Hosted checkout
    |
    | redirects with order parameters
    v
Static thank-you page
    |-- Meta Pixel Purchase event
    |     `-- eventID = tradeNo <--> server-side CAPI deduplication
    |
    `-- one-click attribution survey
          `-- Apps Script endpoint --> Google Sheets
```

## Repository layout

```text
.
├── index.html                 # Online-course purchase confirmation
├── inperson/index.html        # In-person-course confirmation
├── levelh/index.html          # In-person humor & confidence course confirmation
├── consult/index.html         # One-on-one consultation confirmation
├── vip/index.html             # Coaching program (脫單陪跑計畫) confirmation
├── tests/validate-pages.mjs   # Dependency-free regression checks
└── .github/workflows/         # Pull-request and push validation
```

The root pages are the production deployment. Forks should replace the
business-specific copy and configuration described below.

## Configure a fork

Search both HTML files and replace:

| Setting | Purpose |
| --- | --- |
| Meta Pixel ID | Browser analytics destination |
| Purchase value and currency | Revenue attribution |
| `content_ids` | Product-catalog matching |
| `SURVEY_ENDPOINT` | Survey receiver, such as an Apps Script web app |
| Checkout and course URLs | Post-purchase offer links |
| Course copy and contact details | Your customer-facing content |

The Apps Script URL and Pixel ID are public browser configuration, not secrets.
Never embed API keys, access tokens, or server-side credentials in these files.

## Validate changes

Node.js 20 or newer is recommended.

```bash
npm test
```

The test suite checks all five production pages for the attribution and
reliability safeguards, three-question form state and payloads, and the staged
Q3 receiver using isolated services. GitHub
Actions runs the same checks for every push and pull request.

## Privacy and security

The survey payload can include URL parameters, referrer, and user-agent data.
Deployers are responsible for obtaining any consent required in their
jurisdiction, minimizing personal data, restricting access to the destination
sheet, and defining a retention policy.

Security reports should follow [SECURITY.md](SECURITY.md).

## Maintenance

This repository is actively maintained for a live education workflow. Changes
are kept deliberately small because purchase-event accuracy affects advertising
optimization and customer attribution. Contributions that improve portability,
testing, accessibility, privacy, or documentation are welcome.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the contribution workflow.

## License

[MIT](LICENSE)
