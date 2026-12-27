const assert = require("assert");
const store = require("./store.js");
const persistence = require("./persistence.js");
const types = require("./types.js");

(async () => {
  // Fake shared backend simulating Blob across "instances": every store
  // operation must load/save through it.
  const backend = persistence.createMemoryBackend();
  persistence.__setBackendForTests(backend);

  // Seed-on-first-load persists
  const applicants = await store.listApplicants();
  assert.strictEqual(applicants.length, 8, "seed applicants");
  assert.ok(backend.dump(), "seed saved to backend");

  // Mutation persists and is visible on next load (new instance view)
  const created = await store.createApplicant({ name: "Test Person (fictional)", country: "Nigeria" });
  const after = await store.listApplicants();
  assert.ok(after.some((a) => a.id === created.id), "created applicant persisted");

  // Compliance gate blocks + audit persists
  const gate = await store.checkIssuanceGate("app-003");
  assert.strictEqual(gate.ok, false);
  const audit = await store.listAudit();
  assert.ok(audit.some((e) => e.action === "card.issuance_blocked" && e.subject === "app-003"));

  // Sandbox-issued card with non-pp_test_ id (live-observed format)
  const issued = await store.recordIssuedCard({
    applicantId: "app-001",
    providerCardId: "card_test_online_abc123",
    last4: "----",
    adapterMode: "sandbox",
    providerStatus: "active",
  });
  assert.ok(!("error" in issued), "sandbox card recorded");
  assert.strictEqual(types.isSandboxIssuedCard(issued.card), true, "sandbox recognition by adapterMode");
  const cards = await store.listCards();
  const found = cards.find((c) => c.id === issued.card.id);
  assert.ok(found && types.isSandboxIssuedCard(found), "sandbox card survives reload");
  const seedCard = cards.find((c) => c.id === "card-001");
  assert.strictEqual(types.isSandboxIssuedCard(seedCard), false, "seeded mock card stays local-only");

  // Pending top-up then webhook completion credits exactly once
  await store.recordPendingTopUp(issued.card.id, 50, "Vibed sandbox");
  let snap = await store.listCardsAndTransactions();
  assert.strictEqual(snap.cards.find((c) => c.id === issued.card.id).balanceUsd, 0, "pending does not credit");
  const payload = { id: "evt_test_1", type: "topup.completed", livemode: false,
    data: { card_id: "card_test_online_abc123", client_ref: "app-001", amount_usd: 50 } };
  await store.recordWebhook("vibed", payload, { verified: true });
  await store.recordWebhook("vibed", payload, { verified: true }); // duplicate delivery
  snap = await store.listCardsAndTransactions();
  assert.strictEqual(snap.cards.find((c) => c.id === issued.card.id).balanceUsd, 50, "webhook credits once");

  // Live sequence 2026-12-27: Vibed also sends a card.transaction credit
  // for the same load — exact live shape: amount_usd 50 (positive),
  // is_credit true, merchant "Top up". It must NOT debit or
  // double-credit: balance stays exactly $50, the pending row has
  // resolved to a single succeeded +$50 row, and no -$50
  // purchase/declined row exists.
  await store.recordWebhook("vibed", { id: "evt_test_2", type: "card.transaction", livemode: false,
    data: { card_id: "card_test_online_abc123", client_ref: "app-001", amount_usd: 50, is_credit: true, merchant: "Top up", status: "success" } },
    { verified: true });
  snap = await store.listCardsAndTransactions();
  assert.strictEqual(snap.cards.find((c) => c.id === issued.card.id).balanceUsd, 50, "card.transaction top-up credit does not debit/double-credit");
  const cardTxns = snap.transactions.filter((t) => t.cardId === issued.card.id);
  assert.strictEqual(cardTxns.filter((t) => t.type === "topup" && t.status === "succeeded" && t.amountUsd === 50).length, 1, "exactly one succeeded +$50 top-up row");
  assert.strictEqual(cardTxns.filter((t) => t.status === "processing").length, 0, "no lingering processing top-up");
  assert.strictEqual(cardTxns.filter((t) => t.amountUsd === 50 && t.type !== "topup").length, 0, "no -$50 purchase/declined row for the top-up credit");
  const auditAfterCredit = await store.listAudit();
  assert.ok(auditAfterCredit.some((e) => e.action === "card.topup_credit_deduped"), "related credit event audit-logged as deduped, no balance change");

  // Sandbox SaaS purchase $39 — exact live shape: amount_usd 39
  // (POSITIVE, contradicting the documented sign convention),
  // is_credit false, merchant PROJECTTOOL SAAS, status success.
  // is_credit is authoritative: debit once, $50 -> $11 (live bug
  // credited it to $89 before this fix).
  await store.recordWebhook("vibed", { id: "evt_test_3", type: "card.transaction", livemode: false,
    data: { card_id: "card_test_online_abc123", client_ref: "app-001", amount_usd: 39, is_credit: false, merchant: "PROJECTTOOL SAAS", status: "success" } },
    { verified: true });
  snap = await store.listCardsAndTransactions();
  assert.strictEqual(snap.cards.find((c) => c.id === issued.card.id).balanceUsd, 11, "SaaS $39 purchase (is_credit false): $50 -> $11");

  // Declined $80 simulation — exact live shape: amount_usd 80
  // positive, is_credit false, status declined. Records decline,
  // no debit: balance stays $11.
  await store.recordWebhook("vibed", { id: "evt_test_4", type: "card.transaction", livemode: false,
    data: { card_id: "card_test_online_abc123", client_ref: "app-001", amount_usd: 80, is_credit: false, merchant: "Crypto Exchange", status: "declined", decline_reason: "sandbox_declined" } },
    { verified: true });
  snap = await store.listCardsAndTransactions();
  assert.strictEqual(snap.cards.find((c) => c.id === issued.card.id).balanceUsd, 11, "declined $80: balance unchanged $11");
  assert.ok(snap.transactions.some((t) => t.cardId === issued.card.id && t.type === "declined" && t.amountUsd === 80), "decline recorded");

  // Reverse order also credits exactly once: card.transaction credit
  // arrives BEFORE topup.completed for a second $20 top-up.
  await store.recordPendingTopUp(issued.card.id, 20, "Vibed sandbox");
  await store.recordWebhook("vibed", { id: "evt_test_5", type: "card.transaction", livemode: false,
    data: { card_id: "card_test_online_abc123", client_ref: "app-001", amount_minor: 2000, description: "Top up", status: "success" } },
    { verified: true });
  snap = await store.listCardsAndTransactions();
  assert.strictEqual(snap.cards.find((c) => c.id === issued.card.id).balanceUsd, 31, "credit-first order: $11 -> $31");
  await store.recordWebhook("vibed", { id: "evt_test_6", type: "topup.completed", livemode: false,
    data: { card_id: "card_test_online_abc123", client_ref: "app-001", amount_usd: 20 } },
    { verified: true });
  snap = await store.listCardsAndTransactions();
  assert.strictEqual(snap.cards.find((c) => c.id === issued.card.id).balanceUsd, 31, "late topup.completed deduped: balance stays $31");

  // Legacy fallback (no is_credit): signed negative amount is a
  // purchase. $31 -> $26.
  await store.recordWebhook("vibed", { id: "evt_test_7", type: "card.transaction", livemode: false,
    data: { card_id: "card_test_online_abc123", client_ref: "app-001", amount_usd: -5, description: "ProjectTool SaaS", status: "success" } },
    { verified: true });
  snap = await store.listCardsAndTransactions();
  assert.strictEqual(snap.cards.find((c) => c.id === issued.card.id).balanceUsd, 26, "legacy signed purchase -$5: $31 -> $26");

  // Declined credit (is_credit true) never credits: stays $26.
  await store.recordWebhook("vibed", { id: "evt_test_8", type: "card.transaction", livemode: false,
    data: { card_id: "card_test_online_abc123", client_ref: "app-001", amount_usd: 15, is_credit: true, merchant: "Top up", status: "declined", decline_reason: "sandbox_declined" } },
    { verified: true });
  snap = await store.listCardsAndTransactions();
  assert.strictEqual(snap.cards.find((c) => c.id === issued.card.id).balanceUsd, 26, "declined credit $15: balance unchanged $26");

  // Legacy declined credit description (no is_credit) also no credit.
  await store.recordWebhook("vibed", { id: "evt_test_9", type: "card.transaction", livemode: false,
    data: { card_id: "card_test_online_abc123", client_ref: "app-001", amount_usd: 10, description: "Top up", status: "declined" } },
    { verified: true });
  snap = await store.listCardsAndTransactions();
  assert.strictEqual(snap.cards.find((c) => c.id === issued.card.id).balanceUsd, 26, "legacy declined top-up $10: balance unchanged $26");

  // Secrets never in saved state
  const saved = backend.dump();
  assert.ok(!/vbd_(test|live)_/.test(saved), "no API key in state");
  assert.ok(!saved.includes("BLOB_READ_WRITE_TOKEN"), "no blob token in state");
  const scrubbed = persistence.serializeState({ a: { cvv: "123", number: "4242424242424242", last4: "4242", VIBED_API_KEY: "x" } });
  assert.ok(!scrubbed.includes("4242424242424242") && scrubbed.includes("4242"), "scrubSecrets drops PAN/CVV/key, keeps last4");

  // Reset persists seed again
  await store.resetDemoData();
  const reset = await store.listApplicants();
  assert.strictEqual(reset.length, 8, "reset restores seed");
  assert.ok(!(await store.listCards()).some((c) => c.providerCardId === "card_test_online_abc123"), "reset clears sandbox card record");

  persistence.__setBackendForTests(null);
  console.log("PERSISTENCE TESTS PASSED");
})().catch((e) => { console.error(e); process.exit(1); });
