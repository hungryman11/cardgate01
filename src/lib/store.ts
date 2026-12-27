/**
 * CardGate demo store — seeded fictional data, persisted across
 * serverless instances when BLOB_READ_WRITE_TOKEN is configured
 * (private Vercel Blob, one JSON state document; see persistence.ts).
 * Without the token it falls back to process memory for local dev.
 *
 * THE COMPLIANCE GATE lives here: recordIssuedCardSync() refuses to create
 * a virtual card for any applicant whose KYC status is not "approved",
 * and logs the blocked attempt to the audit trail. That block is the
 * product judges should see.
 *
 * Structure: synchronous *Sync functions operate on the state bound to
 * the current async context; exported async wrappers load state,
 * run the sync function, and save on mutation. API routes must await
 * the exported wrappers. Cross-instance concurrency is
 * last-write-wins (demo-grade; documented in README).
 */
import { AsyncLocalStorage } from "async_hooks";
import { getBackend, hasBackendOverride, serializeState } from "./persistence";
import type {
  Applicant,
  AuditEntry,
  CardTransaction,
  KycStatus,
  ProgrammeControls,
  VirtualCard,
  WebhookEvent,
} from "./types";

export interface DemoDb {
  applicants: Applicant[];
  cards: VirtualCard[];
  transactions: CardTransaction[];
  controls: ProgrammeControls;
  audit: AuditEntry[];
  webhooks: WebhookEvent[];
  seq: number;
}

const DEMO_ACTOR = "Demo User (Compliance Lead)";

