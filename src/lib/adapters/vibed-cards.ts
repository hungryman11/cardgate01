/**
 * Vibed Cards API adapter — CardGate's sponsor integration for the
 * Vibed Hackathon (Cards track, White-label Cards API).
 *
 * Modes:
 *  - MOCK (default): deterministic fictional responses. Used until Vibed
 *    sandbox keys arrive, and keeps the demo alive if the API is down.
 *    No network calls, no real cards, no funds, no wallet, no token.
 *  - SANDBOX: active only when BOTH VIBED_API_KEY and VIBED_API_BASE_URL
 *    are set in the environment. Endpoint paths and auth format below are
 *    placeholders marked TODO(verify with Vibed docs) — confirm them from
 *    the official developer docs (vibed.cards/developers/docs) with the
 *    sandbox keys before the first real call. Do not guess them as fact.
 *
 * Safety boundaries (Isaac's approved concept): sandbox demonstration only.
 * No live card creation, no holding user funds, no no-KYC marketing,
 * no token launch, no wallet connection, no payment.
 *
 * Callers must appendAudit() for every state-changing result so the audit
 * trail covers external actions too. The compliance gate (KYC approved
 * before issuance) lives in the store/API layer, NOT here — this adapter
 * must never be called for a non-approved applicant.
 */

export type AdapterMode = "mock" | "sandbox";

export interface AdapterResult<T> {
  ok: boolean;
  mode: AdapterMode;
  data: T;
}

export interface CardholderResult {
  providerCardholderId: string;
  status: string;
}

export interface VirtualCardResult {
  providerCardId: string;
  last4: string;
  status: string;
}

export interface TopUpResult {
  providerTopUpId: string;
  status: string;
  amountUsd: number;
}

function mode(): AdapterMode {
  return process.env.VIBED_API_KEY && process.env.VIBED_API_BASE_URL ? "sandbox" : "mock";
}

export function cardsApiMode(): AdapterMode {
  return mode();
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

async function sandboxCall<T>(path: string, body: Record<string, unknown>): Promise<T> {
  // TODO(verify with Vibed docs): confirm base URL, path, auth header and
  // request/response shapes from the official Cards API documentation and
  // sandbox credentials before relying on this. Sandbox keys only.
  const base = process.env.VIBED_API_BASE_URL!.replace(/\/$/, "");
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.VIBED_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Vibed Cards API sandbox ${res.status} on ${path}`);
  return (await res.json()) as T;
}

export async function createCardholder(input: {
  applicantId: string;
  name: string;
  email: string;
  country: string;
}): Promise<AdapterResult<CardholderResult>> {
  if (mode() === "mock") {
    return {
      ok: true,
      mode: "mock",
      data: { providerCardholderId: mockId("holder", input.applicantId), status: "created_mock" },
    };
  }
  // TODO(verify with Vibed docs): endpoint + payload for cardholder creation.
  const data = await sandboxCall<CardholderResult>("/cardholders", { ...input });
  return { ok: true, mode: "sandbox", data };
}

export async function issueVirtualCard(input: {
  applicantId: string;
  providerCardholderId: string;
  spendLimitUsd: number;
  allowedCategories: string[];
}): Promise<AdapterResult<VirtualCardResult>> {
  if (mode() === "mock") {
    return {
      ok: true,
      mode: "mock",
      data: {
        providerCardId: mockId("card", `${input.applicantId}-${Date.now()}`),
        last4: mockLast4(input.applicantId),
        status: "active_mock",
      },
    };
  }
  // TODO(verify with Vibed docs): endpoint + payload for virtual card issuance,
  // including how spend limits / merchant controls are represented.
  const data = await sandboxCall<VirtualCardResult>("/cards", { ...input });
  return { ok: true, mode: "sandbox", data };
}

export async function topUp(input: {
  providerCardId: string;
  amountUsd: number;
}): Promise<AdapterResult<TopUpResult>> {
  if (mode() === "mock") {
    return {
      ok: true,
      mode: "mock",
      data: {
        providerTopUpId: mockId("topup", `${input.providerCardId}-${Date.now()}`),
        status: "succeeded_mock",
        amountUsd: input.amountUsd,
      },
    };
  }
  // TODO(verify with Vibed docs): endpoint + payload for card top-up.
  // Sandbox funds only; never real money in the hackathon build.
  const data = await sandboxCall<TopUpResult>(`/cards/${input.providerCardId}/topups`, {
    amountUsd: input.amountUsd,
  });
  return { ok: true, mode: "sandbox", data };
}

export async function freezeCard(input: {
  providerCardId: string;
  freeze: boolean;
}): Promise<AdapterResult<{ providerCardId: string; status: string }>> {
  if (mode() === "mock") {
    return {
      ok: true,
      mode: "mock",
      data: { providerCardId: input.providerCardId, status: input.freeze ? "frozen_mock" : "active_mock" },
    };
  }
  // TODO(verify with Vibed docs): endpoint for freeze/unfreeze.
  const data = await sandboxCall<{ providerCardId: string; status: string }>(
    `/cards/${input.providerCardId}/${input.freeze ? "freeze" : "unfreeze"}`,
    {}
  );
  return { ok: true, mode: "sandbox", data };
}

export async function getCard(input: {
  providerCardId: string;
}): Promise<AdapterResult<{ providerCardId: string; status: string; last4: string }>> {
  if (mode() === "mock") {
    return {
      ok: true,
      mode: "mock",
      data: { providerCardId: input.providerCardId, status: "active_mock", last4: mockLast4(input.providerCardId) },
    };
  }
  // TODO(verify with Vibed docs): endpoint + response shape for card lookup.
  const data = await sandboxCall<{ providerCardId: string; status: string; last4: string }>(
    `/cards/${input.providerCardId}`,
    {}
  );
  return { ok: true, mode: "sandbox", data };
}
