# CardGate by GAITECH

**Compliance before issuance. Verified virtual cards.**

CardGate is a compliance-first control layer for virtual cards for African
freelancers and remote teams, built for the **Vibed Hackathon (Cards track)**
on the white-label Cards API. Before any virtual card is issued, CardGate runs
KYC/AML checks, sanctions/PEP screening, spend-limit and merchant-category
controls, and writes an audit trail a finance or compliance lead can review.

Cloned from Isaac Emokpaire's reusable hackathon shell
(`hungryman11/hackathon-shell`): Next.js 15 (App Router, TypeScript), Tailwind,
in-memory demo store, audit log, AI assistant panel, webhook inbox and public
agent endpoints — re-scoped around applicants, the compliance gate and virtual
cards.

## Safety boundaries (by design)

- **Sandbox/mock demonstration only.** No real virtual cards, no user funds,
  no wallet connection, no token launch, no payment.
- **No no-KYC marketing.** The product is the opposite: verification first.
- All applicants, teams, merchants and transactions are **fictional demo data**.
- AI explains flags and drafts review notes. It never approves an applicant
  or issues a virtual card; a named human decides, audit-logged.

## Run locally

```bash
cd ~/workspace/cardgate
npm install
npm run dev    # http://localhost:3000 — no .env needed (mock mode)
```

Production build check:

```bash
npm run build
npm run start
```

## The compliance gate (core workflow)

1. **Applicants** (`/dashboard/applicants`) — KYC workflow
   `pending → documents → screening → approved | rejected`, with a checklist
   (government ID, proof of address, selfie/liveness, source of funds),
   mock sanctions/PEP screening result, risk level and country.
2. **Applicant detail** (`/dashboard/applicants/[id]`) — toggle checklist
   items, read the screening summary, record a decision note, approve/reject
   as a human. Approval is blocked until the checklist is complete, screening
   is clear (per programme controls) and the applicant is not high-risk
   (per programme controls).
3. **Virtual Cards** (`/dashboard/cards`) — issue a virtual card, top up,
   freeze/unfreeze. **Issuing to a non-approved applicant is hard-blocked
   before any Cards API call**, with a clear message and an audit entry
   (`card.issuance_blocked`). The applicant selector deliberately includes
   non-approved applicants so judges can see the block.
4. **Controls** (`/dashboard/controls`) — default spend limit, allowed
   merchant categories, approval threshold, screening/high-risk rules.
   Changes are audit-logged. The core gate cannot be switched off.
5. **Webhook Inbox** (`/dashboard/webhooks`) — simulate Cards API events
   (`card.issued`, `card.topup.succeeded`, `card.transaction.succeeded`,
   `card.transaction.declined`) and watch balances, declines and the audit
   log update. Transactions outside allowed categories, over limit, over
   balance or on a frozen virtual card are declined with a recorded reason.
6. **Webhook Inbox (sandbox)** — real Vibed deliveries POST to
   `/api/webhooks/vibed`, are HMAC-verified, deduplicated by provider
   event id, and sanitised (codes/PAN/CVV never stored).
7. **AI Assistant** (`/dashboard/assistant`) — explain a screening flag,
   draft a review note, explain declines. Suggested actions need human
   approval and are audit-logged either way.
8. **Audit Log** (`/dashboard/audit`) — every decision, block, issuance,
   top-up, transaction, decline, controls change and webhook.

One-click **Reset demo data** (sidebar) restores the fictional seed dataset:
8 applicants across KYC stages, 3 virtual cards, seeded transactions.

## 2-minute judge demo script

1. **Blocked issuance (30s).** Open **Virtual Cards**. The selector defaults
   to a non-approved applicant. Click **Issue virtual card** → blocked with a
   clear compliance-gate message; no Cards API call was made.
2. **Approve an applicant (30s).** Open **Applicants → Zainab K.** (screening,
   82% fuzzy sanctions match) to show why she cannot be approved yet. Then open
   a documents-stage applicant, complete the checklist, run screening, add a
   decision note and **Approve** — or use an already-approved applicant.
3. **Issue successfully (20s).** Back on **Virtual Cards**, select the approved
   applicant and issue → virtual card appears with limit and allowed categories.
4. **Top up + transact (25s).** Top up the new virtual card, then open
   **Webhook Inbox** and simulate a SaaS purchase (succeeds) and a crypto
   purchase (declined: category not allowed).
