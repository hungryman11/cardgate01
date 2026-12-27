/**
 * Vibed Cards API adapter — CardGate's sponsor integration for the
 * Vibed Hackathon (Cards track, White-label Cards API).
 *
 * Verified against the official docs (https://vibed.cards/developers/docs
 * and https://vibed.cards/llms.txt, checked 2026-12-27):
 *  - Base URL https://vibed.cards/api/v1, auth `Authorization: Bearer <key>`
 *    (server-side only), `Idempotency-Key` header on every POST,
 *    `client_ref` = our applicant id.
 *  - Sandbox test keys start `vbd_test_`: fake $1,000 balance, responses
 *    carry `"livemode": false`. Docs say test card ids start `pp_test_`,
 *    but live sandbox ids observed 2026-12-27 differ (e.g.
 *    "card_test_online…"), so sandbox cards are recognised by the
 *    adapterMode recorded at issuance, never by id prefix.
 *  - POST /cards {type:"online", email, name, client_ref} issues an online
 *    virtual card (no phone needed, no first-top-up minimum, top-ups from
 *    $5). We use type "online" for demo applicants so no phone numbers are
 *    invented. 201, or 202 with processing:true.
 *  - POST /cards/{id}/topup {amount} usually answers 202 "processing" and
 *    completes via the topup.completed webhook (topup.failed = refunded).
 *  - GET /cards/{id} (never ?reveal=true — CardGate never requests, stores
 *    or logs card numbers/CVV).
 *  - POST /cards/{id}/freeze and /unfreeze.
 *  - Sandbox-only: POST /sandbox/cards/{id}/transactions
 *    {amount_usd, merchant, outcome}, /sandbox/cards/{id}/activate,
 *    /sandbox/reset.
 *  - Errors: {error:{code,message}} — 402 INSUFFICIENT_BALANCE,
 *    409 CARD_NOT_READY / CARD_NOT_ACTIVE, 400 validation codes.
 *
 * Modes:
 *  - MOCK (default, no key): deterministic fictional responses, no network.
 *  - SANDBOX: only when VIBED_API_KEY starts with `vbd_test_`
 *    (VIBED_API_BASE_URL overrides the documented base URL).
 *  - A `vbd_live_` key is REFUSED: CardGate falls back to mock with a
 *    warning. Isaac has not authorised live cards or funds. Any other
 *    unrecognised key format is also refused the same way.
 *
 * The compliance gate (KYC approved before issuance) lives in the
 * store/API layer, NOT here — this adapter must never be called for a
 * non-approved applicant. Callers audit-log every state-changing result.
 */
import { createHmac, randomUUID, timingSafeEqual } from "crypto";

export type AdapterMode = "mock" | "sandbox";

export interface AdapterStatus {
  mode: AdapterMode;
  /** Set when a key is present but refused (live/unrecognised). Never contains the key. */
  warning: string | null;
}

export interface AdapterResult<T> {
  ok: boolean;
  mode: AdapterMode;
  data: T;
}

export interface CardholderResult {
  /** Vibed has no cardholder endpoint; our applicant id is the client_ref. */
  providerCardholderId: string;
  status: string;
}

export interface VirtualCardResult {
  providerCardId: string;
  last4: string;
  status: string;
  cardType: string;
  firstTopupMinUsd: number | null;
  activationPending: boolean;
  chargedUsd: number | null;
  apiBalanceUsd: number | null;
  livemode: boolean | null;
}

export interface TopUpResult {
  providerTopUpId: string;
  /** "processing" (202, completes via webhook) | "completed" | mock status */
  status: string;
  amountUsd: number;
  chargedUsd: number | null;
  apiBalanceUsd: number | null;
}

export class VibedApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const DOCUMENTED_BASE_URL = "https://vibed.cards/api/v1";

export function adapterStatus(): AdapterStatus {
  const key = (process.env.VIBED_API_KEY || "").trim();
  if (!key) return { mode: "mock", warning: null };
  if (key.startsWith("vbd_test_")) return { mode: "sandbox", warning: null };
  if (key.startsWith("vbd_live_")) {
    return {
      mode: "mock",
      warning:
        "A Vibed LIVE key is configured but CardGate refuses live calls (not authorised). Running in mock mode — replace it with a vbd_test_ sandbox key.",
    };
  }
  return {
    mode: "mock",
    warning:
      "VIBED_API_KEY is set but is not a vbd_test_ sandbox key, so it is refused. Running in mock mode.",
  };
}

