"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, EmptyState } from "@/components/ui";
import type { VirtualCard, WebhookEvent } from "@/lib/types";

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
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const [wRes, cRes] = await Promise.all([fetch("/api/webhooks"), fetch("/api/cards")]);
    const wData = await wRes.json();
    const cData = await cRes.json();
    setEvents(wData.webhooks || []);
    setCards(cData.cards || []);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function simulate(payload: Record<string, unknown>) {
    await fetch("/api/webhooks/vibed-cards-sandbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setMessage(`Simulated ${String(payload.type)} — card balance/status and audit log updated. Check Virtual Cards and Audit Log.`);
    load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Webhook Inbox</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">
          Cards API events land at <code>POST /api/webhooks/[source]</code>. Top-ups, transactions and declines update
          virtual card balances and the audit log. Sandbox signature verification plugs in here once keys arrive.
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

      {message && <p className="rounded-md border border-emerald-500/50 bg-emerald-500/10 px-4 py-2 text-sm text-emerald-300">{message}</p>}

      {events.length === 0 ? (
        <EmptyState title="No webhook events yet" body="Use a simulate button above, or POST to /api/webhooks/vibed-cards-sandbox." />
      ) : (
        <div className="space-y-3">
          {events.map((event) => (
            <Card key={event.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium"><span className="text-accent">{event.type}</span> <span className="text-slate-400">from {event.source}</span></p>
                <p className="text-xs text-slate-500">{event.id} · {new Date(event.at).toLocaleString()}</p>
              </div>
              <pre className="mt-3 overflow-x-auto rounded-md bg-ink p-3 text-xs text-slate-300">{JSON.stringify(event.payload, null, 2)}</pre>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
