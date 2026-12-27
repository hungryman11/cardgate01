"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, EmptyState } from "@/components/ui";
import { isSandboxIssuedCard, type VirtualCard, type WebhookEvent } from "@/lib/types";

const SIMULATIONS: { label: string; payload: Record<string, unknown> }[] = [
  { label: "Simulate card issued", payload: { type: "card.issued", cardId: "card-001", note: "Mock Cards API confirmation." } },
  { label: "Simulate top-up $150", payload: { type: "card.topup.succeeded", cardId: "card-001", amountUsd: 150 } },
  { label: "Simulate SaaS purchase $39", payload: { type: "card.transaction.succeeded", cardId: "card-001", amountUsd: 39, merchant: "ProjectTool SaaS (fictional)", category: "Software & SaaS" } },
  { label: "Simulate declined crypto purchase", payload: { type: "card.transaction.succeeded", cardId: "card-001", amountUsd: 80, merchant: "Crypto Exchange (fictional)", category: "Cash-like / Crypto" } },
  { label: "Simulate declined transaction", payload: { type: "card.transaction.declined", cardId: "card-002", amountUsd: 500, merchant: "Airline (fictional)", category: "Travel" } },
];

export default function WebhooksPage() {
  const [events, setEvents] = useState<WebhookEvent[]>([]);
  const [cards, setCards] = useState<VirtualCard[]>([]);
  const [adapterMode, setAdapterMode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [wRes, cRes] = await Promise.all([fetch("/api/webhooks"), fetch("/api/cards")]);
    const wData = await wRes.json();
    const cData = await cRes.json();
    setEvents(wData.webhooks || []);
    setCards(cData.cards || []);
    setAdapterMode(cData.adapterMode || "mock");
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function simulate(payload: Record<string, unknown>) {
    setError("");
    await fetch("/api/webhooks/demo-simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, demoSimulate: true }),
    });
    setMessage(`Simulated ${String(payload.type)} (demo path, unsigned) — card balance/status and audit log updated. Check Virtual Cards and Audit Log.`);
    load();
  }

  // Recognised by adapterMode recorded at issuance, not id prefix:
  // live sandbox ids do not match the documented pp_test_ prefix.
  const sandboxCard = cards.find((c) => isSandboxIssuedCard(c));

  async function simulateSandboxPurchase(outcome: "approved" | "declined") {
    if (!sandboxCard) return;
    setError("");
    const res = await fetch(`/api/cards/${sandboxCard.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "simulate-purchase",
        amountUsd: outcome === "approved" ? 39 : 80,
        merchant: outcome === "approved" ? "ProjectTool SaaS" : "Crypto Exchange",
        outcome,
        category: outcome === "approved" ? "Software & SaaS" : "Cash-like / Crypto",
      }),
    });
    const data = await res.json();
    if (!res.ok) { setError(data.error || "Sandbox simulation failed."); return; }
    setMessage(data.message || "Sandbox purchase simulated; watch for the signed card.transaction webhook below.");
    load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Webhook Inbox</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">
          Real Vibed deliveries land at <code>POST /api/webhooks/vibed</code> and are HMAC-verified
          (X-Vibed-Signature) when the webhook secret is configured; invalid signatures are rejected.
          Adapter mode: <span className="font-semibold text-accent">{loading || adapterMode === null ? "loading\u2026" : adapterMode}</span>. Top-ups, transactions
          and declines update virtual card balances and the audit log.
        </p>
      </div>

      <Card>
        <h2 className="mb-1 font-semibold">Simulate Cards API events (mock)</h2>
        <p className="mb-3 text-sm text-slate-400">
          Events target seeded virtual cards
          {cards.length > 0 && <> ({cards.map((c) => `•••• ${c.last4}`).join(", ")})</>}.
          The crypto purchase is deliberately outside allowed categories — watch CardGate decline it.
        </p>
        <div className="flex flex-wrap gap-2">
          {SIMULATIONS.map((sim) => (
            <Button key={sim.label} variant="ghost" onClick={() => simulate(sim.payload)}>{sim.label}</Button>
          ))}
        </div>
      </Card>

      <Card>
        <h2 className="mb-1 font-semibold">Simulate a sandbox purchase (real Vibed sandbox)</h2>
        <p className="mb-3 text-sm text-slate-400">
          {loading
            ? "Loading cards\u2026"
            : adapterMode === "sandbox"
            ? sandboxCard
              ? `Calls POST /sandbox/cards/{id}/transactions on sandbox-issued virtual card •••• ${sandboxCard.last4}; the signed card.transaction webhook then updates balance and audit.`
              : "Issue a virtual card to an approved applicant first — that creates the sandbox-issued card this simulation needs."
            : "Available once a vbd_test_ sandbox key is configured. In mock mode use the demo simulations above."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => simulateSandboxPurchase("approved")} disabled={loading || !sandboxCard || adapterMode !== "sandbox"}>Sandbox SaaS purchase $39</Button>
          <Button variant="ghost" onClick={() => simulateSandboxPurchase("declined")} disabled={loading || !sandboxCard || adapterMode !== "sandbox"}>Sandbox declined purchase $80</Button>
        </div>
      </Card>

      {error && <p className="rounded-md border border-red-500/50 bg-red-500/10 px-4 py-2 text-sm text-red-300">{error}</p>}
      {message && <p className="rounded-md border border-emerald-500/50 bg-emerald-500/10 px-4 py-2 text-sm text-emerald-300">{message}</p>}

      {loading ? (
        <EmptyState title="Loading webhook events\u2026" body="Fetching the latest persisted demo state." />
      ) : events.length === 0 ? (
        <EmptyState title="No webhook events yet" body="Use a simulate button above; real Vibed deliveries POST to /api/webhooks/vibed." />
      ) : (
        <div className="space-y-3">
          {events.map((event) => (
            <Card key={event.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium"><span className="text-accent">{event.type}</span> <span className="text-slate-400">from {event.source}</span></p>
                <p className="text-xs text-slate-500">{event.id} · {event.verified ? "signature verified" : "unverified demo"} · {new Date(event.at).toLocaleString()}</p>
              </div>
              <pre className="mt-3 overflow-x-auto rounded-md bg-ink p-3 text-xs text-slate-300">{JSON.stringify(event.payload, null, 2)}</pre>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
