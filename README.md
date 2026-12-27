# CardGate by GAITECH

**Compliance before issuance. Verified virtual cards.**

CardGate is a compliance-first control layer for virtual cards for African
freelancers and remote teams, built for the **Vibed Hackathon (Cards track)**
on the white-label Cards API. Before any virtual card is issued, CardGate runs
KYC/AML checks, sanctions/PEP screening, spend-limit and merchant-category
controls, and writes an audit trail a finance or compliance lead can review.

Cloned from Isaac Emokpaire's reusable hackathon shell
(`hungryman11/hackathon-shell`): Next.js 15 (App Router, TypeScript), Tailwind,
persistent demo store (Vercel Blob), audit log, AI assistant panel, webhook inbox and public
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

**Sandbox variant (test key + Blob persistence configured):** step 3
issues a real Vibed sandbox virtual card (type `online`, fake balance;
recognised by the adapter mode recorded at issuance, not by provider
id prefix — live sandbox ids do not match the documented `pp_test_`
prefix). Top up **$50** — it answers "processing", the transaction
shows as processing, and the balance credits to exactly **$50** only
when the signed `topup.completed` webhook lands. Vibed also sends a
signed `card.transaction` credit ("Top up") for the same load; it is
recognised as the same top-up, audit-logged as deduped, and must not
change the balance. Live payloads carry `amount_usd` positive for
both credits and purchases, so direction is taken from the boolean
`is_credit` field, not the amount sign (the documented signed-amount
convention does not match live sandbox deliveries, checked
2026-12-27). On **Webhook Inbox**, use *Sandbox SaaS purchase
$39* to fire `POST /sandbox/cards/{id}/transactions` on the
sandbox-issued card; the signed `card.transaction` webhook debits it:
**$50 → $11**. A declined $80 simulation then records a decline with
the balance unchanged at **$11**. Dashboard shows adapter mode
`sandbox` throughout (after a brief loading state). No real card,
funds or token exist.

## Demo-state persistence

State (applicants, cards, transactions, audit, webhooks, controls)
must be identical across Vercel serverless instances, so it is stored
as one JSON document in a **private Vercel Blob store** at
`cardgate/demo-state-v1.json` whenever `BLOB_READ_WRITE_TOKEN` is set
(`src/lib/persistence.ts`, `@vercel/blob` private `get`/`put` with CDN
cache bypassed on reads). First load seeds the fictional dataset and
saves it; **Reset demo data** re-seeds and saves. Every mutation loads
the latest state, applies, and saves the whole document.

- **Without the token** (local dev) state is process-memory only and
  resets on restart — fine locally, inconsistent across serverless
  instances, which is why the token is required for the live demo.
- **Concurrency:** operations serialise within an instance; across
  instances it is last-write-wins. Demo-grade only — not a production
  database, no transactions, no per-record locking.
- **Secrets:** state never contains API keys, the Blob token, webhook
  secrets, full card numbers, CVV or OTP codes. Webhook payloads are
  sanitised in the store and scrubbed again on every save.
- **Tests:** `npm run test:persistence` unit-tests load/save, seeding,
  gate/audit persistence, sandbox-card recognition, webhook crediting
  exactly once, secret scrubbing and reset against a fake backend.
  No real Vibed/Vercel services are called.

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
| `BLOB_READ_WRITE_TOKEN` | Private Vercel Blob store token; enables cross-instance demo-state persistence (set automatically when a private Blob store is connected to the Vercel project) |

## Vibed submission checklist

- [ ] Live product link (deploy only with Isaac's approval; demo mode is safe to share — fictional data, mock API)
- [ ] Public repo link if required (no secrets; `.env.local` never committed)
- [ ] Short submission note: compliance gate before virtual card issuance, KYC workflow, controls, webhook audit trail
- [ ] Screenshots: blocked issuance, applicant approval, issued virtual card, declined transaction, audit log
- [ ] Token mint address: **later only, with Isaac's explicit approval** — no token launch, fee, wallet or payment is authorised by this build
- [ ] Deadline: building/submissions/voting end **7 Jan 2027 end of day UTC**

## Remaining sandbox steps

1. Create a **private** Blob store in Vercel (Storage → Blob) and
   connect it to the `cardgate` project so `BLOB_READ_WRITE_TOKEN` is
   set for Production (and Preview if wanted). The three `VIBED_*`
   env vars are already wired (test key only, never in chat/repo).
2. Push + deploy (Isaac's approval), then rerun the judge script
   against sandbox: reset demo data, blocked issuance, approval,
   sandbox issuance, top-up (processing → signed webhook credit),
   sandbox purchase simulation, signed webhooks in the Webhook Inbox
   and audit log, consistent totals across page reloads.
3. Submit the live link before 7 Jan 2027 end of day UTC. Token mint
   only with Isaac's explicit approval.

## Known limits

- Demo state is one JSON document, last-write-wins across instances;
  simultaneous judges can overwrite each other's changes. Reset
  before a judged run.
- Screening, AI replies and merchant-category inference are
  deterministic demo mocks/heuristics, not real providers.
- Sandbox top-up/purchase effects depend on signed Vibed webhooks
  arriving; balances intentionally do not move before they land.
- No auth on the demo dashboard or reset endpoint — fictional data
  only; auth-gate before any real deployment.