function applicant(
  partial: Partial<Applicant> & Pick<Applicant, "id" | "name" | "country" | "kycStatus">
): Applicant {
  const now = new Date().toISOString();
  return {
    email: `${partial.id}@example.invalid`,
    applicantType: "freelancer",
    team: "Independent (fictional)",
    risk: "low",
    checklist: { governmentId: false, proofOfAddress: false, selfieLiveness: false, sourceOfFunds: false },
    screening: { status: "not_run", sanctionsMatchScore: null, pep: false, summary: "Screening not run yet.", screenedAt: null },
    decisionNote: "",
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

const FULL_CHECKLIST = { governmentId: true, proofOfAddress: true, selfieLiveness: true, sourceOfFunds: true };

function seed(): DemoDb {
  const now = new Date().toISOString();
  const applicants: Applicant[] = [
    applicant({
      id: "app-001", name: "Amara O. (fictional)", country: "Nigeria", kycStatus: "approved",
      applicantType: "freelancer", team: "Independent designer (fictional)", risk: "low",
      checklist: { ...FULL_CHECKLIST },
      screening: { status: "clear", sanctionsMatchScore: 4, pep: false, summary: "No sanctions or PEP match. Name checked against demo lists.", screenedAt: now },
      decisionNote: "Approved: documents verified, screening clear, low risk.",
    }),
    applicant({
      id: "app-002", name: "Kwame M. (fictional)", country: "Ghana", kycStatus: "approved",
      applicantType: "remote_team_member", team: "Savanna Support Team (fictional)", risk: "low",
      checklist: { ...FULL_CHECKLIST },
      screening: { status: "clear", sanctionsMatchScore: 7, pep: false, summary: "No sanctions or PEP match.", screenedAt: now },
      decisionNote: "Approved for team software spend within default controls.",
    }),
    applicant({
      id: "app-003", name: "Zainab K. (fictional)", country: "Kenya", kycStatus: "screening",
      applicantType: "freelancer", team: "Independent marketer (fictional)", risk: "medium",
      checklist: { ...FULL_CHECKLIST },
      screening: { status: "flagged", sanctionsMatchScore: 82, pep: false, summary: "Fuzzy sanctions name match at 82%. Needs date-of-birth and nationality disambiguation before any decision.", screenedAt: now },
      decisionNote: "",
    }),
    applicant({
      id: "app-004", name: "Tunde A. (fictional)", country: "Nigeria", kycStatus: "documents",
      applicantType: "remote_team_member", team: "Lagos Ops Collective (fictional)", risk: "medium",
      checklist: { governmentId: true, proofOfAddress: false, selfieLiveness: true, sourceOfFunds: false },
      screening: { status: "not_run", sanctionsMatchScore: null, pep: false, summary: "Screening runs after documents are complete.", screenedAt: null },
    }),
    applicant({
      id: "app-005", name: "Nia W. (fictional)", country: "Kenya", kycStatus: "pending",
      applicantType: "freelancer", team: "Independent developer (fictional)", risk: "low",
    }),
    applicant({
      id: "app-006", name: "Ibrahim S. (fictional)", country: "Nigeria", kycStatus: "rejected",
      applicantType: "freelancer", team: "Independent (fictional)", risk: "high",
      checklist: { governmentId: true, proofOfAddress: true, selfieLiveness: false, sourceOfFunds: false },
      screening: { status: "flagged", sanctionsMatchScore: 64, pep: true, summary: "PEP indicator plus incomplete source-of-funds evidence. Escalated and rejected for card issuance.", screenedAt: now },
      decisionNote: "Rejected: incomplete evidence and unresolved PEP flag. No virtual card may be issued.",
    }),
    applicant({
      id: "app-007", name: "Efua D. (fictional)", country: "Ghana", kycStatus: "approved",
      applicantType: "team_admin", team: "Accra Creative Studio (fictional)", risk: "medium",
      checklist: { ...FULL_CHECKLIST },
      screening: { status: "clear", sanctionsMatchScore: 11, pep: false, summary: "No sanctions or PEP match. Medium risk due to higher requested limit.", screenedAt: now },
      decisionNote: "Approved with reduced limit and advertising category enabled.",
    }),
    applicant({
      id: "app-008", name: "Chidi E. (fictional)", country: "Nigeria", kycStatus: "documents",
      applicantType: "freelancer", team: "Independent video editor (fictional)", risk: "low",
      checklist: { governmentId: true, proofOfAddress: true, selfieLiveness: false, sourceOfFunds: true },
    }),
  ];

  const cards: VirtualCard[] = [
    {
      id: "card-001", applicantId: "app-001", holderName: "Amara O. (fictional)", last4: "4217",
      status: "active", currency: "USD", balanceUsd: 184.5, spendLimitUsd: 500,
      allowedCategories: ["Software & SaaS", "Education", "Office & Equipment"],
      providerCardId: "card_mock_amara", adapterMode: "mock", issuedAt: now, updatedAt: now,
    },
    {
      id: "card-002", applicantId: "app-002", holderName: "Kwame M. (fictional)", last4: "9034",
      status: "active", currency: "USD", balanceUsd: 96.2, spendLimitUsd: 300,
      allowedCategories: ["Software & SaaS", "Office & Equipment"],
      providerCardId: "card_mock_kwame", adapterMode: "mock", issuedAt: now, updatedAt: now,
    },
    {
      id: "card-007", applicantId: "app-007", holderName: "Efua D. (fictional)", last4: "6651",
      status: "frozen", currency: "USD", balanceUsd: 420, spendLimitUsd: 750,
      allowedCategories: ["Advertising", "Software & SaaS"],
      providerCardId: "card_mock_efua", adapterMode: "mock", issuedAt: now, updatedAt: now,
    },
  ];

  const transactions: CardTransaction[] = [
    { id: "txn-001", cardId: "card-001", at: now, type: "topup", merchant: "CardGate top-up (mock)", category: "Top-up", amountUsd: 250, status: "succeeded", note: "Sandbox/mock top-up." },
    { id: "txn-002", cardId: "card-001", at: now, type: "purchase", merchant: "DesignTool SaaS (fictional)", category: "Software & SaaS", amountUsd: 45.5, status: "succeeded", note: "Within limit and allowed category." },
    { id: "txn-003", cardId: "card-001", at: now, type: "declined", merchant: "Crypto Exchange (fictional)", category: "Cash-like / Crypto", amountUsd: 100, status: "declined", note: "Declined: merchant category not allowed by CardGate controls." },
    { id: "txn-004", cardId: "card-002", at: now, type: "purchase", merchant: "Helpdesk SaaS (fictional)", category: "Software & SaaS", amountUsd: 29, status: "succeeded", note: "Within limit and allowed category." },
  ];

  const controls: ProgrammeControls = {
    defaultSpendLimitUsd: 500,
    allowedCategories: ["Software & SaaS", "Advertising", "Office & Equipment", "Education", "Travel"],
    approvalThresholdUsd: 1000,
    requireScreeningClear: true,
    blockHighRisk: true,
  };

  const audit: AuditEntry[] = [
    { id: "audit-001", at: now, actor: "System", action: "demo.seeded", subject: "demo-data", evidence: "Fictional CardGate demo dataset loaded. Mock Cards API; no real cards or funds." },
    { id: "audit-002", at: now, actor: DEMO_ACTOR, action: "applicant.approved", subject: "app-001", evidence: "KYC complete, screening clear, low risk. Virtual card issuance unlocked." },
    { id: "audit-003", at: now, actor: "System (compliance gate)", action: "card.issuance_blocked", subject: "app-003", evidence: "Issuance blocked in seed scenario: applicant in screening with flagged sanctions match." },
  ];

  const webhooks: WebhookEvent[] = [
    { id: "evt-001", at: now, source: "demo-simulate", type: "card.topup.succeeded", payload: { cardId: "card-001", amountUsd: 250, note: "Mock event from seed data." } },
  ];

  return { applicants, cards, transactions, controls, audit, webhooks, seq: 100 };
}

const g = globalThis as unknown as { __cardgateDb?: DemoDb; __cardgateQueue?: Promise<unknown> };
const als = new AsyncLocalStorage<DemoDb>();

function db(): DemoDb {
  const bound = als.getStore();
  if (bound) return bound;
  if (!g.__cardgateDb) g.__cardgateDb = seed();
  return g.__cardgateDb;
}

function isValidState(value: unknown): value is DemoDb {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    Array.isArray(v.applicants) &&
    Array.isArray(v.cards) &&
    Array.isArray(v.transactions) &&
    Array.isArray(v.audit) &&
    Array.isArray(v.webhooks) &&
    Boolean(v.controls) &&
    typeof v.seq === "number"
  );
}

/**
 * Load state, run `fn` against it, save if mutating. Operations are
 * serialised within this instance; across instances last-write-wins.
 * Seed-on-first-load: an empty/corrupt blob is replaced with the seed
 * dataset and saved immediately so other instances converge on it.
 */
async function withStore<T>(mutate: boolean, fn: () => T): Promise<T> {
  const run = async (): Promise<T> => {
    const backend = getBackend();
    if (backend.kind === "memory" && !hasBackendOverride()) {
      // Local fallback: process-memory state, no serialisation needed.
      return als.run(db(), fn);
    }
    const raw = await backend.load();
    let state: DemoDb | null = null;
    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (isValidState(parsed)) state = parsed;
      } catch {
        state = null;
      }
    }
    const seeded = state === null;
    const finalState: DemoDb = state ?? seed();
    const result = als.run(finalState, fn);
    if (mutate || seeded) await backend.save(serializeState(finalState));
    return result;
  };
  const queued = (g.__cardgateQueue ?? Promise.resolve()).then(run, run);
  g.__cardgateQueue = queued.catch(() => undefined);
  return queued;
}

