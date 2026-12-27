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
