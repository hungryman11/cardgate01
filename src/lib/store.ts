/**
 * CardGate demo store — in-memory, seeded with fictional data.
 *
 * Cloned from Isaac's hackathon shell store pattern. Runs with zero
 * external accounts or API keys; the Vibed Cards API adapter runs in
 * mock mode until sandbox keys are configured.
 *
 * THE COMPLIANCE GATE lives here: issueCardRecord() refuses to create a
 * virtual card for any applicant whose KYC status is not "approved",
 * and logs the blocked attempt to the audit trail. That block is the
 * product judges should see.
 *
 * Note: in-memory state resets on server restart / redeploy. Fine for
 * demos; NOT production persistence. Swap internals for Supabase later —
 * exported signatures are the contract.
 */
import type {
  Applicant,
  AuditEntry,
  CardTransaction,
  KycStatus,
  ProgrammeControls,
  VirtualCard,
  WebhookEvent,
} from "./types";

interface DemoDb {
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
      providerCardId: "card_mock_amara", issuedAt: now, updatedAt: now,
    },
    {
      id: "card-002", applicantId: "app-002", holderName: "Kwame M. (fictional)", last4: "9034",
      status: "active", currency: "USD", balanceUsd: 96.2, spendLimitUsd: 300,
      allowedCategories: ["Software & SaaS", "Office & Equipment"],
      providerCardId: "card_mock_kwame", issuedAt: now, updatedAt: now,
    },
    {
      id: "card-007", applicantId: "app-007", holderName: "Efua D. (fictional)", last4: "6651",
      status: "frozen", currency: "USD", balanceUsd: 420, spendLimitUsd: 750,
      allowedCategories: ["Advertising", "Software & SaaS"],
      providerCardId: "card_mock_efua", issuedAt: now, updatedAt: now,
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
    { id: "evt-001", at: now, source: "vibed-cards-sandbox", type: "card.topup.succeeded", payload: { cardId: "card-001", amountUsd: 250, note: "Mock event from seed data." } },
  ];

  return { applicants, cards, transactions, controls, audit, webhooks, seq: 100 };
}

const g = globalThis as unknown as { __cardgateDb?: DemoDb };
function db(): DemoDb {
  if (!g.__cardgateDb) g.__cardgateDb = seed();
  return g.__cardgateDb;
}

function nextId(prefix: string): string {
  const d = db();
  d.seq += 1;
  return `${prefix}-${d.seq}`;
}

export function appendAudit(action: string, subject: string, evidence: string, actor = DEMO_ACTOR): AuditEntry {
  const entry: AuditEntry = { id: nextId("audit"), at: new Date().toISOString(), actor, action, subject, evidence };
  db().audit.unshift(entry);
  return entry;
}

/* ---------------- Applicants / KYC workflow ---------------- */