const read = <T,>(fn: () => T): Promise<T> => withStore(false, fn);
const mutate = <T,>(fn: () => T): Promise<T> => withStore(true, fn);

function nextId(prefix: string): string {
  const d = db();
  d.seq += 1;
  return `${prefix}-${d.seq}`;
}

function appendAuditSync(action: string, subject: string, evidence: string, actor = DEMO_ACTOR): AuditEntry {
  const entry: AuditEntry = { id: nextId("audit"), at: new Date().toISOString(), actor, action, subject, evidence };
  db().audit.unshift(entry);
  return entry;
}

/* ---------------- Applicants / KYC workflow ---------------- */

function listApplicantsSync(): Applicant[] {
  return [...db().applicants].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function getApplicantSync(id: string): Applicant | null {
  return db().applicants.find((a) => a.id === id) ?? null;
}

function createApplicantSync(input: {
  name: string;
  email?: string;
  country: string;
  applicantType?: Applicant["applicantType"];
  team?: string;
}): Applicant {
  const now = new Date().toISOString();
  const record = applicant({
    id: nextId("app"),
    name: input.name,
    country: input.country,
    kycStatus: "pending",
    email: input.email || `${input.name.toLowerCase().replace(/[^a-z0-9]+/g, ".")}@example.invalid`,
    applicantType: input.applicantType ?? "freelancer",
    team: input.team || "Independent (fictional)",
    createdAt: now,
    updatedAt: now,
  });
  db().applicants.unshift(record);
  appendAuditSync("applicant.created", record.id, `Applicant ${record.name} (${record.country}) entered KYC as pending. No virtual card may be issued yet.`);
  return record;
}

/**
 * Advance or decide an applicant. Human decision only — AI never calls this.
 * Approving requires a complete checklist; if programme controls require
 * clear screening, a flagged screening blocks approval too.
 */
function updateApplicantSync(
  id: string,
  patch: {
    kycStatus?: KycStatus;
    checklist?: Partial<Applicant["checklist"]>;
    decisionNote?: string;
    risk?: Applicant["risk"];
  }
): { applicant: Applicant } | { error: string } {
  const record = getApplicantSync(id);
  if (!record) return { error: "applicant not found" };
  const before = record.kycStatus;

  if (patch.checklist) {
    record.checklist = { ...record.checklist, ...patch.checklist };
    appendAuditSync("applicant.checklist_updated", id, `KYC checklist updated for ${record.name}: ${JSON.stringify(record.checklist)}.`);
  }
  if (patch.risk) record.risk = patch.risk;
  if (patch.decisionNote !== undefined) record.decisionNote = patch.decisionNote;

  if (patch.kycStatus && patch.kycStatus !== before) {
    if (patch.kycStatus === "screening" && record.screening.status === "not_run") {
      // Deterministic mock screening so the demo flow is repeatable.
      const flagged = record.risk === "high";
      record.screening = {
        status: flagged ? "flagged" : "clear",
        sanctionsMatchScore: flagged ? 71 : 6,
        pep: false,
        summary: flagged
          ? "Mock screening flagged a possible name match. Human disambiguation required."
          : "Mock screening clear: no sanctions or PEP match.",
        screenedAt: new Date().toISOString(),
      };
      appendAuditSync("applicant.screening_completed", id, record.screening.summary, "System (mock screening)");
    }
    if (patch.kycStatus === "approved") {
      const complete = Object.values(record.checklist).every(Boolean);
      if (!complete) {
        return { error: "Cannot approve: KYC checklist is incomplete. Complete government ID, proof of address, selfie/liveness and source of funds first." };
      }
      if (db().controls.requireScreeningClear && record.screening.status !== "clear") {
        return { error: "Cannot approve: programme controls require clear sanctions/PEP screening before approval." };
      }
      if (db().controls.blockHighRisk && record.risk === "high") {
        return { error: "Cannot approve: programme controls block high-risk applicants from virtual card issuance." };
      }
    }
    record.kycStatus = patch.kycStatus;
    const action =
      patch.kycStatus === "approved" ? "applicant.approved" :
      patch.kycStatus === "rejected" ? "applicant.rejected" : "applicant.status_changed";
    appendAuditSync(action, id, `KYC status ${before} -> ${patch.kycStatus} for ${record.name}. ${record.decisionNote}`.trim());
  }

  record.updatedAt = new Date().toISOString();
  return { applicant: record };
}

/* ---------------- Virtual cards (compliance gate) ---------------- */

function listCardsSync(): VirtualCard[] {
  return [...db().cards].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function listTransactionsSync(cardId?: string): CardTransaction[] {
  const all = [...db().transactions].sort((a, b) => b.at.localeCompare(a.at));
  return cardId ? all.filter((t) => t.cardId === cardId) : all;
}

/**
 * Record a virtual card AFTER the adapter call. The gate check runs here
 * again (defence in depth): non-approved applicants can never get a card
 * record, and the blocked attempt is audit-logged.
 */
function recordIssuedCardSync(input: {
  applicantId: string;
  providerCardId: string;
  last4: string;
  spendLimitUsd?: number;
  allowedCategories?: string[];
  adapterMode: string;
  providerStatus?: string;
}): { card: VirtualCard } | { error: string } {
  const applicantRecord = getApplicantSync(input.applicantId);
  if (!applicantRecord) return { error: "applicant not found" };
  if (applicantRecord.kycStatus !== "approved") {
    appendAuditSync(
      "card.issuance_blocked",
      applicantRecord.id,
      `Virtual card issuance BLOCKED for ${applicantRecord.name}: KYC status is "${applicantRecord.kycStatus}", not "approved". Compliance gate held.`,
      "System (compliance gate)"
    );
    return {
      error: `Compliance gate: virtual card issuance blocked. ${applicantRecord.name} is "${applicantRecord.kycStatus}", not KYC-approved. Approve the applicant first — the blocked attempt has been audit-logged.`,
    };
  }
  const now = new Date().toISOString();
  const card: VirtualCard = {
    id: nextId("card"),
    applicantId: applicantRecord.id,
    holderName: applicantRecord.name,
    last4: input.last4,
    status: "active",
    currency: "USD",
    balanceUsd: 0,
    spendLimitUsd: input.spendLimitUsd ?? db().controls.defaultSpendLimitUsd,
    allowedCategories: input.allowedCategories?.length ? input.allowedCategories : [...db().controls.allowedCategories],
    providerCardId: input.providerCardId,
    adapterMode: input.adapterMode === "sandbox" ? "sandbox" : "mock",
    providerStatus: input.providerStatus,
    issuedAt: now,
    updatedAt: now,
  };
  db().cards.unshift(card);
  appendAuditSync(
    "card.issued",
    card.id,
    `Virtual card •••• ${card.last4} issued to KYC-approved ${applicantRecord.name} via Cards API (${input.adapterMode} mode). Limit $${card.spendLimitUsd}; categories: ${card.allowedCategories.join(", ")}.`
  );
  return { card };
}

/** Pre-flight gate check for the API layer, before any adapter call. */
function checkIssuanceGateSync(applicantId: string): { ok: true; applicant: Applicant } | { ok: false; error: string } {
  const applicantRecord = getApplicantSync(applicantId);
  if (!applicantRecord) return { ok: false, error: "applicant not found" };
  if (applicantRecord.kycStatus !== "approved") {
    appendAuditSync(
      "card.issuance_blocked",
      applicantRecord.id,
      `Virtual card issuance BLOCKED for ${applicantRecord.name}: KYC status is "${applicantRecord.kycStatus}", not "approved". No Cards API call was made.`,
      "System (compliance gate)"
    );
    return {
      ok: false,
      error: `Compliance gate: virtual card issuance blocked. ${applicantRecord.name} is "${applicantRecord.kycStatus}", not KYC-approved. No Cards API call was made, and the blocked attempt has been audit-logged.`,
    };
  }
  return { ok: true, applicant: applicantRecord };
}

function applyTopUpSync(cardId: string, amountUsd: number, source: string): { card: VirtualCard } | { error: string } {
  const card = db().cards.find((c) => c.id === cardId);
  if (!card) return { error: "virtual card not found" };
  if (card.status !== "active") return { error: `Cannot top up a ${card.status} virtual card.` };
  if (!(amountUsd > 0)) return { error: "amountUsd must be positive" };
  card.balanceUsd = Math.round((card.balanceUsd + amountUsd) * 100) / 100;
  card.updatedAt = new Date().toISOString();
  db().transactions.unshift({
    id: nextId("txn"), cardId: card.id, at: card.updatedAt, type: "topup",
    merchant: "CardGate top-up (mock/sandbox)", category: "Top-up",
    amountUsd, status: "succeeded", note: `Top-up via ${source}. New balance $${card.balanceUsd}.`,
  });
  appendAuditSync("card.topup", card.id, `Virtual card •••• ${card.last4} topped up $${amountUsd} via ${source}. Balance $${card.balanceUsd}.`);
  return { card };
}

/** Sandbox top-ups answer 202 "processing": record pending, credit on webhook. */
function recordPendingTopUpSync(cardId: string, amountUsd: number, source: string): { card: VirtualCard } | { error: string } {
  const card = db().cards.find((c) => c.id === cardId);
  if (!card) return { error: "virtual card not found" };
  card.updatedAt = new Date().toISOString();
  db().transactions.unshift({
    id: nextId("txn"), cardId: card.id, at: card.updatedAt, type: "topup",
    merchant: "CardGate top-up (sandbox)", category: "Top-up",
    amountUsd, status: "processing",
    note: `Top-up processing via ${source}; balance credits on the topup.completed webhook.`,
  });
  appendAuditSync("card.topup_processing", card.id, `Virtual card •••• ${card.last4} top-up $${amountUsd} processing via ${source}. Awaiting topup.completed webhook.`);
  return { card };
}

/**
 * Complete a top-up exactly once, whichever provider event arrives first.
 *
 * Vibed sends BOTH topup.completed and a card.transaction credit event
 * ("Top up") for the same load. The first of the pair credits the card
 * (resolving the pending row we recorded at top-up time); the second is
 * recognised as the same load — no pending row, but a succeeded top-up
 * of the same amount within the webhook-retry window (deliveries retry
 * for up to ~12h per provider docs) — and is audit-logged with no
 * balance change. A genuinely new top-up always records a fresh pending
 * row first, so repeat top-ups of the same amount still credit.
 */
function completeTopUpSync(
  cardId: string,
  amountUsd: number,
  source: string
): { card: VirtualCard; credited: boolean } | { error: string } {
  const card = db().cards.find((c) => c.id === cardId);
  if (!card) return { error: "virtual card not found" };
  if (!(amountUsd > 0)) return { error: "amountUsd must be positive" };

  const pending = db().transactions.find(
    (txn) => txn.cardId === cardId && txn.type === "topup" && txn.status === "processing" && txn.amountUsd === amountUsd
  );
  if (pending) {
    if (card.status !== "active") return { error: `Cannot top up a ${card.status} virtual card.` };
    card.balanceUsd = Math.round((card.balanceUsd + amountUsd) * 100) / 100;
    card.updatedAt = new Date().toISOString();
    // The pending row itself resolves to succeeded: one +$ row, no pair.
    pending.status = "succeeded";
    pending.at = card.updatedAt;
    pending.note = `Top-up via ${source}. New balance $${card.balanceUsd}.`;
    appendAuditSync("card.topup", card.id, `Virtual card •••• ${card.last4} topped up $${amountUsd} via ${source}. Balance $${card.balanceUsd}.`);
    return { card, credited: true };
  }

  const retryWindowMs = 24 * 60 * 60 * 1000;
  const alreadyCredited = db().transactions.find(
    (txn) =>
      txn.cardId === cardId &&
      txn.type === "topup" &&
      txn.status === "succeeded" &&
      txn.amountUsd === amountUsd &&
      Date.now() - new Date(txn.at).getTime() < retryWindowMs
  );
  if (alreadyCredited) {
    appendAuditSync(
      "card.topup_credit_deduped",
      card.id,
      `Related provider credit event for $${amountUsd} top-up on virtual card •••• ${card.last4} via ${source} recorded without balance change; already credited exactly once. Balance $${card.balanceUsd}.`,
      "System (webhook)"
    );
    return { card, credited: false };
  }

  const result = applyTopUpSync(cardId, amountUsd, source);
  if ("error" in result) return result;
  return { card: result.card, credited: true };
}

function setCardFrozenSync(cardId: string, freeze: boolean, source: string): { card: VirtualCard } | { error: string } {
  const card = db().cards.find((c) => c.id === cardId);
  if (!card) return { error: "virtual card not found" };
  card.status = freeze ? "frozen" : "active";
  card.updatedAt = new Date().toISOString();
  appendAuditSync(freeze ? "card.frozen" : "card.unfrozen", card.id, `Virtual card •••• ${card.last4} ${freeze ? "frozen" : "unfrozen"} via ${source}.`);
  return { card };
}

/* ---------------- Programme controls ---------------- */

function getControlsSync(): ProgrammeControls {
  return { ...db().controls, allowedCategories: [...db().controls.allowedCategories] };
}

function updateControlsSync(patch: Partial<ProgrammeControls>): ProgrammeControls {
  Object.assign(db().controls, patch);
  appendAuditSync(
    "controls.updated",
    "programme-controls",
    `Controls updated: default limit $${db().controls.defaultSpendLimitUsd}, approval threshold $${db().controls.approvalThresholdUsd}, categories [${db().controls.allowedCategories.join(", ")}], requireScreeningClear=${db().controls.requireScreeningClear}, blockHighRisk=${db().controls.blockHighRisk}.`
  );
  return getControlsSync();
}

/* ---------------- Audit & webhooks ---------------- */

function listAuditSync(): AuditEntry[] {
  return [...db().audit];
}

function listWebhooksSync(): WebhookEvent[] {
  return [...db().webhooks];
}

/**
 * Record an inbound Cards API webhook and apply its effect.
 *
 * Real Vibed envelope (docs, checked 2026-12-27):
 *   { id, type, created_at, livemode, data: { card_id, client_ref, ... } }
 * Events: card.issued, card.failed, card.transaction, card.otp,
 * topup.completed, topup.failed, payment.completed/failed/expired/
 * underpaid, balance.low, test.ping. Deliveries retry, so a provider
 * event id already handled is acknowledged without re-applying effects.
 *
 * Legacy mock simulate payloads ({type:"card.topup.succeeded", cardId,
 * amountUsd, merchant, category}) keep working for the demo buttons.
 *
 * Payloads are sanitised before storage: verification codes, card
 * numbers, CVV and wallet/detail links are never stored or audit-logged.
 */
const SENSITIVE_KEYS = new Set(["code", "number", "cvv", "details_url", "wallet_link", "pan"]);

function sanitise(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitise);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEYS.has(k.toLowerCase()) ? "[redacted]" : sanitise(v);
    }
    return out;
  }
  return value;
}

