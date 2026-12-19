# Pre-deploy check

A procedure for an AI agent (Claude Code, Codex) to run before anything is deployed to production. It ends with a GO or NO-GO report. The agent tests and reports. It does not push, deploy, or fix what it finds unless asked.

Deploying is manual: push `production`, then run `deploy-caddy.sh` on the server. So `origin/production` is what was last pushed, which is usually but not always what is live. If it matters, ask which commit is live.

## Storage and web rollout

Deploy the storage release with `POST /download/status` and `POST /preview` in every region before updating the web app. Older web clients continue to work with the new storage version. A new web client on an old storage node cannot confirm native downloads. The status route uses the existing Redis service and requires a signed download token.

Include `worker/lib/transferCleanup.js` with `worker/worker.js`. The Caddy deployment script builds first, waits for the worker to connect to MongoDB and open its port, then updates Next and the relay. Keep the new worker in place if rolling back Next. An older worker can delete files before Next processes extensions.

## 1. What is shipping

```sh
git fetch origin production
git log --oneline origin/production..HEAD
git diff --stat origin/production...HEAD
```

Include uncommitted changes if there are any, and say so in the report.

## 2. Automated checks

```sh
./check.sh
```

Unit tests, integration tests against a real MongoDB, then browser tests against the local stack (`./local-dev.sh` and the `transfer.zip-node` storage server must be running). If anything fails, stop here and report NO-GO with the failing output. Do not weaken or skip a test to get to green.

A browser test that fails only because the dev server has an old database schema loaded says so in its message. Ask the user to restart the dev server, then run again.

## 3. Read the diff for the things tests miss

Read every changed file, not just the stat. These are the ways this codebase has broken or could break in production:

- **Stored data that predates the change.** New or renamed Mongoose fields, changed defaults, new query filters. Every reader must work on documents that lack the field. Say whether a data migration is needed.
- **Deletion paths.** `worker/lib/transferCleanup.js`, account deletion, the Stripe `subscription.deleted` handler, team member removal. Anything that widens what gets deleted needs an integration test.
- **Worker and Next out of step.** They deploy together, but check that neither depends on the other already being updated, and note any required order.
- **Email pipeline.** A new `EmailJob.kind` must be in the enum and handled in `transferEmailPolicy.js`. Templates must render in English and Swedish. Every new `t("...")` key needs an entry in `lib/i18n/sv.js`.
- **Auth and data exposure.** New routes call `useServerAuth` or `useTeamAdminAuth` and scope queries by author or team. Model data reaches the client only through a `toJsonAs*` method.
- **Plans and self-host.** Changes to pricing, features or limits handle the `IS_SELFHOST` branch and use the constants in `lib/pricing.js`.
- **Middleware.** Redirects and rewrites for the download domain, custom domains and language routes.
- **Stripe.** Webhook handlers, price ids, trial logic.
- **Public claims.** New landing, FAQ or pricing copy must describe behaviour that exists in code.
- **Environment.** New environment variables must exist on the server before deploying.
- **Missing tests.** Changed logic should have a test that fails without the change. List what does not.

## 4. Look at the app

Automated tests cannot see a broken layout, a wrong label or a confusing flow. Do this in two passes.

**Every page, by screenshot.**

```sh
cd next
npm run test:sweep      # screenshots of every page at phone and desktop width
npm run test:review     # an image model reads them and writes e2e/.artifacts/sweep/review.md
```

Read `review.md`, then open the screenshots behind each finding and judge it yourself: the model misses things and sometimes flags things that are fine. Also look at the screenshots of every page the diff touches, whether or not the model flagged them. A new page has to be added to the list in `next/e2e/sweep.spec.js` first.

**The changed flows, by hand.** Drive what the diff touches in a browser at `http://localhost:3000`, and try at least one thing a careless user would do: submit empty, double-click, go back mid-flow.

Rules:

- Local only. Never run test flows against production data, and never make a real payment.
- One browser at a time, and never more than one Playwright worker.
- For a signed-in session use the seeded test accounts (`next/e2e/.artifacts/auth/*.json` after a test run) rather than the user's own account.
- Never submit a real email address to a form that sends mail. Local dev may hold a real email API key.

## 5. Report

Lead with **GO** or **NO-GO** and the one-line reason. Then:

- **Shipping:** the commits and a one-line summary of each area changed.
- **Automated checks:** test counts and result.
- **Findings:** most severe first, each with where it is, how to reproduce it, and what the user would see.
- **Not tested:** what was skipped and why. An untested risky change is a finding, not a footnote.
- **Deploy notes:** required order, migrations, new environment variables, anything to watch after deploying.