export function cardsApiMode(): AdapterMode {
  return adapterStatus().mode;
}

function baseUrl(): string {
  return (process.env.VIBED_API_BASE_URL || DOCUMENTED_BASE_URL).replace(/\/$/, "");
}

/** Deterministic mock id from a seed string, so demos/screenshots are stable. */
function mockId(prefix: string, seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return `${prefix}_mock_${hash.toString(36)}`;
}

function mockLast4(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 17 + seed.charCodeAt(i)) >>> 0;
  return String(1000 + (hash % 9000));
}

async function vibedRequest<T>(
  method: "GET" | "POST",
  path: string,
  body?: Record<string, unknown>,
  idempotencyKey?: string
): Promise<{ status: number; json: T }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${(process.env.VIBED_API_KEY || "").trim()}`,
    "Content-Type": "application/json",
  };
  if (method === "POST") headers["Idempotency-Key"] = idempotencyKey || randomUUID();
  let res: Response;
  try {
    res = await fetch(`${baseUrl()}${path}`, {
      method,
      headers,
      body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new VibedApiError(502, "NETWORK", `Could not reach the Vibed Cards API sandbox on ${path}.`);
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = (json.error ?? {}) as { code?: string; message?: string };
    throw new VibedApiError(
      res.status,
      err.code || "VIBED_ERROR",
      err.message || `Vibed Cards API sandbox answered ${res.status} on ${path}.`
    );
  }
  return { status: res.status, json: json as T };
}

interface VibedCard {
  id: string;
  status?: string;
  type?: string;
  last4?: string;
  balance_usd?: number;
  frozen?: boolean;
  activation_pending?: boolean;
  first_topup_min_usd?: number;
  client_ref?: string;
}

export async function createCardholder(input: {
  applicantId: string;
  name: string;
  email: string;
  country: string;
}): Promise<AdapterResult<CardholderResult>> {
  // Documented API has no cardholder-creation endpoint: the applicant id
  // travels as client_ref on POST /cards. No network call in either mode.
  const mode = cardsApiMode();
  return {
    ok: true,
    mode,
    data: {
      providerCardholderId: mode === "mock" ? mockId("holder", input.applicantId) : input.applicantId,
      status: mode === "mock" ? "created_mock" : "client_ref_registered",
    },
  };
}

export async function issueVirtualCard(input: {
  applicantId: string;
  providerCardholderId: string;
  name?: string;
  email?: string;
  spendLimitUsd: number;
  allowedCategories: string[];
  idempotencyKey?: string;
}): Promise<AdapterResult<VirtualCardResult>> {
  if (cardsApiMode() === "mock") {
    return {
      ok: true,
      mode: "mock",
      data: {
        providerCardId: mockId("card", `${input.applicantId}-${Date.now()}`),
        last4: mockLast4(input.applicantId),
        status: "active_mock",
        cardType: "online",
        firstTopupMinUsd: 5,
        activationPending: false,
        chargedUsd: null,
        apiBalanceUsd: null,
        livemode: false,
      },
    };
  }
  const { json } = await vibedRequest<{
    card: VibedCard;
    charged_usd?: number;
    balance_usd?: number;
    livemode?: boolean;
    processing?: boolean;
  }>(
    "POST",
    "/cards",
    {
      type: "online", // no phone needed; avoids inventing demo phone numbers
      email: input.email || undefined,
      name: (input.name || "CardGate applicant").slice(0, 50),
      client_ref: input.applicantId,
    },
    input.idempotencyKey || `cardgate-card-${input.applicantId}-${randomUUID()}`
  );
  const card = json.card;
  if (!card?.id) throw new VibedApiError(502, "BAD_RESPONSE", "Vibed sandbox issuance returned no card id.");
  return {
    ok: true,
    mode: "sandbox",
    data: {
      providerCardId: card.id,
      last4: card.last4 || "----",
      status: json.processing ? "processing" : card.status || "active",
      cardType: card.type || "online",
      firstTopupMinUsd: card.first_topup_min_usd ?? 5,
      activationPending: Boolean(card.activation_pending),
      chargedUsd: json.charged_usd ?? null,
      apiBalanceUsd: json.balance_usd ?? null,
      livemode: json.livemode ?? false,
    },
  };
}

export async function topUp(input: {
  providerCardId: string;
  amountUsd: number;
  idempotencyKey?: string;
}): Promise<AdapterResult<TopUpResult>> {
  if (cardsApiMode() === "mock") {
    return {
      ok: true,
      mode: "mock",
      data: {
        providerTopUpId: mockId("topup", `${input.providerCardId}-${Date.now()}`),
        status: "completed",
        amountUsd: input.amountUsd,
        chargedUsd: null,
        apiBalanceUsd: null,
      },
    };
  }
  const { json } = await vibedRequest<{
    card_id?: string;
    amount_usd?: number;
    charged_usd?: number;
    status?: string;
    balance_usd?: number;
  }>(
    "POST",
    `/cards/${encodeURIComponent(input.providerCardId)}/topup`,
    { amount: input.amountUsd },
    input.idempotencyKey || `cardgate-topup-${input.providerCardId}-${randomUUID()}`
  );
  return {
    ok: true,
    mode: "sandbox",
    data: {
      providerTopUpId: json.card_id || input.providerCardId,
      status: json.status || "processing",
      amountUsd: json.amount_usd ?? input.amountUsd,
      chargedUsd: json.charged_usd ?? null,
      apiBalanceUsd: json.balance_usd ?? null,
    },
  };
}

export async function freezeCard(input: {
  providerCardId: string;
  freeze: boolean;
}): Promise<AdapterResult<{ providerCardId: string; status: string }>> {
  if (cardsApiMode() === "mock") {
    return {
      ok: true,
      mode: "mock",
      data: { providerCardId: input.providerCardId, status: input.freeze ? "frozen_mock" : "active_mock" },
    };
  }
  const { json } = await vibedRequest<{ id?: string; status?: string }>(
    "POST",
    `/cards/${encodeURIComponent(input.providerCardId)}/${input.freeze ? "freeze" : "unfreeze"}`,
    {}
  );
  return {
    ok: true,
    mode: "sandbox",
    data: { providerCardId: json.id || input.providerCardId, status: json.status || (input.freeze ? "frozen" : "active") },
  };
}

export async function getCard(input: {
  providerCardId: string;
}): Promise<AdapterResult<{ providerCardId: string; status: string; last4: string; balanceUsd: number | null; frozen: boolean; activationPending: boolean }>> {
  if (cardsApiMode() === "mock") {
    return {
      ok: true,
      mode: "mock",
      data: {
        providerCardId: input.providerCardId,
        status: "active_mock",
        last4: mockLast4(input.providerCardId),
        balanceUsd: null,
        frozen: false,
        activationPending: false,
      },
    };
  }
  // Deliberately NO ?reveal=true: CardGate never requests card numbers/CVV.
  const { json } = await vibedRequest<VibedCard>("GET", `/cards/${encodeURIComponent(input.providerCardId)}`);
  return {
    ok: true,
    mode: "sandbox",
    data: {
      providerCardId: json.id || input.providerCardId,
      status: json.status || "active",
      last4: json.last4 || "----",
      balanceUsd: json.balance_usd ?? null,
      frozen: Boolean(json.frozen),
      activationPending: Boolean(json.activation_pending),
    },
  };
}

/** Sandbox-only purchase simulation; the card.transaction webhook follows. */
export async function simulateSandboxTransaction(input: {
  providerCardId: string;
  amountUsd: number;
  merchant: string;
  outcome: "approved" | "declined";
}): Promise<AdapterResult<{ providerCardId: string; status: string }>> {
  if (cardsApiMode() !== "sandbox") {
    throw new VibedApiError(409, "MOCK_MODE", "Sandbox transaction simulation needs a vbd_test_ key; use the mock simulate buttons instead.");
  }
  const { json } = await vibedRequest<{ status?: string }>(
    "POST",
    `/sandbox/cards/${encodeURIComponent(input.providerCardId)}/transactions`,
    { amount_usd: input.amountUsd, merchant: input.merchant, outcome: input.outcome }
  );
  return {
    ok: true,
    mode: "sandbox",
    data: { providerCardId: input.providerCardId, status: json.status || input.outcome },
  };
}

/**
 * Verify a Vibed webhook: X-Vibed-Signature is the hex HMAC-SHA256 of the
 * raw request body, keyed with the webhook secret from the dashboard.
 */
export function verifyWebhookSignature(rawBody: string, signature: string | null): boolean {
  const secret = (process.env.VIBED_WEBHOOK_SECRET || "").trim();
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const given = signature.trim().toLowerCase();
  if (given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given, "utf8"), Buffer.from(expected, "utf8"));
}

export function webhookSecretConfigured(): boolean {
  return Boolean((process.env.VIBED_WEBHOOK_SECRET || "").trim());
}