function inferCategory(merchant: string, explicit?: unknown): string {
  if (typeof explicit === "string" && explicit) return explicit;
  const m = merchant.toLowerCase();
  if (/crypto|binance|coinbase|exchange/.test(m)) return "Cash-like / Crypto";
  if (/saas|software|github|figma|notion|slack|zoom|hosting|cloud/.test(m)) return "Software & SaaS";
  if (/ads|advertis|meta|google ads/.test(m)) return "Advertising";
  if (/airline|hotel|travel|flight/.test(m)) return "Travel";
  if (/grocer|supermarket|food/.test(m)) return "Groceries";
  return "Software & SaaS"; // demo default; real MCC mapping is a Phase 2 item
}

function recordWebhookSync(
  source: string,
  payload: Record<string, unknown>,
  opts: { verified?: boolean } = {}
): WebhookEvent {
  const type = typeof payload.type === "string" ? payload.type : "event.received";
  const providerEventId = typeof payload.id === "string" ? payload.id : undefined;

  if (providerEventId) {
    const seen = db().webhooks.find((w) => w.providerEventId === providerEventId);
    if (seen) {
      appendAuditSync("webhook.duplicate_ignored", seen.id, `${source} redelivered ${type} (${providerEventId}); already handled, effects not re-applied.`, "System (webhook)");
      return { ...seen, duplicate: true };
    }
  }

  const event: WebhookEvent = {
    id: nextId("evt"),
    at: new Date().toISOString(),
    source,
    type,
    payload: sanitise(payload) as Record<string, unknown>,
    providerEventId,
    verified: Boolean(opts.verified),
  };
  db().webhooks.unshift(event);
  appendAuditSync(
    "webhook.received",
    event.id,
    `${source} sent ${type}${event.verified ? " (signature verified)" : " (unverified demo/simulate path)"}.`,
    "System (webhook)"
  );

  const data = (payload.data && typeof payload.data === "object" ? payload.data : {}) as Record<string, unknown>;
  const payment = (data.payment && typeof data.payment === "object" ? data.payment : {}) as Record<string, unknown>;
  const cardRef =
    (typeof data.card_id === "string" && data.card_id) ||
    (typeof payment.card_id === "string" && payment.card_id) ||
    (typeof payload.cardId === "string" && payload.cardId) ||
    "";
  const clientRef = typeof data.client_ref === "string" ? data.client_ref : "";
  const card =
    db().cards.find((c) => c.id === cardRef || c.providerCardId === cardRef) ||
    (clientRef ? [...db().cards].reverse().find((c) => c.applicantId === clientRef) : undefined);
  // Amount magnitude only: live sandbox deliveries (2026-12-27) carry
  // amount_usd always positive for BOTH credits and purchases, with
  // data.is_credit distinguishing them — the documented signed-amount
  // convention (purchases negative) does not match live payloads.
  // amount_minor (cents) was observed when amount_usd was absent.
  // Balance maths always uses the absolute value; direction comes
  // from is_credit (see card.transaction below).
  const rawAmount =
    typeof data.amount_usd === "number" ? data.amount_usd :
    typeof data.amount_minor === "number" ? data.amount_minor / 100 :
    typeof payload.amountUsd === "number" ? payload.amountUsd : 0;
  const amount = Math.abs(rawAmount);

  const applyPurchase = (merchant: string, category: string, providerDeclined: boolean) => {
    if (!card || amount <= 0) return;
    const categoryAllowed = card.allowedCategories.includes(category);
    const withinBalance = amount <= card.balanceUsd;
    const withinLimit = amount <= card.spendLimitUsd;
    const succeeded = !providerDeclined && card.status === "active" && categoryAllowed && withinBalance && withinLimit;
    if (succeeded) card.balanceUsd = Math.round((card.balanceUsd - amount) * 100) / 100;
    card.updatedAt = new Date().toISOString();
    const reason = succeeded
      ? "Within limit, allowed category, sufficient balance."
      : providerDeclined
        ? "Declined by the card provider (sandbox simulation or issuer decline)."
        : card.status !== "active"
          ? `Declined: virtual card is ${card.status}.`
          : !categoryAllowed
            ? `Declined: category "${category}" is not allowed by CardGate controls.`
            : !withinLimit
              ? `Declined: $${amount} exceeds spend limit $${card.spendLimitUsd}.`
              : "Declined: insufficient balance.";
    db().transactions.unshift({
      id: nextId("txn"), cardId: card.id, at: card.updatedAt,
      type: succeeded ? "purchase" : "declined", merchant, category,
      amountUsd: amount, status: succeeded ? "succeeded" : "declined", note: reason,
    });
    appendAuditSync(
      succeeded ? "card.transaction" : "card.transaction_declined",
      card.id,
      `${merchant} $${amount} (${category}) on virtual card •••• ${card.last4}. ${reason} Balance $${card.balanceUsd}.`,
      "System (webhook)"
    );
  };

  switch (type) {
    case "topup.completed":
    case "card.topup.succeeded": // legacy mock simulate type
      if (card && amount > 0) completeTopUpSync(card.id, amount, `webhook ${event.id}`);
      break;
    case "topup.failed": {
      if (card) {
        const pending = db().transactions.find(
          (txn) => txn.cardId === card.id && txn.type === "topup" && txn.status === "processing" && txn.amountUsd === amount
        );
        if (pending) { pending.status = "declined"; pending.note = "Top-up failed; amount refunded to the API balance by the provider."; }
        appendAuditSync("card.topup_failed", card.id, `Top-up $${amount} failed for virtual card •••• ${card.last4}; provider refunds the API balance. Balance unchanged $${card.balanceUsd}.`, "System (webhook)");
      }
      break;
    }
    case "card.transaction": {
      const merchant =
        (typeof data.merchant === "string" && data.merchant) ||
        (typeof data.description === "string" && data.description) ||
        "Sandbox merchant";
      const status = typeof data.status === "string" ? data.status.toLowerCase() : "";
      const declined = status === "declined" || status === "failed" || Boolean(data.decline_reason) || data.outcome === "declined";
      // card.transaction covers purchases, declines, refunds AND top-ups.
      // Classification priority (live payload evidence 2026-12-27):
      // data.is_credit is authoritative when boolean — live sandbox
      // sends amount_usd positive for both directions (top-up credit:
      // amount 50, is_credit true; SaaS purchase: amount 39,
      // is_credit false, status "success"; declined: amount 80,
      // is_credit false). Trusting the documented sign convention
      // credited the $39 purchase (+$39 -> $89 instead of $11).
      // Only when is_credit is absent (mock/legacy payloads) fall back
      // to sign/description heuristics: positive amount or a
      // top-up/load/refund description means credit; a negative
      // legacy amount means purchase. Credits route through
      // completeTopUpSync, which credits exactly once across the
      // topup.completed + card.transaction pair, in either order.
      const creditDescription = /\btop[\s-]?up\b|\brefund\b|\bdeposit\b|card load/i.test(merchant);
      const isCreditEvent =
        typeof data.is_credit === "boolean"
          ? data.is_credit
          : rawAmount > 0 || creditDescription;
      if (isCreditEvent && declined) {
        appendAuditSync("card.transaction_declined", card?.id ?? event.id, `Provider credit event "${merchant}" $${amount} declined/failed; no balance change. Balance $${card?.balanceUsd ?? 0}.`, "System (webhook)");
      } else if (isCreditEvent) {
        if (card && amount > 0) {
          completeTopUpSync(card.id, amount, `webhook ${event.id} (card.transaction credit: ${merchant})`);
        }
      } else {
        applyPurchase(merchant, inferCategory(merchant, data.category), declined);
      }
      break;
    }
    case "card.transaction.succeeded": // legacy mock simulate type
    case "card.transaction.declined": {
      const merchant = typeof payload.merchant === "string" ? payload.merchant : "Demo merchant (fictional)";
      applyPurchase(merchant, inferCategory(merchant, payload.category), type === "card.transaction.declined");
      break;
    }
    case "card.issued":
      if (card) {
        card.providerStatus = typeof data.status === "string" ? data.status : card.providerStatus;
        if (typeof data.last4 === "string") card.last4 = data.last4;
        card.updatedAt = new Date().toISOString();
      }
      appendAuditSync("card.issued_webhook", card?.id ?? event.id, "Cards API confirmed virtual card issuance.", "System (webhook)");
      break;
    case "card.failed":
      if (card) { card.status = "closed"; card.providerStatus = "failed"; card.updatedAt = new Date().toISOString(); }
      appendAuditSync("card.failed", card?.id ?? event.id, `Virtual card failed at the provider${typeof data.reason === "string" ? `: ${data.reason}` : ""}. Price/top-ups refunded to the API balance per provider docs.`, "System (webhook)");
      break;
    case "card.frozen":
      if (card) setCardFrozenSync(card.id, true, `webhook ${event.id}`);
      break;
    case "card.unfrozen":
      if (card) setCardFrozenSync(card.id, false, `webhook ${event.id}`);
      break;
    case "card.otp":
      // Code itself was redacted by sanitise(); never stored or logged.
      appendAuditSync("card.otp_received", card?.id ?? event.id, "Verification code arrived for the cardholder (code redacted, not stored).", "System (webhook)");
      break;
    case "balance.low":
      appendAuditSync("api.balance_low", event.id, "Vibed API balance is below $25 (sandbox fake balance). No funds are added by CardGate.", "System (webhook)");
      break;
    case "test.ping":
      appendAuditSync("webhook.test_ping", event.id, "Vibed dashboard test event received and acknowledged.", "System (webhook)");
      break;
    default:
      if (type.startsWith("payment.")) {
        appendAuditSync(`webhook.${type}`, card?.id ?? event.id, `Customer payment event ${type} recorded; card balance changes arrive via topup/card events, so nothing was credited here.`, "System (webhook)");
      }
      break;
  }

  return event;
}

