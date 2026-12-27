/**
 * CardGate demo-state persistence.
 *
 * Why: on Vercel, each serverless instance used to hold its own
 * in-memory copy of the demo store, so views flipped between instances
 * (issued cards vanished/reappeared, totals disagreed). When
 * BLOB_READ_WRITE_TOKEN is configured, the whole demo state is stored
 * as one JSON document in a PRIVATE Vercel Blob store at a fixed
 * pathname, so every instance loads/saves the same state.
 *
 * Without the token (local dev, mock smoke tests) state stays in
 * process memory, exactly as before.
 *
 * Concurrency: operations are serialised within an instance; across
 * instances it is last-write-wins. Acceptable for a fictional-data
 * hackathon demo; NOT a production database. Documented in README.
 *
 * State must never contain API keys/secrets or full card numbers/CVV/
 * OTP codes. Webhook payloads are sanitised in the store before they
 * reach state, and scrubSecrets() below is a second line of defence
 * applied to every save.
 */

export interface StateBackend {
  kind: "memory" | "blob" | "custom";
  load(): Promise<string | null>;
  save(json: string): Promise<void>;
}

export const STATE_PATHNAME = "cardgate/demo-state-v1.json";

/** In-memory backend (also used as the fake in unit tests). */
export function createMemoryBackend(initial: string | null = null): StateBackend & { dump(): string | null } {
  let value = initial;
  return {
    kind: "memory",
    async load() {
      return value;
    },
    async save(json: string) {
      value = json;
    },
    dump() {
      return value;
    },
  };
}

const g = globalThis as unknown as {
  __cardgateBackend?: StateBackend;
  __cardgateBackendOverride?: StateBackend | null;
};

/** Test hook: inject a fake backend (or null to restore default). */
export function __setBackendForTests(backend: StateBackend | null): void {
  g.__cardgateBackendOverride = backend;
}

function blobBackend(token: string): StateBackend {
  return {
    kind: "blob",
    async load() {
      const { get } = await import("@vercel/blob");
      const result = await get(STATE_PATHNAME, {
        access: "private",
        token,
        // Bypass CDN cache: always read the latest state from origin,
        // otherwise instances can still observe stale copies.
        useCache: false,
      });
      if (!result || result.statusCode !== 200 || !result.stream) return null;
      return await new Response(result.stream).text();
    },
    async save(json: string) {
      const { put } = await import("@vercel/blob");
      await put(STATE_PATHNAME, json, {
        access: "private",
        token,
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "application/json",
        cacheControlMaxAge: 0,
      });
    },
  };
}

export function getBackend(): StateBackend {
  if (g.__cardgateBackendOverride) return g.__cardgateBackendOverride;
  if (!g.__cardgateBackend) {
    const token = (process.env.BLOB_READ_WRITE_TOKEN || "").trim();
    g.__cardgateBackend = token ? blobBackend(token) : createMemoryBackend();
  }
  return g.__cardgateBackend;
}

export function persistenceMode(): "memory" | "blob" | "custom" {
  return getBackend().kind;
}

/** True when a test injected a backend; such backends always exercise load/save. */
export function hasBackendOverride(): boolean {
  return Boolean(g.__cardgateBackendOverride);
}

const SECRET_KEYS = new Set([
  "vibed_api_key",
  "blob_read_write_token",
  "vibed_webhook_secret",
  "webhook_secret",
  "api_key",
  "apikey",
  "secret",
  "authorization",
  "cvv",
  "pan",
  "card_number",
  "number",
  "otp",
  "code",
  "details_url",
  "wallet_link",
]);

/**
 * Deep-scrub secret-shaped keys before saving. `last4` is kept (it is
 * not a card number); full numbers/CVV/codes/keys are dropped.
 * Note: this also drops a webhook payload's `code` field, which the
 * store already redacts — defence in depth, not the primary control.
 */
export function scrubSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrubSecrets);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEYS.has(k.toLowerCase())) continue;
      out[k] = scrubSecrets(v);
    }
    return out;
  }
  return value;
}

export function serializeState(state: unknown): string {
  return JSON.stringify(scrubSecrets(state));
}