export function listApplicants(): Applicant[] {
  return [...db().applicants].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getApplicant(id: string): Applicant | null {
  return db().applicants.find((a) => a.id === id) ?? null;
}

export function createApplicant(input: {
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
  appendAudit("applicant.created", record.id, `Applicant ${record.name} (${record.country}) entered KYC as pending. No virtual card may be issued yet.`);
  return record;
}

/**
 * Advance or decide an applicant. Human decision only — AI never calls this.
 * Approving requires a complete checklist; if programme controls require
 * clear screening, a flagged screening blocks approval too.
 */
export function updateApplicant(
  id: string,
  patch: {
    kycStatus?: KycStatus;
    checklist?: Partial<Applicant["checklist"]>;
    decisionNote?: string;
    risk?: Applicant["risk"];
  }
): { applicant: Applicant } | { error: string } {
  const record = getApplicant(id);
  if (!record) return { error: "applicant not found" };
  const before = record.kycStatus;

  if (patch.checklist) {
    record.checklist = { ...record.checklist, ...patch.checklist };
    appendAudit("applicant.checklist_updated", id, `KYC checklist updated for ${record.name}: ${JSON.stringify(record.checklist)}.`);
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
      appendAudit("applicant.screening_completed", id, record.screening.summary, "System (mock screening)");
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
    appendAudit(action, id, `KYC status ${before} -> ${patch.kycStatus} for ${record.name}. ${record.decisionNote}`.trim());
  }

  record.updatedAt = new Date().toISOString();
  return { applicant: record };
}

/* ---------------- Virtual cards (compliance gate) ---------------- */

export function listCards(): VirtualCard[] {
  return [...db().cards].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function listTransactions(cardId?: string): CardTransaction[] {
  const all = [...db().transactions].sort((a, b) => b.at.localeCompare(a.at));
  return cardId ? all.filter((t) => t.cardId === cardId) : all;
}

/**
 * Record a virtual card AFTER the adapter call. The gate check runs here
 * again (defence in depth): non-approved applicants can never get a card
 * record, and the blocked attempt is audit-logged.
 */
export function recordIssuedCard(input: {
  applicantId: string;
  providerCardId: string;
  last4: string;
  spendLimitUsd?: number;
  allowedCategories?: string[];
  adapterMode: string;
}): { card: VirtualCard } | { error: string } {
  const applicantRecord = getApplicant(input.applicantId);
  if (!applicantRecord) return { error: "applicant not found" };
  if (applicantRecord.kycStatus !== "approved") {
    appendAudit(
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
    issuedAt: now,
    updatedAt: now,
  };
  db().cards.unshift(card);
  appendAudit(
    "card.issued",
    card.id,
    `Virtual card •••• ${card.last4} issued to KYC-approved ${applicantRecord.name} via Cards API (${input.adapterMode} mode). Limit $${card.spendLimitUsd}; categories: ${card.allowedCategories.join(", ")}.`
  );
  return { card };
}

/** Pre-flight gate check for the API layer, before any adapter call. */
export function checkIssuanceGate(applicantId: string): { ok: true; applicant: Applicant } | { ok: false; error: string } {
  const applicantRecord = getApplicant(applicantId);
  if (!applicantRecord) return { ok: false, error: "applicant not found" };
  if (applicantRecord.kycStatus !== "approved") {
    appendAudit(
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

export function applyTopUp(cardId: string, amountUsd: number, source: string): { card: VirtualCard } | { error: string } {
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
  appendAudit("card.topup", card.id, `Virtual card •••• ${card.last4} topped up $${amountUsd} via ${source}. Balance $${card.balanceUsd}.`);
  return { card };
}

export function setCardFrozen(cardId: string, freeze: boolean, source: string): { card: VirtualCard } | { error: string } {
  const card = db().cards.find((c) => c.id === cardId);
  if (!card) return { error: "virtual card not found" };
  card.status = freeze ? "frozen" : "active";
  card.updatedAt = new Date().toISOString();
  appendAudit(freeze ? "card.frozen" : "card.unfrozen", card.id, `Virtual card •••• ${card.last4} ${freeze ? "frozen" : "unfrozen"} via ${source}.`);
  return { card };
}

/* ---------------- Programme controls ---------------- */

export function getControls(): ProgrammeControls {
  return { ...db().controls, allowedCategories: [...db().controls.allowedCategories] };
}

export function updateControls(patch: Partial<ProgrammeControls>): ProgrammeControls {
  Object.assign(db().controls, patch);
  appendAudit(
    "controls.updated",
    "programme-controls",
    `Controls updated: default limit $${db().controls.defaultSpendLimitUsd}, approval threshold $${db().controls.approvalThresholdUsd}, categories [${db().controls.allowedCategories.join(", ")}], requireScreeningClear=${db().controls.requireScreeningClear}, blockHighRisk=${db().controls.blockHighRisk}.`
  );
  return getControls();
}

/* ---------------- Audit & webhooks ---------------- */

export function listAudit(): AuditEntry[] {
  return [...db().audit];
}

export function listWebhooks(): WebhookEvent[] {
  return [...db().webhooks];
}

/**
 * Record an inbound Cards API webhook and apply its effect:
 *  - card.topup.succeeded  -> balance += amountUsd
 *  - card.transaction.succeeded -> balance -= amountUsd (if category allowed
 *    and balance/limit permit; otherwise recorded as declined)
 *  - card.transaction.declined -> transaction recorded, balance unchanged
 *  - card.issued -> audit only (issuance itself goes through the gate)
 *  - card.frozen / card.unfrozen -> status change
 */
export function recordWebhook(source: string, payload: Record<string, unknown>): WebhookEvent {
  const type = typeof payload.type === "string" ? payload.type : "event.received";
  const event: WebhookEvent = { id: nextId("evt"), at: new Date().toISOString(), source, type, payload };
  db().webhooks.unshift(event);
  appendAudit("webhook.received", event.id, `${source} sent ${type}.`, "System (webhook)");

  const cardId = typeof payload.cardId === "string" ? payload.cardId : "";
  const card = db().cards.find((c) => c.id === cardId || c.providerCardId === cardId);
  const amount = typeof payload.amountUsd === "number" ? payload.amountUsd : 0;

  if (card && type === "card.topup.succeeded" && amount > 0) {
    applyTopUp(card.id, amount, `webhook ${event.id}`);
  } else if (card && (type === "card.transaction.succeeded" || type === "card.transaction.declined") && amount > 0) {
    const category = typeof payload.category === "string" ? payload.category : "Software & SaaS";
    const merchant = typeof payload.merchant === "string" ? payload.merchant : "Demo merchant (fictional)";
    const categoryAllowed = card.allowedCategories.includes(category);
    const withinBalance = amount <= card.balanceUsd;
    const withinLimit = amount <= card.spendLimitUsd;
    const succeeded = type === "card.transaction.succeeded" && card.status === "active" && categoryAllowed && withinBalance && withinLimit;
    if (succeeded) card.balanceUsd = Math.round((card.balanceUsd - amount) * 100) / 100;
    card.updatedAt = new Date().toISOString();
    const reason = succeeded
      ? "Within limit, allowed category, sufficient balance."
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
    appendAudit(
      succeeded ? "card.transaction" : "card.transaction_declined",
      card.id,
      `${merchant} $${amount} (${category}) on virtual card •••• ${card.last4}. ${reason} Balance $${card.balanceUsd}.`,
      "System (webhook)"
    );
  } else if (card && type === "card.frozen") {
    setCardFrozen(card.id, true, `webhook ${event.id}`);
  } else if (card && type === "card.unfrozen") {
    setCardFrozen(card.id, false, `webhook ${event.id}`);
  } else if (type === "card.issued") {
    appendAudit("card.issued_webhook", card?.id ?? event.id, "Cards API confirmed virtual card issuance (mock/sandbox event).", "System (webhook)");
  }

  return event;
}

export function resetDemoData(): void {
  g.__cardgateDb = seed();
  appendAudit("demo.reset", "demo-data", "Demo data reset to the fictional CardGate seed dataset.");
}