function resetDemoDataSync(): void {
  const fresh = seed();
  Object.assign(db(), fresh);
  if (!als.getStore()) g.__cardgateDb = db();
  appendAuditSync("demo.reset", "demo-data", "Demo data reset to the fictional CardGate seed dataset.");
}

/* ---------------- Public async API (persistence-aware) ----------------
 * API routes await these. Reads load the latest persisted state;
 * mutations load, apply, and save the whole state document.
 */

export const appendAudit = (
  action: string,
  subject: string,
  evidence: string,
  actor?: string
): Promise<AuditEntry> => mutate(() => appendAuditSync(action, subject, evidence, actor));

export const listApplicants = (): Promise<Applicant[]> => read(listApplicantsSync);
export const getApplicant = (id: string): Promise<Applicant | null> => read(() => getApplicantSync(id));
export const createApplicant = (
  input: Parameters<typeof createApplicantSync>[0]
): Promise<Applicant> => mutate(() => createApplicantSync(input));
export const updateApplicant = (
  id: string,
  patch: Parameters<typeof updateApplicantSync>[1]
): Promise<ReturnType<typeof updateApplicantSync>> => mutate(() => updateApplicantSync(id, patch));

export const listCards = (): Promise<VirtualCard[]> => read(listCardsSync);
export const listTransactions = (cardId?: string): Promise<CardTransaction[]> =>
  read(() => listTransactionsSync(cardId));