5. **Audit trail (15s).** Open **Audit Log** and search `card.` — blocked
   attempt, approval, issuance, top-up, transaction and decline are all there
   with actor and evidence. Close on: "Compliance before issuance."

**Sandbox variant (test key configured):** step 3 issues a real Vibed
sandbox virtual card (`pp_test_…`, type `online`, fake balance). Top up
at least $5 — it answers "processing" and credits when the signed
`topup.completed` webhook lands. On **Webhook Inbox**, use *Sandbox SaaS
purchase $39* to fire `POST /sandbox/cards/{id}/transactions`; the signed
`card.transaction` webhook updates balance and audit. Dashboard shows
adapter mode `sandbox` throughout. No real card, funds or token exist.

## Cards API adapter

`src/lib/adapters/vibed-cards.ts` — verified against the official docs
(https://vibed.cards/developers/docs and https://vibed.cards/llms.txt,
checked 2026-12-27). Interface: `createCardholder` (client_ref only —
Vibed has no cardholder endpoint), `issueVirtualCard`, `topUp`,
`freezeCard`, `getCard`, `simulateSandboxTransaction`,
`verifyWebhookSignature`.

- **Mock mode (default, no key):** deterministic fictional responses,
  no network. Demo simulate buttons keep working unsigned.
- **Sandbox mode:** set `VIBED_API_KEY` to a `vbd_test_…` test key
  (created at https://vibed.cards/developers → API keys → Create test
  key; fake $1,000 balance, `livemode:false`). `VIBED_API_BASE_URL`
  defaults to the documented `https://vibed.cards/api/v1`. Calls use
  Bearer auth + `Idempotency-Key` on every POST, `client_ref` =
  applicant id, and `type:"online"` cards so no phone numbers are
  invented. Top-ups answer "processing" and credit on the signed
  `topup.completed` webhook. The adapter never calls `?reveal=true`.
- **Live keys are refused:** a `vbd_live_…` key (or any unrecognised
  format) falls back to mock mode with a dashboard warning. Isaac has
  not authorised live cards or funds.
- **Webhooks:** set the dashboard webhook URL to
  `https://<deployment>/api/webhooks/vibed` and put the secret shown
  once into `VIBED_WEBHOOK_SECRET`. Deliveries are verified
  (hex HMAC-SHA256 of the raw body, `X-Vibed-Signature`), deduplicated
  by provider event id, and sanitised before storage — verification
  codes, card numbers and CVV are never stored or logged. Handled:
  `card.issued`, `card.failed`, `card.transaction`, `card.otp`
  (redacted), `topup.completed/failed`, `payment.*`, `balance.low`,
  `test.ping`.

## Environment variables

See `.env.example`. The demo runs with **none** of these set.

| Variable | Purpose |
|---|---|
| `VIBED_API_KEY` | Vibed **test** key (`vbd_test_…`) only; live keys refused |
| `VIBED_API_BASE_URL` | Defaults to `https://vibed.cards/api/v1` |
| `VIBED_WEBHOOK_SECRET` | Webhook signing secret from the Vibed dashboard |
| `AI_PROVIDER` / `AI_API_KEY` / `AI_MODEL` | Real AI provider; mock replies until set |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | Future persistence phase |

## Vibed submission checklist

- [ ] Live product link (deploy only with Isaac's approval; demo mode is safe to share — fictional data, mock API)
- [ ] Public repo link if required (no secrets; `.env.local` never committed)
- [ ] Short submission note: compliance gate before virtual card issuance, KYC workflow, controls, webhook audit trail
- [ ] Screenshots: blocked issuance, applicant approval, issued virtual card, declined transaction, audit log
- [ ] Token mint address: **later only, with Isaac's explicit approval** — no token launch, fee, wallet or payment is authorised by this build
- [ ] Deadline: building/submissions/voting end **7 Jan 2027 end of day UTC**

## Remaining sandbox steps

1. Create the test key + webhook secret in the Vibed dashboard and set
   the three `VIBED_*` env vars on the deployment (never in chat/repo).
2. Run the judge script against sandbox: issue to an approved applicant,
   top up, simulate a sandbox purchase, confirm signed webhooks land in
   the Webhook Inbox and audit log.
3. Submit the live link before 7 Jan 2027 end of day UTC. Token mint
   only with Isaac's explicit approval.