/** Cards + transactions from one consistent state load. */
export const listCardsAndTransactions = (): Promise<{
  cards: VirtualCard[];
  transactions: CardTransaction[];
}> => read(() => ({ cards: listCardsSync(), transactions: listTransactionsSync() }));

export const recordIssuedCard = (
  input: Parameters<typeof recordIssuedCardSync>[0]
): Promise<ReturnType<typeof recordIssuedCardSync>> => mutate(() => recordIssuedCardSync(input));

/**
 * Gate check is a mutation: a blocked attempt writes an audit entry
 * that must persist even though no card is issued.
 */
export const checkIssuanceGate = (
  applicantId: string
): Promise<ReturnType<typeof checkIssuanceGateSync>> => mutate(() => checkIssuanceGateSync(applicantId));

export const applyTopUp = (
  cardId: string,
  amountUsd: number,
  source: string
): Promise<ReturnType<typeof applyTopUpSync>> => mutate(() => applyTopUpSync(cardId, amountUsd, source));

export const recordPendingTopUp = (
  cardId: string,
  amountUsd: number,
  source: string
): Promise<ReturnType<typeof recordPendingTopUpSync>> =>
  mutate(() => recordPendingTopUpSync(cardId, amountUsd, source));

export const setCardFrozen = (
  cardId: string,
  freeze: boolean,
  source: string
): Promise<ReturnType<typeof setCardFrozenSync>> => mutate(() => setCardFrozenSync(cardId, freeze, source));

export const getControls = (): Promise<ProgrammeControls> => read(getControlsSync);
export const updateControls = (
  patch: Partial<ProgrammeControls>
): Promise<ProgrammeControls> => mutate(() => updateControlsSync(patch));

export const listAudit = (): Promise<AuditEntry[]> => read(listAuditSync);
export const listWebhooks = (): Promise<WebhookEvent[]> => read(listWebhooksSync);
export const recordWebhook = (
  source: string,
  payload: Record<string, unknown>,
  opts: { verified?: boolean } = {}
): Promise<WebhookEvent> => mutate(() => recordWebhookSync(source, payload, opts));

export const resetDemoData = (): Promise<void> => mutate(resetDemoDataSync);
